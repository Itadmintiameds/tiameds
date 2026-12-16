import type { AiHistoryPoint } from "@/lib/ai/labReportPrompt";
import type { AiReportInsights } from "@/types/aiInsights";

/**
 * Server-side lock on what counts as "earlier history" for the AI.
 *
 * The client already sends only earlier visits, but the model must never see a report as
 * its own prior test -- that is exactly how a first-time patient got "values are
 * unchanged compared with prior test". So the route re-checks here and keeps a point only
 * when it carries a visit id that is strictly lower than the visit being reported on.
 *
 * Fail-safe by design: a point with no visit id, or a request with no current visit id,
 * cannot be proven earlier, so it is dropped. Missing a real trend costs one bullet;
 * inventing one can mislead a doctor.
 */
export function selectEarlierHistory(history: unknown, currentVisitId: unknown): AiHistoryPoint[] {
  if (!Array.isArray(history)) return [];
  if (typeof currentVisitId !== "number" || !Number.isFinite(currentVisitId)) return [];

  return history.filter((point): point is AiHistoryPoint => {
    if (point == null || typeof point !== "object") return false;
    const visitId = (point as { visitId?: unknown }).visitId;
    return typeof visitId === "number" && Number.isFinite(visitId) && visitId < currentVisitId;
  });
}

/**
 * Wording that only makes sense when an earlier result exists. Used on the model's OUTPUT
 * when the patient has no earlier results at all: any bullet that still matches is a
 * claim about a test that was never done. This is a safety net for the known phrases, not
 * a proof -- the real protection is that the prompt never contains the cue in the first
 * place (see buildLabReportPrompt).
 */
const COMPARISON_PATTERNS: RegExp[] = [
  /\bunchanged\b/i,
  /\bno (significant )?change\b/i,
  /\bcompared (with|to)\b/i,
  /\b(prior|previous|earlier|past) (test|tests|visit|visits|report|reports|result|results|value|values|reading|readings|record|records)\b/i,
  /\bpreviously\b/i,
  /\bpersistent(ly)?\b|\bpersisting\b|\bpersists\b/i,
  /\blong-?\s?standing\b/i,
  /\bworsen(ed|ing|s)?\b/i,
  /\bimproved\b|\bimproving\b|\bimprovement\b/i,
  /\btrend(s|ing)?\b/i,
  /\bstable (compared|since|from|over)\b/i,
  /\bsince (the )?last\b/i,
  /\bas before\b/i,
  /\bagain\b/i,
];

// Only the fields that interpret THIS patient's results. Tips are general advice and
// legitimately use words like "improve" ("improve iron absorption").
const GUARDED_FIELDS = ["provisionalDiagnosis", "clinicalInterpretation", "patientInterpretation"] as const;

export interface RemovedComparison {
  field: (typeof GUARDED_FIELDS)[number];
  term: string;
}

export function findComparisonTerm(text: string): string | null {
  for (const pattern of COMPARISON_PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[0].toLowerCase();
  }
  return null;
}

/**
 * Drops every bullet that talks about an earlier test. Call it only when the patient has
 * no earlier results. A field left with no bullets becomes null (the same "nothing to say"
 * the model itself is allowed to return). Does not mutate its input.
 *
 * `removed` carries the field and the matched word only -- never the bullet text -- so it
 * is safe to log without writing patient content to the server logs.
 */
export function stripComparisonLanguage(insights: AiReportInsights): {
  insights: AiReportInsights;
  removed: RemovedComparison[];
} {
  const removed: RemovedComparison[] = [];
  const cleaned: AiReportInsights = { ...insights };

  for (const field of GUARDED_FIELDS) {
    const bullets = insights[field];
    if (!Array.isArray(bullets)) continue;

    const kept = bullets.filter((bullet) => {
      const term = findComparisonTerm(bullet);
      if (term) removed.push({ field, term });
      return term === null;
    });
    cleaned[field] = kept.length > 0 ? kept : null;
  }

  return { insights: cleaned, removed };
}
