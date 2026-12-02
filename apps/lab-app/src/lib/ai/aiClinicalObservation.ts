import type { AiApproval, AiClinicalObservation, AiReportInsights } from "@/types/aiInsights";
import type { AiTestFinding } from "@/lib/ai/labReportPrompt";

// djb2 -- not cryptographic. It only has to change when the values printed on the report
// change, so an observation stored from the old values can be recognised as stale.
const hashString = (input: string): string => {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
};

/**
 * Fingerprint of exactly the report data the model reasons over, stored alongside the
 * observation so any device can tell whether the saved text still describes the current
 * values. Deliberately NOT including the patient's visit history: that is supporting
 * context fetched separately (getPatientHealthSnapshot) and can come back empty when
 * that call fails, which would flip the fingerprint and force a pointless regeneration.
 */
export const buildObservationContentHash = (testFindings: AiTestFinding[]): string =>
  hashString(JSON.stringify(testFindings));

// Bullets are stored one per line. A newline is the only separator that survives the
// round trip intact: the bullets themselves contain commas, semicolons and full stops,
// so any punctuation delimiter would re-split a single bullet into fragments when it is
// read back on another device.
const BULLET_SEPARATOR = "\n";

const toStoredText = (lines: string[] | null | undefined): string | null => {
  if (!Array.isArray(lines)) return null;
  const cleaned = lines.map((line) => line.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(BULLET_SEPARATOR) : null;
};

const toBullets = (text: string | null | undefined): string[] | null => {
  if (typeof text !== "string") return null;
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : null;
};

// The backend has no columns for the approving doctor or for "skipped", and is not ours to
// change, so both ride in existing fields:
//  - approval (doctor name) is a JSON trailer on the last line of `tips`;
//  - "skipped" is a prefix on `contentHash` (all text fields null), so it still goes stale
//    -- and the editor returns -- if a result is edited afterwards.
const APPROVAL_MARKER = "@@ai-approval@@";
const SKIPPED_PREFIX = "skipped:";

const splitApproval = (tips: string | null | undefined): { text: string | null; approval: AiApproval | null } => {
  if (typeof tips !== "string") return { text: null, approval: null };
  const idx = tips.indexOf(APPROVAL_MARKER);
  if (idx === -1) return { text: tips, approval: null };
  let approval: AiApproval | null = null;
  try {
    const parsed = JSON.parse(tips.slice(idx + APPROVAL_MARKER.length)) as Partial<AiApproval>;
    if (parsed && typeof parsed.doctorName === "string" && parsed.doctorName.trim()) {
      approval = { doctorName: parsed.doctorName, designation: parsed.designation?.trim() || undefined };
    }
  } catch {
    // Corrupt trailer: treat as unapproved rather than showing garbage.
  }
  return { text: tips.slice(0, idx), approval };
};

/** UI shape -> the flat, per-visit shape the backend stores. */
export const toAiClinicalObservation = (
  insights: AiReportInsights,
  contentHash: string
): AiClinicalObservation => {
  const tips = toStoredText(insights.tips);
  const approval = insights.approvedBy;
  const trailer = approval?.doctorName.trim()
    ? `${APPROVAL_MARKER}${JSON.stringify({ doctorName: approval.doctorName.trim(), designation: approval.designation?.trim() || undefined })}`
    : null;
  return {
    provisionalDiagnosis: toStoredText(insights.provisionalDiagnosis),
    clinicalInterpretation: toStoredText(insights.clinicalInterpretation),
    doctorToVisit: insights.doctorToVisit?.trim() || null,
    patientInterpretation: toStoredText(insights.patientInterpretation),
    tips: trailer ? [tips, trailer].filter(Boolean).join("\n") : tips,
    contentHash,
  };
};

/** Record that the AI section was deliberately skipped for the values behind `contentHash`. */
export const toSkippedObservation = (contentHash: string): AiClinicalObservation => ({
  provisionalDiagnosis: null,
  clinicalInterpretation: null,
  doctorToVisit: null,
  patientInterpretation: null,
  tips: null,
  contentHash: `${SKIPPED_PREFIX}${contentHash}`,
});

/** True when the saved record is a skip made against exactly these report values. */
export const isObservationSkipped = (
  observation: AiClinicalObservation | null | undefined,
  contentHash: string
): boolean => observation?.contentHash === `${SKIPPED_PREFIX}${contentHash}`;

/**
 * Stored shape -> UI shape. Returns null when there is effectively nothing stored, so a
 * missing record and a record whose fields are all blank both fall through to
 * generation instead of printing an empty AI card on the report.
 */
export const toAiReportInsights = (
  observation: AiClinicalObservation | null | undefined
): AiReportInsights | null => {
  if (!observation) return null;
  const { text: tipsText, approval } = splitApproval(observation.tips);

  const insights: AiReportInsights = {
    provisionalDiagnosis: toBullets(observation.provisionalDiagnosis),
    patientInterpretation: toBullets(observation.patientInterpretation),
    clinicalInterpretation: toBullets(observation.clinicalInterpretation),
    tips: toBullets(tipsText),
    doctorToVisit: observation.doctorToVisit?.trim() || null,
    approvedBy: approval,
  };

  const hasContent = [
    insights.provisionalDiagnosis,
    insights.patientInterpretation,
    insights.clinicalInterpretation,
    insights.tips,
    insights.doctorToVisit,
  ].some((value) => (Array.isArray(value) ? value.length > 0 : Boolean(value)));
  return hasContent ? insights : null;
};
