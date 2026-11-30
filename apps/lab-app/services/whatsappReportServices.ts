import api from '@/utils/api';

// =====================================================================================================
// WHATSAPP SENDING IS CURRENTLY SWITCHED OFF (nothing is sent to the test or production environment).
//
// What is off:
//   1. The two functions below that POST to the backend -- sendVisitReportOnWhatsApp and
//      sendVisitDocumentsOnWhatsApp -- have their API call commented out and return a "disabled" result.
//   2. In src/components/WhatsAppReportDispatcher.tsx the subscription to report/bill events is commented
//      out, so no PDF is built and no request is made at all.
//
// FOR FUTURE REFERENCE -- HOW TO TURN WHATSAPP SENDING BACK ON:
//   1. In THIS file, in both send functions: delete the temporary `return { ok: false, status: 503 ... }`
//      block and un-comment the block marked "DISABLED: original code".
//   2. In src/components/WhatsAppReportDispatcher.tsx (the useEffect near the bottom): delete the
//      `const unsubscribe = () => {};` line and un-comment `subscribeToWhatsAppReportRequests(enqueue)`.
//   3. Backend (lab-backend), for the environment you are enabling:
//        WHATSAPP_ENABLED=true, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_AWS_REGION (same Region as the WABA),
//        WHATSAPP_S3_BUCKET (same account + Region as the WABA), WHATSAPP_TEMPLATE_NAME (+ language),
//        WHATSAPP_BILL_TEMPLATE_NAME (optional bill template), AWS credentials / task role.
//      The Flyway migrations V70 and V71 (lab_report_whatsapp_log) must have been applied.
//      Roles allowed to send: ADMIN, TECHNICIAN, SUPERADMIN, DESKROLE.
//   4. Test on the TEST environment first with a visit whose bill is fully paid: the bill arrives once,
//      each saved report arrives once as its own PDF, and a second trigger sends nothing new.
//
// How it works once on (so you do not have to rediscover it): triggers call requestWhatsAppBill /
// requestWhatsAppReport (src/lib/whatsapp/whatsappReportBus.ts) -> the dispatcher checks the bill is fully
// paid, skips what the backend history / sentLedger says was already sent, renders the PDFs off-screen
// (compressed JPEG, src/lib/whatsapp/compactPdfImage.ts) and calls the send functions below: the bill as
// one request (type=bill, documentKey=bill) and the reports as another (type=report, documentKey=report:<id>).
// =====================================================================================================

// Client for the backend's WhatsApp report endpoints (read-only contract, see WhatsAppReportController):
//   POST /lab/{labId}/visits/{visitId}/whatsapp-report   multipart, part "file" = the report PDF
//   GET  /lab/{labId}/visits/{visitId}/whatsapp-report   delivery history, newest first

export type WhatsAppSendStatus = 'PENDING' | 'SENT' | 'FAILED' | 'DELIVERED' | 'READ';

export interface WhatsAppReportLogEntry {
    id: number;
    visitId: number;
    status: WhatsAppSendStatus;
    /** Masked by the backend, e.g. +91******3210 */
    phoneNumber: string;
    whatsappMessageId?: string | null;
    errorMessage?: string | null;
    sentBy?: string | null;
    /** "bill", "report:<id>" or "sha256:<hex>"; absent on rows older than the per-document guard */
    documentKey?: string | null;
    /** The file name the patient saw on WhatsApp */
    fileName?: string | null;
    createdAt?: string;
    sentAt?: string | null;
    deliveredAt?: string | null;
}

export type WhatsAppSendOutcome =
    | { ok: true; entry?: WhatsAppReportLogEntry }
    | { ok: false; status: number; message: string; entry?: WhatsAppReportLogEntry };

interface ApiEnvelope<T> {
    data?: T;
    message?: string;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only used by the code that is switched off for now
const errorShape = (error: unknown) =>
    error as {
        response?: { status?: number; data?: (ApiEnvelope<WhatsAppReportLogEntry> & { error?: string }) | undefined };
        message?: string;
    };

/**
 * Uploads the report PDF and asks the backend to send it to the patient. Never throws: the caller
 * decides what each HTTP status means (429 = duplicate guard, 403 = role not allowed, 503 = feature off,
 * 502 = WhatsApp/AWS refused it -- the log entry with the reason then comes back in `entry`).
 */
export const sendVisitReportOnWhatsApp = async (
    labId: number,
    visitId: number,
    pdf: Blob,
    fileName = 'Lab-Report.pdf'
): Promise<WhatsAppSendOutcome> => {
    // WhatsApp sending is switched off for now (see the note at the top of this file): no request is made.
    void labId; void visitId; void pdf; void fileName;
    return { ok: false, status: 503, message: 'WhatsApp sending is switched off' };

    /* DISABLED: original code -- un-comment this and delete the `return` above to turn sending back on.
    const form = new FormData();
    form.append('file', pdf, fileName);
    try {
        const response = await api.post(`/lab/${labId}/visits/${visitId}/whatsapp-report`, form, {
            headers: { 'Content-Type': 'multipart/form-data' },
            timeout: 120000,
        });
        return { ok: true, entry: (response.data as ApiEnvelope<WhatsAppReportLogEntry>)?.data };
    } catch (error: unknown) {
        const { response, message } = errorShape(error);
        return {
            ok: false,
            status: response?.status ?? 0,
            message: response?.data?.message || response?.data?.error || message || 'Could not send the report on WhatsApp',
            entry: response?.data?.data,
        };
    }
    */
};

export interface WhatsAppDocumentFile {
    blob: Blob;
    fileName: string;
    /** "bill" or "report:<id>": what the backend's duplicate guard (per document, 60 s) keys on */
    documentKey: string;
}

/** Picks the WhatsApp template. One type per request, so bills and reports are separate requests. */
export type WhatsAppDocumentType = 'bill' | 'report';

export type WhatsAppBatchOutcome =
    // `entries` is in the same order as the files that were sent (the backend sends them in order)
    | { ok: true; entries: WhatsAppReportLogEntry[] }
    | { ok: false; status: number; message: string; entries: WhatsAppReportLogEntry[] };

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only used by the code that is switched off for now
const toEntries = (data: unknown): WhatsAppReportLogEntry[] =>
    Array.isArray(data) ? (data as WhatsAppReportLogEntry[]) : data ? [data as WhatsAppReportLogEntry] : [];

/**
 * Sends several PDFs of ONE visit in a single request (repeated multipart part "file", max 10). Each
 * file becomes its own WhatsApp message. The backend's duplicate guard is per document (`documentKey`), so
 * different documents never block each other; only the same one sent again within a minute is refused
 * (HTTP 429). Never throws.
 *
 * `ok` is true when the request succeeded, including HTTP 207 (some files failed): check each entry's
 * `status` for FAILED. `ok: false` means nothing (or nothing useful) went out; see `status`.
 */
export const sendVisitDocumentsOnWhatsApp = async (
    labId: number,
    visitId: number,
    files: WhatsAppDocumentFile[],
    type: WhatsAppDocumentType = 'report'
): Promise<WhatsAppBatchOutcome> => {
    // WhatsApp sending is switched off for now (see the note at the top of this file): no request is made.
    void labId; void visitId; void files; void type;
    return { ok: false, status: 503, message: 'WhatsApp sending is switched off', entries: [] };

    /* DISABLED: original code -- un-comment this and delete the `return` above to turn sending back on.
    const form = new FormData();
    form.append('type', type);
    // `documentKey` is repeated once per file, in the same order as the files
    files.forEach((file) => {
        form.append('file', file.blob, file.fileName);
        form.append('documentKey', file.documentKey);
    });
    try {
        const response = await api.post(`/lab/${labId}/visits/${visitId}/whatsapp-report`, form, {
            headers: { 'Content-Type': 'multipart/form-data' },
            timeout: 120000,
        });
        return { ok: true, entries: toEntries((response.data as ApiEnvelope<unknown>)?.data) };
    } catch (error: unknown) {
        const { response, message } = errorShape(error);
        return {
            ok: false,
            status: response?.status ?? 0,
            message: response?.data?.message || response?.data?.error || message || 'Could not send on WhatsApp',
            entries: toEntries(response?.data?.data),
        };
    }
    */
};

export const getWhatsAppReportHistory =async (labId: number, visitId: number): Promise<WhatsAppReportLogEntry[]> => {
    try {
        const response = await api.get(`/lab/${labId}/visits/${visitId}/whatsapp-report`);
        const rows = (response.data as ApiEnvelope<WhatsAppReportLogEntry[]>)?.data;
        return Array.isArray(rows) ? rows : [];
    } catch {
        throw new Error('An error occurred while fetching WhatsApp history.');
    }
};
