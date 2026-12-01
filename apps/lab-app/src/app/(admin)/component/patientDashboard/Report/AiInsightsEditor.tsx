import { useState } from "react";
import type { AiReportInsights } from "@/types/aiInsights";

type ListField = "provisionalDiagnosis" | "patientInterpretation" | "clinicalInterpretation" | "tips";

const FIELDS: { key: ListField; label: string }[] = [
    { key: "provisionalDiagnosis", label: "Provisional Diagnosis" },
    { key: "patientInterpretation", label: "Patient Interpretation" },
    { key: "clinicalInterpretation", label: "Clinical Interpretation" },
    { key: "tips", label: "Tips" },
];

interface AiInsightsEditorProps {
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

const AiInsightsEditor = ({ initial, onConfirm, onDiscard }: AiInsightsEditorProps) => {
    const [text, setText] = useState<Record<ListField, string>>({
        provisionalDiagnosis: toText(initial.provisionalDiagnosis),
        patientInterpretation: toText(initial.patientInterpretation),
        clinicalInterpretation: toText(initial.clinicalInterpretation),
        tips: toText(initial.tips),
    });
    const [doctorToVisit, setDoctorToVisit] = useState(initial.doctorToVisit ?? "");

    const handleSave = () =>
        onConfirm({
            provisionalDiagnosis: toLines(text.provisionalDiagnosis),
            patientInterpretation: toLines(text.patientInterpretation),
            clinicalInterpretation: toLines(text.clinicalInterpretation),
            tips: toLines(text.tips),
            doctorToVisit: doctorToVisit.trim() || null,
        });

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
