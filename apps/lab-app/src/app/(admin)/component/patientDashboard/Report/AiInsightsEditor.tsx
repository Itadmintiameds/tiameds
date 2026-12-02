import { useEffect, useState } from "react";
import { getDoctor } from "@/../../services/doctorServices";
import type { AiReportInsights } from "@/types/aiInsights";
import type { Doctor } from "@/types/doctor/doctor";

type ListField = "provisionalDiagnosis" | "patientInterpretation" | "clinicalInterpretation" | "tips";

const FIELDS: { key: ListField; label: string }[] = [
    { key: "provisionalDiagnosis", label: "Provisional Diagnosis" },
    { key: "patientInterpretation", label: "Patient Interpretation" },
    { key: "clinicalInterpretation", label: "Clinical Interpretation" },
    { key: "tips", label: "Tips" },
];

interface AiInsightsEditorProps {
    labId: number | string;
    initial: AiReportInsights;
    onConfirm: (edited: AiReportInsights) => void;
    onDiscard: () => void;
}

// One bullet per line while editing -- the same shape the backend stores.
const toText = (lines: string[] | null) => (lines ?? []).join("\n");
const toLines = (text: string): string[] | null => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.length > 0 ? lines : null;
};

const AiInsightsEditor = ({ labId, initial, onConfirm, onDiscard }: AiInsightsEditorProps) => {
    const [text, setText] = useState<Record<ListField, string>>({
        provisionalDiagnosis: toText(initial.provisionalDiagnosis),
        patientInterpretation: toText(initial.patientInterpretation),
        clinicalInterpretation: toText(initial.clinicalInterpretation),
        tips: toText(initial.tips),
    });
    const [doctorToVisit, setDoctorToVisit] = useState(initial.doctorToVisit ?? "");
    // The approving doctor comes from Doctor Management -- name and speciality are read from
    // there, never typed.
    const [doctors, setDoctors] = useState<Doctor[]>([]);
    const [doctorsLoading, setDoctorsLoading] = useState(true);
    const [doctorsError, setDoctorsError] = useState<string | null>(null);
    const [selectedId, setSelectedId] = useState<string>("");
    const [showErrors, setShowErrors] = useState(false);

    useEffect(() => {
        let cancelled = false;
        getDoctor(Number(labId))
            .then((response) => {
                if (cancelled) return;
                const list: Doctor[] = response?.status === "success" && Array.isArray(response.data) ? response.data : [];
                setDoctors(list);
                if (list.length === 0) setDoctorsError("No doctors found. Add a doctor in Doctor Management first.");
                // Re-opening an earlier approval: preselect the same doctor.
                const prev = initial.approvedBy?.doctorName?.replace(/^\s*dr\.?\s*/i, "").trim().toLowerCase();
                const match = prev ? list.find((d) => d.name?.replace(/^\s*dr\.?\s*/i, "").trim().toLowerCase() === prev) : undefined;
                if (match?.id != null) setSelectedId(String(match.id));
            })
            .catch((err) => {
                if (!cancelled) setDoctorsError(err instanceof Error ? err.message : "Failed to load doctors");
            })
            .finally(() => {
                if (!cancelled) setDoctorsLoading(false);
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [labId]);

    const selected = doctors.find((d) => String(d.id) === selectedId);
    const doctorName = selected ? (/^\s*dr\.?\s/i.test(selected.name) ? selected.name.trim() : `Dr. ${selected.name.trim()}`) : "";
    const designation = selected?.speciality?.trim() || "";
    const approvalValid = Boolean(selected) && designation.length > 0;

    const handleSave = () => {
        if (!approvalValid) {
            setShowErrors(true);
            return;
        }
        onConfirm({
            provisionalDiagnosis: toLines(text.provisionalDiagnosis),
            patientInterpretation: toLines(text.patientInterpretation),
            clinicalInterpretation: toLines(text.clinicalInterpretation),
            tips: toLines(text.tips),
            doctorToVisit: doctorToVisit.trim() || null,
            approvedBy: { doctorName, designation },
        });
    };

    return (
        <div className="max-w-3xl mx-auto rounded-lg border border-gray-200 bg-white p-5 text-gray-900">
            <h2 className="text-lg font-semibold">Review AI Clinical Observations</h2>
            <p className="mt-1 text-sm text-gray-600">
                Edit anything below before it is saved to the report. Put each point on its own line.
            </p>

            <div className="mt-4 space-y-4">
                {FIELDS.map(({ key, label }) => (
                    <label key={key} className="block">
                        <span className="text-sm font-medium">{label}</span>
                        <textarea
                            className="mt-1 w-full rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none"
                            rows={4}
                            value={text[key]}
                            onChange={(e) => setText((prev) => ({ ...prev, [key]: e.target.value }))}
                        />
                    </label>
                ))}
                <label className="block">
                    <span className="text-sm font-medium">Doctor to Visit</span>
                    <input
                        className="mt-1 w-full rounded-md border border-gray-300 p-2 text-sm focus:border-blue-500 focus:outline-none"
                        value={doctorToVisit}
                        onChange={(e) => setDoctorToVisit(e.target.value)}
                    />
                </label>

                <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <h3 className="text-sm font-semibold">AI Insights Approval</h3>
                    <p className="text-xs text-gray-600">This doctor should sign the printed report for verification these AI observations.</p>
                    <label className="mt-3 block">
                        <span className="text-sm font-medium">
                            Doctor <span className="text-red-600">*</span>
                        </span>
                        <select
                            className={`mt-1 w-full rounded-md border bg-white p-2 text-sm focus:outline-none ${
                                showErrors && !selected ? "border-red-500" : "border-gray-300 focus:border-blue-500"
                            }`}
                            value={selectedId}
                            onChange={(e) => setSelectedId(e.target.value)}
                            disabled={doctorsLoading || doctors.length === 0}
                            aria-required="true"
                        >
                            <option value="">{doctorsLoading ? "Loading doctors..." : "Select doctor"}</option>
                            {doctors.map((d) => (
                                <option key={d.id} value={String(d.id)}>
                                    {d.name}
                                    {d.speciality ? ` - ${d.speciality}` : ""}
                                </option>
                            ))}
                        </select>
                        {doctorsError && <span className="mt-1 block text-xs text-red-600">{doctorsError}</span>}
                        {showErrors && !selected && !doctorsError && (
                            <span className="mt-1 block text-xs text-red-600">Select the approving doctor.</span>
                        )}
                    </label>
                </div>
            </div>

            <div className="mt-5 flex justify-end gap-3">
                <button
                    type="button"
                    onClick={onDiscard}
                    className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
                >
                    Skip AI section
                </button>
                <button
                    type="button"
                    onClick={handleSave}
                    className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                    Save &amp; continue
                </button>
            </div>
        </div>
    );
};

export default AiInsightsEditor;
