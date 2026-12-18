import type { TestTatRow } from "@/types/statisticsData";
import { formatTatSeconds } from "@/app/(admin)/component/test/tatFormat";

// Shared by the Test Performance Summary table and its CSV so both always agree.

/** One table row: a test, with the labs in scope merged together. All times are seconds. */
export interface TestTatSummaryRow {
  testName: string;
  turnAroundSeconds: number | null;
  completedCount: number;
  avgTimeTakenSeconds: number | null;
  minTimeTakenSeconds: number | null;
  maxTimeTakenSeconds: number | null;
}

/**
 * The backend returns one row per (lab, test). Merge them per test name so "All Labs" shows each test once:
 * the average is weighted by how many tests each lab completed (so it equals the average over every completed
 * test, whichever lab it was in). With a single lab this is a no-op apart from sorting.
 * If labs configured different TATs for the same test, the TAT shown is their completed-weighted average.
 */
export const aggregateTestTat = (rows: TestTatRow[]): TestTatSummaryRow[] => {
  const groups = new Map<
    string,
    {
      testName: string;
      completed: number;
      avgSum: number;
      avgWeight: number;
      tatSum: number;
      tatWeight: number;
      min: number | null;
      max: number | null;
    }
  >();

  for (const row of rows) {
    const key = row.testName.trim().toLowerCase();
    let g = groups.get(key);
    if (!g) {
      g = { testName: row.testName.trim(), completed: 0, avgSum: 0, avgWeight: 0, tatSum: 0, tatWeight: 0, min: null, max: null };
      groups.set(key, g);
    }
    const weight = Math.max(row.completedCount, 0);
    g.completed += weight;
    if (typeof row.avgTimeTakenSeconds === "number") {
      g.avgSum += row.avgTimeTakenSeconds * weight;
      g.avgWeight += weight;
    }
    if (typeof row.turnAroundSeconds === "number") {
      g.tatSum += row.turnAroundSeconds * weight;
      g.tatWeight += weight;
    }
    if (typeof row.minTimeTakenSeconds === "number") g.min = g.min === null ? row.minTimeTakenSeconds : Math.min(g.min, row.minTimeTakenSeconds);
    if (typeof row.maxTimeTakenSeconds === "number") g.max = g.max === null ? row.maxTimeTakenSeconds : Math.max(g.max, row.maxTimeTakenSeconds);
  }

  return Array.from(groups.values())
    .map((g) => ({
      testName: g.testName,
      turnAroundSeconds: g.tatWeight > 0 ? Math.round(g.tatSum / g.tatWeight) : null,
      completedCount: g.completed,
      avgTimeTakenSeconds: g.avgWeight > 0 ? Math.round(g.avgSum / g.avgWeight) : null,
      minTimeTakenSeconds: g.min,
      maxTimeTakenSeconds: g.max,
    }))
    .sort((a, b) => a.testName.localeCompare(b.testName));
};

export type TatStatus = "within" | "exceeded" | "none";

/** Average time taken vs the test's TAT. "none" when either side is missing. */
export const getTatStatus = (row: Pick<TestTatSummaryRow, "turnAroundSeconds" | "avgTimeTakenSeconds">): TatStatus => {
  if (typeof row.turnAroundSeconds !== "number" || typeof row.avgTimeTakenSeconds !== "number") return "none";
  return row.avgTimeTakenSeconds > row.turnAroundSeconds ? "exceeded" : "within";
};

/** avg - TAT as "+HH:MM:SS" (over) / "-HH:MM:SS" (under) / "00:00:00"; "" when it can't be computed. */
export const formatTatDifference = (
  row: Pick<TestTatSummaryRow, "turnAroundSeconds" | "avgTimeTakenSeconds">
): string => {
  if (typeof row.turnAroundSeconds !== "number" || typeof row.avgTimeTakenSeconds !== "number") return "";
  const diff = row.avgTimeTakenSeconds - row.turnAroundSeconds;
  if (diff === 0) return formatTatSeconds(0);
  return `${diff > 0 ? "+" : "-"}${formatTatSeconds(Math.abs(diff))}`;
};

const STATUS_LABEL: Record<TatStatus, string> = {
  within: "Within TAT",
  exceeded: "Exceeded TAT",
  none: "No TAT set",
};
export const tatStatusLabel = (status: TatStatus): string => STATUS_LABEL[status];

const toCsvLine = (fields: unknown[]): string =>
  fields.map((field) => `"${String(field ?? "").replace(/"/g, '""')}"`).join(",");

const HEADERS = ["SI No.", "Test Name", "Test TAT", "Avg Time Taken", "Difference", "Status", "Completed Tests"];

export const buildTestTatCsv = (rows: TestTatSummaryRow[]): string =>
  [
    toCsvLine(HEADERS),
    ...rows.map((row, index) =>
      toCsvLine([
        index + 1,
        row.testName,
        formatTatSeconds(row.turnAroundSeconds),
        formatTatSeconds(row.avgTimeTakenSeconds),
        formatTatDifference(row),
        tatStatusLabel(getTatStatus(row)),
        row.completedCount,
      ])
    ),
  ].join("\n");
