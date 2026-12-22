"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dayjs from "dayjs";
import { ChevronDown, Flag } from "lucide-react";
import { toast } from "react-toastify";

import Loader from "../../common/Loader";
import type { TestTatReport, TestTatRow } from "@/types/statisticsData";
import { formatTatSeconds } from "@/app/(admin)/component/test/tatFormat";
import {
  aggregateTestTat,
  buildTestTatCsv,
  formatTatDifference,
  getTatStatus,
  tatStatusLabel,
  type TestTatSummaryRow,
} from "@/lib/stats/testTatCsv";
import { toExportLabLabel, withCsvHeading } from "@/lib/stats/dashboardCardCsv";
import { downloadCSV } from "@/utils/csvUtils";

const PAGE_SIZE = 50; // table rows per page (paging is done here, after merging the labs)
const FETCH_PAGE_SIZE = 200; // backend maximum per request

export interface TestPerformanceFetchArgs {
  labId?: number;
  startDate?: string;
  endDate?: string;
  page: number;
  size: number;
}

interface TestPerformanceSummaryProps {
  /** Loads one page of the report (super admin: every lab, or one via labId; admin: their lab). */
  fetchPage: (args: TestPerformanceFetchArgs) => Promise<TestTatReport>;
  /** The section's own date range (already resolved from its filter by the parent). */
  startDate?: string;
  endDate?: string;
  /** The parent's date filter dropdown for this section. */
  dateFilterControl: ReactNode;
  /** When given, shows the lab filter ("All Labs" + these); omit for a single-lab view. */
  labOptions?: Array<{ id: number; name: string }>;
  /** Name used in the CSV heading when there is no lab filter (single-lab view). */
  fixedLabName?: string;
}

const headerCell = "px-4 py-4 text-left text-label-l3 font-semibold text-pneutral-900";
const bodyCell = "border-b border-pneutral-100 px-4 py-2 text-p3 text-pneutral-900";

const TestPerformanceSummary: React.FC<TestPerformanceSummaryProps> = ({
  fetchPage,
  startDate,
  endDate,
  dateFilterControl,
  labOptions,
  fixedLabName,
}) => {
  // Section's own lab filter. Independent of the dashboard-wide lab filter; defaults to every lab.
  const [selectedLabId, setSelectedLabId] = useState<number | "all">("all");
  const [page, setPage] = useState(0);
  const [allRows, setAllRows] = useState<TestTatSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const labIdArg = selectedLabId === "all" ? undefined : selectedLabId;
  const selectedLabName =
    selectedLabId === "all" ? null : labOptions?.find((lab) => lab.id === selectedLabId)?.name ?? null;

  // The backend pages per (lab, test). Every page is fetched so the labs can be merged per test.
  const fetchEveryRow = useCallback(async (): Promise<TestTatRow[]> => {
    const rows: TestTatRow[] = [];
    let nextPage = 0;
    let pages = 1;
    while (nextPage < pages) {
      const result: TestTatReport = await fetchPage({
        labId: labIdArg,
        startDate,
        endDate,
        page: nextPage,
        size: FETCH_PAGE_SIZE,
      });
      rows.push(...result.rows.content);
      pages = result.rows.totalPages;
      nextPage += 1;
    }
    return rows;
  }, [fetchPage, labIdArg, startDate, endDate]);

  // A new lab or date range starts again from the first page.
  useEffect(() => {
    setPage(0);
  }, [selectedLabId, startDate, endDate]);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    fetchEveryRow()
      .then((rows) => {
        if (id === requestId.current) setAllRows(aggregateTestTat(rows));
      })
      .catch((e) => {
        if (id !== requestId.current) return; // a newer request superseded this one
        console.error("Error fetching test performance:", e);
        setError(e instanceof Error ? e.message : "Failed to load test performance");
        setAllRows([]);
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [fetchEveryRow]);

  const totalElements = allRows.length;
  const totalPages = Math.ceil(totalElements / PAGE_SIZE);
  const rows = allRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  // The CSV covers every row for the current filters, not just the page on screen.
  const handleDownloadCsv = () => {
    if (totalElements === 0) return;
    const labName = labOptions ? selectedLabName : fixedLabName ?? null;
    const title = labName ? `Test Performance Summary "${labName}"` : "Test Performance Summary (All Labs)";
    const heading =
      startDate && endDate
        ? `${title} - ${dayjs(startDate).format("DD/MM/YYYY")} to ${dayjs(endDate).format("DD/MM/YYYY")}`
        : title;
    downloadCSV(
      withCsvHeading(heading, buildTestTatCsv(allRows)),
      `test-performance-summary-${toExportLabLabel(labName)}.csv`
    );
    toast.info("Downloading file");
  };

  const colCount = 7;

  return (
    <div className="rounded-lg border border-pneutral-100 bg-base-white px-4 py-2 shadow-xsm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="text-p4 font-heading font-semibold text-pneutral-900">Test Performance Summary</h2>
        <div className="flex flex-wrap items-center gap-2">
          {dateFilterControl}
          {labOptions && (
            <div className="relative min-w-40 max-w-50">
              <select
                value={selectedLabId}
                onChange={(e) => setSelectedLabId(e.target.value === "all" ? "all" : Number(e.target.value))}
                className="w-full appearance-none truncate rounded-lg border border-pneutral-100 bg-pneutral-100 py-2 pl-4 pr-8 text-p3 font-medium text-pneutral-900 focus:outline-none focus:ring-2 focus:ring-secondary-500"
                aria-label="Filter test performance by lab"
              >
                <option value="all">All Labs</option>
                {labOptions.map((lab) => (
                  <option key={lab.id} value={lab.id} title={lab.name}>
                    {lab.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-pneutral-500"
              />
            </div>
          )}
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={loading || totalElements === 0}
            className="rounded-lg border border-success-500 bg-[#55D400] px-4 py-2 text-p3 font-medium text-pneutral-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Download as CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
        <table className="min-w-full border-separate border-spacing-y-0">
          <thead className="sticky top-0 bg-white z-10">
            <tr className="border-b border-pneutral-100 bg-pneutral-50">
              <th className={headerCell}>SI No.</th>
              <th className={headerCell}>Test Name</th>
              <th className={headerCell}>Test TAT</th>
              <th className={headerCell}>Avg Time Taken</th>
              <th className={headerCell}>Difference</th>
              <th className={headerCell}>Completed</th>
              <th className={headerCell}>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-8 text-center">
                  <div className="flex items-center justify-center">
                    <Loader type="spinner" size="sm" text="" />
                  </div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-8 text-center text-danger-500">
                  {error}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-8 text-center text-p3 text-pneutral-500">
                  No completed tests with a recorded time in this period
                </td>
              </tr>
            ) : (
              rows.map((row, index) => {
                const status = getTatStatus(row);
                // Colour already says good (green) / bad (red), so drop the +/- sign on screen.
                const difference = formatTatDifference(row).replace(/^[+-]/, "");
                return (
                  <tr
                    key={row.testName}
                    className="border-b border-pneutral-100 transition hover:bg-pneutral-50"
                  >
                    <td className={bodyCell}>{page * PAGE_SIZE + index + 1}</td>
                    <td className={`${bodyCell} font-medium`}>{row.testName}</td>
                    <td className={`${bodyCell} font-mono`}>{formatTatSeconds(row.turnAroundSeconds) || "-"}</td>
                    <td className={`${bodyCell} font-mono`}>{formatTatSeconds(row.avgTimeTakenSeconds) || "-"}</td>
                    <td
                      className={`${bodyCell} font-mono ${
                        status === "exceeded"
                          ? "text-warning-600" // this theme's "warning" scale is the red one
                          : status === "within"
                            ? "text-success-700"
                            : ""
                      }`}
                    >
                      {difference || "-"}
                    </td>
                    <td className={bodyCell}>{row.completedCount}</td>
                    <td className={bodyCell}>
                      {status === "none" ? (
                        <span className="text-pneutral-500" title={tatStatusLabel(status)}>
                          -
                        </span>
                      ) : (
                        <span title={tatStatusLabel(status)} className="inline-flex">
                          <Flag
                            size={18}
                            aria-label={tatStatusLabel(status)}
                            className={
                              status === "exceeded"
                                ? "fill-warning-500 text-warning-500"
                                : "fill-success-500 text-success-500"
                            }
                          />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && !error && (
        <div className="flex items-center justify-between gap-2 py-2 text-p3 text-pneutral-600">
          <span>
            Page {page + 1} of {totalPages} ({totalElements} tests)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={loading || page === 0}
              className="rounded-lg border border-pneutral-100 px-3 py-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={loading || page >= totalPages - 1}
              className="rounded-lg border border-pneutral-100 px-3 py-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TestPerformanceSummary;
