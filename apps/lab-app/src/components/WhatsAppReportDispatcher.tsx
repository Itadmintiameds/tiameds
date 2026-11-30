"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useLabs } from "@/context/LabContext";
import CommonReportViewWrapper from "@/app/(admin)/component/patientDashboard/Report/CommonReportViewWrapper";
import PatientDetailsViewComponent from "@/app/(admin)/component/patientDashboard/PatientDetailsViewComponent";
import { getReportData } from "../../services/reportServices";
import { getPatientByVisitIdAndVisitDetails } from "../../services/patientServices";
import {
    getWhatsAppReportHistory,
    sendVisitDocumentsOnWhatsApp,
    type WhatsAppDocumentType,
} from "../../services/whatsappReportServices";
import {
    // subscribeToWhatsAppReportRequests, // used again when WhatsApp sending is switched back on
    type ReportPdfExporter,
    type WhatsAppDocument,
    type WhatsAppReportRequest,
} from "@/lib/whatsapp/whatsappReportBus";
import { BILL_KEY, markSent, reportKey, wasSent } from "@/lib/whatsapp/whatsappSentLedger";
import { evaluatePaymentGate, toReportPatientData, unwrapVisitPatient } from "@/lib/whatsapp/whatsappReportGate";
import type { Patient } from "@/types/patient/patient";
import type { PatientData } from "@/types/sample/sample";

// NOTE: WhatsApp sending is currently SWITCHED OFF (nothing reaches the test or production environment).
// See "HOW TO TURN WHATSAPP SENDING BACK ON" at the top of services/whatsappReportServices.ts.
//
// The backend's duplicate guard is per DOCUMENT (bill / report:<id>, 60 s), so different documents never wait
// for each other. If it still answers 429 (the same document was just sent from another tab / PC), look
// once more after this delay, when the delivery history lists it.
const DUPLICATE_RECHECK_MS = 3_000;
// The report view loads its AI / health-snapshot parts asynchronously. Give it a moment to start them
// before trusting `isReady`, then cap the wait so a stuck request can't block the queue forever.
const MIN_SETTLE_MS = 1_500;
// Requests for the same visit that arrive within this window are sent together in one request.
const BATCH_WINDOW_MS = 800;
const MAX_WAIT_MS = 90_000;
const POLL_MS = 250;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const LABEL: Record<WhatsAppDocument, string> = { report: "report", bill: "bill" };
const keyOf = (request: Pick<WhatsAppReportRequest, "document" | "visitId" | "reportId">) =>
    `${request.document}:${request.visitId}:${request.reportId ?? "all"}`;
// the backend takes at most this many PDFs per request
const MAX_FILES_PER_REQUEST = 10;

type RenderJob =
    | { kind: "report"; visitId: number; patientData: PatientData; reportId: number }
    | { kind: "bill"; visitId: number; patient: Patient };

/**
 * Sends a visit's report PDF (whenever a report is saved/edited or a bill is settled) and its bill PDF
 * (when the visit is registered fully paid, or a due payment completes) to the patient on WhatsApp --
 * but only while the visit's bill is fully paid. Mounted once, in the root layout. It renders the
 * document off-screen purely to capture the PDF; nothing is shown to the user except result toasts.
 */
const WhatsAppReportDispatcher = () => {
    const { currentLab } = useLabs();
    const labId = currentLab?.id;
    const labIdRef = useRef<number | undefined>(labId);
    labIdRef.current = labId;

    const [job, setJob] = useState<RenderJob | null>(null);
    const exporterRef = useRef<ReportPdfExporter | null>(null);

    // One pending request per document+visit (a newer one replaces an older one) and a single worker, so
    // two quick saves never race each other into the backend's duplicate guard.
    const pending = useRef<Map<string, WhatsAppReportRequest>>(new Map());
    const working = useRef(false);
    const drainTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const retryTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    // visits that already got their one 429 re-check (see DUPLICATE_RECHECK_MS)
    const duplicateRetried = useRef<Set<number>>(new Set());
    const mounted = useRef(true);

    const renderPdf = useCallback(async (renderJob: RenderJob): Promise<Blob> => {
        exporterRef.current = null;
        setJob(renderJob);
        try {
            const startedAt = Date.now();
            // The ref is written by the hidden view, not here, so read it fresh every time.
            const current = () => exporterRef.current as ReportPdfExporter | null;
            // wait for the hidden view to mount and hand over its exporter
            while (!current()) {
                if (Date.now() - startedAt > MAX_WAIT_MS) throw new Error(`${renderJob.kind} did not render`);
                await sleep(POLL_MS);
            }
            await sleep(MIN_SETTLE_MS);
            while (!current()?.isReady()) {
                if (Date.now() - startedAt > MAX_WAIT_MS) break; // build with whatever has loaded
                await sleep(POLL_MS);
            }
            const exporter = current();
            if (!exporter) throw new Error(`${renderJob.kind} view unmounted`);
            return await exporter.build();
        } finally {
            setJob(null);
            exporterRef.current = null;
        }
    }, []);

    const scheduleRetry = useCallback((request: WhatsAppReportRequest, delayMs: number) => {
        const key = keyOf(request);
        const existing = retryTimers.current.get(key);
        if (existing) clearTimeout(existing);
        retryTimers.current.set(
            key,
            setTimeout(() => {
                retryTimers.current.delete(key);
                if (mounted.current) enqueue(request);
            }, delayMs)
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // What goes out for a visit, once the bill is fully paid:
    //   - the bill, exactly once;
    //   - every report that has not been sent yet, each as its OWN PDF, plus any report that was just edited.
    // "Already sent" comes from the backend's delivery history (shared by every PC), with a per-browser
    // ledger as a fallback. The bill and the reports are separate requests (one template per request); the
    // backend's duplicate guard is per document, so they never block each other and nothing has to wait.
    const process = useCallback(
        async (visitId: number, requests: WhatsAppReportRequest[]) => {
            const lab = labIdRef.current;
            if (!lab || requests.length === 0) return;
            const reportRequests = requests.filter((r) => r.document === "report");
            const wantsBill = requests.some((r) => r.document === "bill");
            const wantsAllUnsentReports = reportRequests.some((r) => r.reportId === undefined);
            const editedIds = new Set(
                reportRequests.filter((r) => r.reportId !== undefined).map((r) => r.reportId as number)
            );
            // Only a report save/edit is something the user is waiting on feedback for. Bills go out as a
            // side effect of taking payment, so an unpaid / unsendable bill is silent.
            const fromSave = reportRequests.some((r) => r.trigger !== "payment-completed");

            // 1. Fresh bill + visit, fetched now. Never trust what a screen loaded earlier: the
            //    payment may have changed since, and the test results certainly have.
            let patient;
            try {
                patient = unwrapVisitPatient(await getPatientByVisitIdAndVisitDetails(lab, visitId));
            } catch {
                patient = null;
            }
            if (!patient) {
                // Fail closed: if the bill can't be verified, nothing is sent.
                if (fromSave) toast.error("Could not verify the bill, so the report was not sent on WhatsApp.");
                return;
            }

            if ((patient.visit?.visitStatus ?? "").toString().toUpperCase() === "CANCELLED") return;

            // 2. Payment gate -- the whole bill must be settled. Applies to the reports and the bill alike.
            const gate = evaluatePaymentGate(patient.visit?.billing);
            if (!gate.paid) {
                if (fromSave) {
                    toast.info(
                        gate.due > 0
                            ? `Report saved. Not sent on WhatsApp: ₹${gate.due.toFixed(2)} is still due on this bill. It will be sent once payment is complete.`
                            : "Report saved. Not sent on WhatsApp: the bill is not fully paid yet. It will be sent once payment is complete."
                    );
                }
                return;
            }

            // 3. What the backend already delivered for this visit (any PC). If the history can't be read we
            //    fall back to this browser's ledger alone.
            const deliveredKeys = new Set<string>();
            try {
                (await getWhatsAppReportHistory(lab, visitId)).forEach((row) => {
                    if (row.documentKey && row.status !== "FAILED" && row.status !== "PENDING") {
                        deliveredKeys.add(row.documentKey);
                    }
                });
            } catch {
                /* ledger only */
            }
            const alreadySent = (key: string) => deliveredKeys.has(key) || wasSent(lab, visitId, key);

            // 4. Work out what actually has to go out.
            type Item = { key: string; document: WhatsAppDocument; job: RenderJob; fileName: string };
            const reportItems: Item[] = [];
            let billItem: Item | null = null;
            const reference = (patient.visit?.visitCode || `VISIT-${visitId}`).replace(/[^a-zA-Z0-9._-]/g, "_");

            if (reportRequests.length > 0) {
                let reports: Array<{ reportId?: number | string }> = [];
                try {
                    const data = await getReportData(lab.toString(), visitId.toString());
                    if (Array.isArray(data)) reports = data as Array<{ reportId?: number | string }>;
                } catch {
                    reports = [];
                }
                const patientData = toReportPatientData(patient);
                for (const report of reports) {
                    const reportId = Number(report.reportId);
                    if (!Number.isFinite(reportId)) continue;
                    const key = reportKey(reportId);
                    const due = editedIds.has(reportId) || (wantsAllUnsentReports && !alreadySent(key));
                    if (!due) continue;
                    reportItems.push({
                        key,
                        document: "report",
                        job: { kind: "report", visitId, patientData, reportId },
                        fileName: `Lab-Report-${reference}-${reportId}.pdf`,
                    });
                }
            }
            if (wantsBill && !alreadySent(BILL_KEY)) {
                billItem = {
                    key: BILL_KEY,
                    document: "bill",
                    job: { kind: "bill", visitId, patient },
                    fileName: `Lab-Bill-${reference}.pdf`,
                };
            }
            if (reportItems.length === 0 && !billItem) return;

            // 5. Send. The bill goes first, then the reports (at most MAX_FILES_PER_REQUEST per request).
            let duplicateRejected = false;
            const sendGroup = async (items: Item[], type: WhatsAppDocumentType) => {
                // PDFs are rendered one after the other (one hidden view at a time); a document that fails
                // to render does not stop the others.
                const files: { item: Item; blob: Blob }[] = [];
                for (const item of items) {
                    try {
                        files.push({ item, blob: await renderPdf(item.job) });
                    } catch (error) {
                        console.error(`[whatsapp-${LABEL[item.document]}] PDF build failed`, error);
                        toast.error(`Could not prepare the ${LABEL[item.document]} PDF for WhatsApp.`);
                    }
                }
                if (files.length === 0) return;

                const outcome = await sendVisitDocumentsOnWhatsApp(
                    lab,
                    visitId,
                    files.map(({ item, blob }) => ({ blob, fileName: item.fileName, documentKey: item.key })),
                    type
                );

                if (outcome.ok) {
                    // entries line up with the files; a missing entry is treated as sent
                    let sent = 0;
                    files.forEach(({ item }, index) => {
                        const entry = outcome.entries[index];
                        if (entry?.status === "FAILED") {
                            toast.error(entry.errorMessage || `Could not send the ${LABEL[item.document]} on WhatsApp.`);
                            return;
                        }
                        markSent(lab, visitId, item.key);
                        sent += 1;
                    });
                    if (sent > 0) {
                        toast.success(
                            type === "bill"
                                ? "Bill sent to the patient on WhatsApp."
                                : sent === 1
                                  ? "Report sent to the patient on WhatsApp."
                                  : `${sent} reports sent to the patient on WhatsApp.`
                        );
                    }
                    return;
                }
                switch (outcome.status) {
                    case 429:
                        // The backend already sent one of these documents within the last minute (another
                        // tab / PC, or a race). The history will show it next time, so look again once.
                        duplicateRejected = true;
                        return;
                    case 403:
                        // role not allowed to send on WhatsApp
                        console.info("[whatsapp-report] this role may not send documents on WhatsApp");
                        return;
                    case 503:
                        // WhatsApp delivery not enabled/configured on the server -- not the user's problem
                        console.info("[whatsapp-report] WhatsApp delivery is not enabled on the server");
                        return;
                    default: {
                        const reasons = outcome.entries.map((e) => e?.errorMessage).filter(Boolean);
                        toast.error(reasons[0] || outcome.message || `Could not send the ${LABEL[type]} on WhatsApp.`);
                    }
                }
            };

            if (billItem) await sendGroup([billItem], "bill");
            for (let i = 0; i < reportItems.length; i += MAX_FILES_PER_REQUEST) {
                await sendGroup(reportItems.slice(i, i + MAX_FILES_PER_REQUEST), "report");
            }

            if (duplicateRejected) {
                // One more look, shortly after: the history now lists what the other sender delivered, so only
                // the rest goes out. Only once per visit, so a persistent 429 can never loop.
                if (!duplicateRetried.current.has(visitId)) {
                    duplicateRetried.current.add(visitId);
                    requests.forEach((r) => scheduleRetry(r, DUPLICATE_RECHECK_MS));
                } else {
                    duplicateRetried.current.delete(visitId);
                    toast.info("This was just sent on WhatsApp for this visit.");
                }
            } else {
                duplicateRetried.current.delete(visitId);
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [renderPdf, scheduleRetry]
    );

    const drain = useCallback(async () => {
        if (working.current) return;
        working.current = true;
        try {
            while (mounted.current && pending.current.size > 0) {
                // take the oldest request plus everything else pending for the same visit
                const first = pending.current.values().next().value as WhatsAppReportRequest;
                const batch = Array.from(pending.current.values()).filter((r) => r.visitId === first.visitId);
                batch.forEach((r) => pending.current.delete(keyOf(r)));
                try {
                    await process(first.visitId, batch);
                } catch (error) {
                    console.error("[whatsapp-report] unexpected failure", error);
                }
            }
        } finally {
            working.current = false;
        }
    }, [process]);

    const enqueue = useCallback(
        (request: WhatsAppReportRequest) => {
            const key = keyOf(request);
            // a fresh request supersedes any retry still waiting for this document+visit
            const waiting = retryTimers.current.get(key);
            if (waiting) {
                clearTimeout(waiting);
                retryTimers.current.delete(key);
            }
            pending.current.set(key, request);
            // Callers raise the report and the bill back to back; wait a beat so they land in one batch.
            // While a batch is being worked on, new requests are picked up by the running loop instead.
            if (!working.current && drainTimer.current === null) {
                drainTimer.current = setTimeout(() => {
                    drainTimer.current = null;
                    void drain();
                }, BATCH_WINDOW_MS);
            }
        },
        [drain]
    );

    useEffect(() => {
        mounted.current = true;
        // WHATSAPP SENDING IS SWITCHED OFF: not subscribing means no report/bill event does anything here
        // (no bill fetch, no PDF rendering, no API call). To turn it back on, delete the no-op line below and
        // un-comment the subscribe line. Full steps: see the note at the top of services/whatsappReportServices.ts
        const unsubscribe = () => {};
        // const unsubscribe = subscribeToWhatsAppReportRequests(enqueue);
        const timers = retryTimers.current;
        return () => {
            mounted.current = false;
            unsubscribe();
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
            if (drainTimer.current) {
                clearTimeout(drainTimer.current);
                drainTimer.current = null;
            }
        };
    }, [enqueue]);

    if (!job) return null;

    return (
        <div
            aria-hidden="true"
            style={{ position: "fixed", left: -10000, top: 0, width: 1100, pointerEvents: "none", opacity: 0 }}
        >
            {job.kind === "report" ? (
                <CommonReportViewWrapper
                    visitId={job.visitId}
                    patientData={job.patientData}
                    onlyReportId={job.reportId}
                    doctorName={job.patientData.doctorName}
                    hidePrintButton
                    pdfExportRef={exporterRef}
                />
            ) : (
                <PatientDetailsViewComponent patient={job.patient} pdfExportRef={exporterRef} />
            )}
        </div>
    );
};

export default WhatsAppReportDispatcher;
