'use client';
import { doctorGetById } from '@/../services/doctorServices';
import { getHealthPackageById } from '@/../services/packageServices';
import { getTestById } from '@/../services/testService';
import { useLabs } from '@/context/LabContext';
import { Doctor } from '@/types/doctor/doctor';
import { Packages } from '@/types/package/package';
import { TestList } from '@/types/test/testlist';
import { Patient, BillingTransaction } from '@/types/patient/patient';
// import { calculateAge, formatAgeForDisplay } from '@/utils/ageUtils';
import { formatAgeForDisplay } from '@/utils/ageUtils';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf'
import React, { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReportPdfExporter } from '@/lib/whatsapp/whatsappReportBus';
import { canvasToCompactJpeg, WHATSAPP_CAPTURE_SCALE } from '@/lib/whatsapp/compactPdfImage';
import { FaFileInvoiceDollar, FaFilePdf, FaPrint, FaSignature } from 'react-icons/fa';
import Loader from '../common/Loader';
import { MdDownloading } from "react-icons/md";
import Image from 'next/image';
import PrintTypeSelect from '@/components/PrintTypeSelect';
import { usePrintType } from '@/hooks/usePrintType';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  LETTERHEAD_MARGINS,
  LETTERHEAD_MARGINS_MM,
  LETTERHEAD_OPTION,
  PDF_IMAGE_OFFSET_MM,
  PDF_IMAGE_WIDTH_MM,
  PLAIN_OPTION,
  PRINT_TYPE_OPTIONS,
  SAFE_BUDGET_MM,
} from '@/utils/printType';
import type { PrintType, PrintTypeOption } from '@/utils/printType';

// ---- Page geometry, in mm of the 210mm-wide virtual page that generatePDF() renders
// and rasterises. Every value below was measured from a real headless-Chrome render of
// this exact markup (not estimated), then rounded up slightly as a safety margin.
// Pagination is driven by these so a page holds as much as physically fits and no more
// — a small invoice stays on one page, a large one splits only where it genuinely must.
const LETTERHEAD_PAGE_PADDING_MM = LETTERHEAD_MARGINS_MM.top + LETTERHEAD_MARGINS_MM.bottom; // 56 top + 20 bottom
const PLAIN_PAGE_PADDING_MM = 10.6;          // 20px top + 20px bottom
const HEADER_PATIENT_MM = 56;                // invoice-no box + patient/visit/reference box.
                                             // Covers both header variants: letterhead
                                             // (logo suppressed, 53.9mm) and plain paper
                                             // (logo + lab name block, 55.5mm).
const FOOTER_MM = 28;                        // disclaimer + signatory + "powered by" strip
const TESTS_CHROME_MM = 19;                  // "Tests Conducted" heading + table header row
const TEST_ROW_MM = 7.5;                     // a single-line test row
const PACKAGES_CHROME_MM = 19;               // "Health Packages" heading + table header row
const PACKAGE_ROW_MM = 7.5;                  // a package's own single-line name/price row
const PACKAGE_INCLUDES_MM = 8;               // the "Includes:" label + surrounding cell padding
const PACKAGE_CHIP_ROW_MM = 6.2;             // each row of up to 3 included-test chips
const TRANSACTIONS_CHROME_MM = 41;           // heading + header row + the 2 totals rows
const TRANSACTIONS_CHROME_NO_TOTALS_MM = 18; // per-transaction mode omits the totals rows
const TRANSACTION_ROW_MM = 7.2;              // a single-line transaction row
const PAYMENT_SUMMARY_MM = 51;

// Long values wrap onto extra lines and make their row taller — the single biggest
// source of drift, since lab test names and payment remarks are free-form. Each extra
// wrapped line costs TEXT_LINE_MM. The per-column character budgets below were measured
// against the widest realistic characters (all-caps), so they under-estimate how much
// actually fits, which errs toward breaking a page early rather than clipping content.
const TEXT_LINE_MM = 4;
const TEST_NAME_CHARS_PER_LINE = 48;    // "Test Name" column of the 5-column tests table
const PACKAGE_NAME_CHARS_PER_LINE = 45; // "Package Name" column of the 4-column table
const TXN_REMARK_CHARS_PER_LINE = 12;   // "Remarks" column is narrow — 10 columns share the width

// Plain hex values (not Tailwind color-* classes) on purpose: Tailwind v4 generates
// its color palette via oklch()/color-mix(), which html2canvas cannot parse and will
// throw ("unsupported color function oklch") mid-PDF-capture, producing a blank page.
// Inline hex keeps the invoice visually identical while staying safe for html2canvas.
// Same convention as CommonReportView.tsx / CommonReportView2.tsx.
const INVOICE_COLORS = {
  black: '#000000',
  white: '#FFFFFF',
  gray600: '#4B5563',
  gray400: '#9CA3AF',
  gray300: '#D1D5DB',
};

// Letterhead margins, SAFE_BUDGET_MM and the page placement live in @/utils/printType so the
// lab report prints into the same box. Plain paper keeps its own invoice-specific padding.
const PLAIN_PAGE_PADDING = '20px';

// Explicit font stack: the invoice is rendered in a detached off-screen node and
// rasterised, so without a font set it falls back to the browser's serif default (Times).
// Inter is loaded app-wide via next/font (--font-inter); same stack as CommonReportView2.tsx.
const INVOICE_FONT_FAMILY = 'var(--font-inter), "Inter", "Helvetica Neue", Arial, sans-serif';

// html2canvas defaults to the screen's devicePixelRatio (often 1, ~100 DPI on A4), which
// prints soft. 3x gives ~300 DPI on the A4 page.
const PDF_CAPTURE_SCALE = 3;

// The invoice header logo used to be this static file, hardcoded. It now prefers the
// lab's own uploaded logo (labLogo/logo, set from the lab settings screen) and falls
// back to this so labs that have never uploaded one keep the header they had before
// rather than printing with no logo at all. Same asset CommonReportView.tsx uses.
const FALLBACK_LAB_LOGO_SRC = '/CUREPLUS HOSPITALS (1).png';

type PatientWithVisit = Patient;

type InvoicePrintType = PrintType | 'letterhead-dept' | 'plain-dept';

const INVOICE_PRINT_TYPE_OPTIONS: PrintTypeOption<InvoicePrintType>[] = [
  ...PRINT_TYPE_OPTIONS,
  { value: 'letterhead-dept', label: `${LETTERHEAD_OPTION.label} (Department-wise)` },
  { value: 'plain-dept', label: `${PLAIN_OPTION.label} (Department-wise)` },
];

interface InvoicePageData {
  tests: TestList[];
  departmentName?: string;
  packages: Packages[];
  transactions: BillingTransaction[];
  isLastTransactionsChunk: boolean;
  showSummary: boolean;
}

// Extra height a value adds by wrapping past one line in its column.
const wrapExtraMm = (text: string | undefined | null, charsPerLine: number): number =>
  (Math.max(1, Math.ceil((text?.length || 0) / charsPerLine)) - 1) * TEXT_LINE_MM;

const testRowMm = (test: TestList): number =>
  TEST_ROW_MM + wrapExtraMm(test.name, TEST_NAME_CHARS_PER_LINE);

const transactionRowMm = (txn: BillingTransaction): number =>
  TRANSACTION_ROW_MM + wrapExtraMm(txn.remarks, TXN_REMARK_CHARS_PER_LINE);

const packageHeightMm = (pkg: Packages): number => {
  const testCount = pkg.tests?.length || 0;
  // The included-test chips render in a 3-column grid under the package's own row.
  return PACKAGE_ROW_MM
    + wrapExtraMm(pkg.packageName, PACKAGE_NAME_CHARS_PER_LINE)
    + (testCount > 0 ? PACKAGE_INCLUDES_MM + Math.ceil(testCount / 3) * PACKAGE_CHIP_ROW_MM : 0);
};

interface PatientDetailsViewComponentProps {
  patient: PatientWithVisit;
  // Set by the WhatsApp dispatcher (off-screen render) to receive the invoice PDF builder.
  pdfExportRef?: MutableRefObject<ReportPdfExporter | null>;
}

const PatientDetailsViewComponent = ({ patient, pdfExportRef }: PatientDetailsViewComponentProps) => {
  const { currentLab } = useLabs();
  const [tests, setTests] = useState<TestList[]>([]);
  const [doctor, setDoctor] = useState<Doctor>();
  const [healthPackage, setHealthPackage] = useState<Packages[]>([]);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [printMode, setPrintMode] = useState<'all' | 'per-transaction' | 'no-transaction'>('no-transaction');
  const { printType, setPrintType, isLetterhead, showLabHeader } = usePrintType<InvoicePrintType>();
  const isDepartmentWise = printType === 'letterhead-dept' || printType === 'plain-dept';
  const invoiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setIsLoading(true);
        // Fetch tests
        if (patient?.visit?.testIds?.length && currentLab?.id) {
          const testPromises = patient.visit.testIds.map((id: number) =>
            id !== undefined ? getTestById(currentLab.id.toString(), id, patient.visit.visitId) : Promise.resolve(null)
          );
          const testResults = await Promise.all(testPromises);
          setTests(testResults.filter((test) => test !== null) as TestList[]);
        }

        // Fetch doctor
        if (patient?.visit?.doctorId && currentLab?.id) {
          const doctorResult = await doctorGetById(currentLab.id.toString(), Number(patient.visit.doctorId));
          setDoctor(doctorResult.data);
        }

        // Fetch health packages
        if (patient?.visit?.packageIds?.length && currentLab?.id) {
          const healthPackagePromises = patient.visit.packageIds.map((id: number) =>
            id !== undefined ? getHealthPackageById(currentLab.id, id) : Promise.resolve(null)
          );
          const healthPackageResults = await Promise.all(healthPackagePromises);
          const validPackages = healthPackageResults
            .filter((pkg) => pkg !== null && pkg.data !== null)
            .map((pkg) => pkg.data);
          setHealthPackage(validPackages as Packages[]);
        } else {
          setHealthPackage([]);
        }
      } catch (error) {
        // Handle data fetch error
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [patient, currentLab]);



  const getTestDiscount = (testId: number): { discountAmount: number; finalPrice: number } | null => {
    if (!patient?.visit?.listofeachtestdiscount) return null;
    return patient.visit.listofeachtestdiscount.find((item: { id: number; discountAmount: number; finalPrice: number }) => item.id === testId) || null;
  };

  const calculateTotal = () => {
    let total = 0;
    tests.forEach(test => {
      const discountInfo = getTestDiscount(test.id);
      total += discountInfo ? discountInfo.finalPrice : test.price;
    });
    healthPackage?.forEach(pkg => {
      const grossPrice = pkg.tests?.reduce((sum, t) => sum + t.price, 0) ?? pkg.price;
      total += grossPrice - (grossPrice * pkg.discount) / 100;
    });
    return total;
  };

  // Lays the invoice out across as few pages as physically fit, by measuring each
  // section against the page's real height budget rather than a fixed row count.
  // Sections are placed in the same order they render (tests -> packages -> payment
  // summary -> transactions), each flowing onto a new page only when the current one
  // is genuinely full, so a small invoice stays on a single page.
  const generateInvoicePages = (): InvoicePageData[] => {
    if (!invoiceRef.current) return [];

    const pageFixedMm = (isLetterhead ? LETTERHEAD_PAGE_PADDING_MM : PLAIN_PAGE_PADDING_MM)
      + HEADER_PATIENT_MM + FOOTER_MM;
    const budgetMm = SAFE_BUDGET_MM - pageFixedMm;

    const newPage = (departmentName?: string): InvoicePageData => ({
      tests: [], packages: [], transactions: [],
      isLastTransactionsChunk: false, showSummary: false, departmentName,
    });

    const pages: InvoicePageData[] = [];
    let current = newPage();
    let used = 0;

    const hasContent = () => current.tests.length > 0 || current.packages.length > 0
      || current.transactions.length > 0 || current.showSummary;
    const breakPage = (departmentName?: string) => {
      pages.push(current);
      current = newPage(departmentName);
      used = 0;
    };

    // --- Tests. Department-wise printing starts each department on its own page so
    // pages can be handed to the department that runs them.
    const testGroups: { departmentName?: string; items: TestList[] }[] = [];
    if (isDepartmentWise) {
      const byDepartment = new Map<string, TestList[]>();
      tests.forEach((test) => {
        const department = test.category || 'General';
        if (!byDepartment.has(department)) byDepartment.set(department, []);
        byDepartment.get(department)!.push(test);
      });
      Array.from(byDepartment.keys())
        .sort((a, b) => a.localeCompare(b))
        .forEach((department) => testGroups.push({ departmentName: department, items: byDepartment.get(department)! }));
    } else if (tests.length > 0) {
      testGroups.push({ items: tests });
    }

    testGroups.forEach((group) => {
      if (hasContent()) breakPage(group.departmentName);
      else current.departmentName = group.departmentName;

      group.items.forEach((test) => {
        const rowMm = testRowMm(test);
        const inc = rowMm + (current.tests.length === 0 ? TESTS_CHROME_MM : 0);
        if (hasContent() && used + inc > budgetMm) {
          breakPage(group.departmentName);
          current.tests.push(test);
          used = TESTS_CHROME_MM + rowMm;
        } else {
          current.tests.push(test);
          used += inc;
        }
      });
    });

    // --- Health packages
    (healthPackage || []).forEach((pkg) => {
      const pkgMm = packageHeightMm(pkg);
      const inc = pkgMm + (current.packages.length === 0 ? PACKAGES_CHROME_MM : 0);
      if (hasContent() && used + inc > budgetMm) {
        breakPage();
        current.packages.push(pkg);
        used = PACKAGES_CHROME_MM + pkgMm;
      } else {
        current.packages.push(pkg);
        used += inc;
      }
    });

    // --- Payment summary. In per-transaction mode a single transaction table renders
    // alongside it, so reserve that too.
    const allTransactions = patient?.visit?.billing?.transactions || [];
    const perTransactionExtraMm = printMode === 'per-transaction' && allTransactions.length > 0
      ? TRANSACTIONS_CHROME_NO_TOTALS_MM
        + Math.max(...allTransactions.map(transactionRowMm)) // any one of them may be the one rendered
      : 0;
    const summaryIncMm = PAYMENT_SUMMARY_MM + perTransactionExtraMm;
    if (hasContent() && used + summaryIncMm > budgetMm) breakPage();
    current.showSummary = true;
    used += summaryIncMm;

    // --- Transactions ("All Transactions" only; the other modes render a single
    // transaction next to the summary above, or none at all).
    if (printMode === 'all') {
      allTransactions.forEach((txn) => {
        const rowMm = transactionRowMm(txn);
        const inc = rowMm + (current.transactions.length === 0 ? TRANSACTIONS_CHROME_MM : 0);
        if (hasContent() && used + inc > budgetMm) {
          breakPage();
          current.transactions.push(txn);
          used = TRANSACTIONS_CHROME_MM + rowMm;
        } else {
          current.transactions.push(txn);
          used += inc;
        }
      });
    }

    pages.push(current);

    // The totals row belongs only on the final page of the transactions table.
    for (let i = pages.length - 1; i >= 0; i--) {
      if (pages[i].transactions.length > 0) {
        pages[i].isLastTransactionsChunk = true;
        break;
      }
    }

    return pages;
  };

  const formatPaymentMethod = (method: string) => {
    if (!method) return 'N/A';
    return method.split('+').map(m => m.charAt(0).toUpperCase() + m.slice(1)).join(' + ');
  };

  const formatDateTime = (dateString: string) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString();
  };

  const renderTransactionTable = (transaction?: BillingTransaction, displayTransactions?: BillingTransaction[], showTotals: boolean = true) => {
    const allTransactions: BillingTransaction[] = patient?.visit?.billing?.transactions || [];
    const transactions: BillingTransaction[] = transaction ? [transaction] : (displayTransactions ?? allTransactions);
    if (transactions.length === 0) return null;

    // Totals always reflect the full transaction list, even when only a subset of
    // rows (one paginated chunk) is being rendered on this particular page.
    const totalReceived = allTransactions.reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.received_amount || 0), 0);
    const remainingDue = Number(patient?.visit?.billing?.due_amount || 0);

    const c = INVOICE_COLORS;
    const thStyle = { borderColor: c.gray600, color: c.black };
    const tdStyle = { borderColor: c.gray400, color: c.black };
    const footTdStyle = { borderColor: c.gray600, color: c.black };

    return (
      <div className="mt-4 pt-2 border-t print:mt-3 print:pt-1.5" style={{ borderColor: c.gray600 }}>
        <h3 className="font-bold mb-1.5 text-xs print:mb-1 border-b pb-0.5 uppercase" style={{ color: c.black, borderColor: c.gray600 }}>Payment Transactions</h3>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full text-xs border-collapse border print:table-fixed print:w-full" style={{ borderColor: c.gray600 }}>
            <thead>
              <tr style={{ backgroundColor: c.white }}>
                <th className="p-1.5 font-semibold text-left border" style={thStyle}>Txn Code</th>
                <th className="p-1.5 font-semibold text-left border" style={thStyle}>Method</th>
                <th className="p-1.5 font-semibold text-right border" style={thStyle}>UPI</th>
                <th className="p-1.5 font-semibold text-right border" style={thStyle}>Card</th>
                <th className="p-1.5 font-semibold text-right border" style={thStyle}>Cash</th>
                <th className="p-1.5 font-semibold text-right border" style={thStyle}>Received</th>
                <th className="p-1.5 font-semibold text-right border" style={thStyle}>Due</th>
                <th className="p-1.5 font-semibold text-left border" style={thStyle}>Date/Time</th>
                <th className="p-1.5 font-semibold text-left border" style={thStyle}>By</th>
                <th className="p-1.5 font-semibold text-left border" style={thStyle}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {[...transactions]
                .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
                .map((txn: BillingTransaction, idx: number) => {
                  return (
                    <tr
                      key={`txn-${idx}`}
                      style={{ backgroundColor: c.white }}
                    >
                      <td className="p-1.5 border align-top leading-tight" style={tdStyle}>
                        {txn.transactionCode || txn.id || '-'}
                      </td>
                      <td className="p-1.5 border font-medium align-top leading-tight" style={tdStyle}>
                        {formatPaymentMethod(txn.payment_method)}
                      </td>
                      <td className="p-1.5 border align-top text-right leading-tight" style={tdStyle}>
                        {Number(txn.upi_amount ?? 0) > 0 ? `₹${Number(txn.upi_amount ?? 0).toFixed(2)}` : '-'}
                      </td>
                      <td className="p-1.5 border align-top text-right leading-tight" style={tdStyle}>
                        {Number(txn.card_amount ?? 0) > 0 ? `₹${Number(txn.card_amount ?? 0).toFixed(2)}` : '-'}
                      </td>
                      <td className="p-1.5 border align-top text-right leading-tight" style={tdStyle}>
                        {Number(txn.cash_amount ?? 0) > 0 ? `₹${Number(txn.cash_amount ?? 0).toFixed(2)}` : '-'}
                      </td>
                      <td className="p-1.5 border font-bold align-top text-right leading-tight" style={tdStyle}>
                        ₹{Number(txn.received_amount || 0).toFixed(2)}
                      </td>
                      <td className="p-1.5 border align-top text-right leading-tight" style={tdStyle}>
                        {Number(txn.due_amount ?? 0) > 0 ? `₹${Number(txn.due_amount ?? 0).toFixed(2)}` : '-'}
                      </td>
                      <td className="p-1.5 border whitespace-nowrap align-top leading-tight text-xs" style={tdStyle}>
                        {formatDateTime(txn.created_at || '')}
                      </td>
                      <td className="p-1.5 border align-top leading-tight" style={tdStyle}>
                        {txn.createdBy || '-'}
                      </td>
                      <td className="p-1.5 border align-top leading-tight" style={tdStyle}>
                        {txn.remarks || '-'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>

            {!transaction && showTotals && (
              <tfoot>
                <tr className="font-semibold" style={{ backgroundColor: c.white }}>
                  <td colSpan={2} className="p-1.5 border align-top" style={footTdStyle}>Total:</td>
                  <td className="p-1.5 border align-top text-right" style={footTdStyle}>
                    ₹{allTransactions
                      .reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.upi_amount || 0), 0)
                      .toFixed(2)}
                  </td>
                  <td className="p-1.5 border align-top text-right" style={footTdStyle}>
                    ₹{allTransactions
                      .reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.card_amount || 0), 0)
                      .toFixed(2)}
                  </td>
                  <td className="p-1.5 border align-top text-right" style={footTdStyle}>
                    ₹{allTransactions
                      .reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.cash_amount || 0), 0)
                      .toFixed(2)}
                  </td>
                  <td className="p-1.5 border font-bold align-top text-right" style={footTdStyle}>
                    ₹{totalReceived.toFixed(2)}
                  </td>
                  <td className="p-1.5 border font-bold align-top text-right" style={footTdStyle}>
                    ₹{remainingDue.toFixed(2)}
                  </td>
                  <td className="p-1.5 border align-top" style={footTdStyle}></td>
                  <td className="p-1.5 border align-top" style={footTdStyle}></td>
                  <td className="p-1.5 border align-top" style={footTdStyle}></td>
                </tr>
                <tr className="font-bold" style={{ backgroundColor: c.white }}>
                  <td colSpan={9} className="p-1.5 border align-top text-right" style={footTdStyle}>Net Amount:</td>
                  <td className="p-1.5 border font-bold align-top text-right" style={footTdStyle} colSpan={1}>
                    ₹{Number(patient?.visit?.billing?.netAmount || 0).toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  };

  const formatInvoiceDateTime = (dateString?: string) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('en-IN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  };

  const renderInvoicePage = (page: InvoicePageData, pageNumber: number, totalPages: number, transaction?: BillingTransaction, hideButtons: boolean = false) => {
    const { tests: pageTests, departmentName } = page;
    // Get invoice date/time from API - use billing createdAt or updatedAt or paymentDate
    const billing = patient?.visit?.billing;
    const invoiceDateTime = billing?.createdAt
      ? formatInvoiceDateTime(billing.createdAt)
      : (billing?.updatedAt
        ? formatInvoiceDateTime(billing.updatedAt)
        : (billing?.paymentDate
          ? formatInvoiceDateTime(billing.paymentDate)
          : formatInvoiceDateTime(new Date().toISOString())));

    const c = INVOICE_COLORS;

    return (
      <div
        key={`page-${pageNumber}${transaction ? `-txn-${transaction.id}` : ''}`}
        className="mb-6 @container"
        style={{
          fontFamily: INVOICE_FONT_FAMILY,
          // Fluid up to a real A4 width so the on-screen preview shrinks with the modal
          // instead of forcing a horizontal scrollbar. The PDF export mounts this page in a
          // container that is exactly A4_WIDTH_MM wide, where 100% resolves to the same A4
          // width this used to hardcode, so the exported page is unchanged.
          width: '100%',
          maxWidth: `${A4_WIDTH_MM}mm`,
          minHeight: `${A4_HEIGHT_MM}mm`,
          paddingTop: isLetterhead ? LETTERHEAD_MARGINS.top : PLAIN_PAGE_PADDING,
          paddingBottom: isLetterhead ? LETTERHEAD_MARGINS.bottom : PLAIN_PAGE_PADDING,
          paddingLeft: isLetterhead ? LETTERHEAD_MARGINS.left : PLAIN_PAGE_PADDING,
          paddingRight: isLetterhead ? LETTERHEAD_MARGINS.right : PLAIN_PAGE_PADDING,
          pageBreakAfter: pageNumber < totalPages ? 'always' : 'auto',
          backgroundColor: c.white
        }}
      >
        {/* Header Section - Compact */}
        <div className="flex justify-between items-start mb-4 border-b pb-2 @max-lg:flex-wrap @max-lg:gap-2" style={{ borderColor: c.gray600 }}>
          {showLabHeader ? (
            <div className="flex items-center gap-3 min-w-0">
              <div>
                <Image src={currentLab?.labLogo || currentLab?.logo || FALLBACK_LAB_LOGO_SRC}
                  alt="Lab Logo" width={70} height={44}
                  className="h-11 w-auto" priority loading="eager"
                  unoptimized crossOrigin="anonymous" data-print-logo="true"
                  quality={100}
                />
              </div>
              <div className="min-w-0 break-words">
                <h1 className="text-lg font-bold uppercase tracking-tight leading-tight" style={{ color: c.black }}>{currentLab?.name || 'DIAGNOSTIC CENTER'}</h1>
                <p className="text-xs leading-tight" style={{ color: c.black }}>{currentLab?.address || ''}</p>
                {(currentLab?.city || currentLab?.state) && (
                  <p className="text-xs leading-tight" style={{ color: c.black }}>
                    {[currentLab?.city, currentLab?.state].filter(Boolean).join(', ')}
                  </p>
                )}
                {currentLab?.labPhone && (
                  <p className="text-xs leading-tight" style={{ color: c.black }}>Phone: {currentLab.labPhone}</p>
                )}
              </div>
            </div>
          ) : (
            // Letterhead mode: physical stationery already has the lab's branding
            // pre-printed in the top ~56mm band, so leave that space empty instead of
            // drawing over it. The page's own top padding (above) reserves the space;
            // this empty node just keeps the flex row's two-item split intact so the
            // invoice no./date box on the right stays right-aligned.
            <div />
          )}
          <div className="text-right border px-3 py-1.5" style={{ borderColor: c.gray600, backgroundColor: c.white }}>
            <p className="text-xs font-bold mb-0.5" style={{ color: c.black }}>INVOICE</p>
            <p className="text-xs leading-tight" style={{ color: c.black }}><span className="font-semibold">No:</span> {patient?.visit?.billing?.billingCode || patient?.visit?.billing?.billingId || 'N/A'}</p>
            <p className="text-xs leading-tight" style={{ color: c.black }}><span className="font-semibold">Date:</span> {invoiceDateTime}</p>
          </div>
        </div>

        {/* Patient & Visit Info Section - Ultra Compact */}
        <div className="mb-4 border p-2" style={{ borderColor: c.gray600 }}>
          {/* Collapses by the page's own width (container query), not the viewport's, so the
              exported A4 page always keeps three columns however small the screen is. */}
          <div className="grid grid-cols-1 @lg:grid-cols-3 gap-3 text-xs break-words">
            <div>
              <p className="font-semibold mb-1 border-b pb-0.5" style={{ color: c.black, borderColor: c.gray400 }}>Patient</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Name:</span> {patient?.firstName || ''} {patient?.lastName || ''}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Age/Sex:</span> {formatAgeForDisplay(patient?.dateOfBirth, patient?.age)} / {patient?.gender || 'N/A'}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Contact:</span> {patient?.phone || 'N/A'}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Code:</span> {patient?.patientCode || 'N/A'}</p>
            </div>
            <div>
              <p className="font-semibold mb-1 border-b pb-0.5" style={{ color: c.black, borderColor: c.gray400 }}>Visit</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Date:</span> {patient?.visit?.visitDate ? new Date(patient.visit.visitDate).toLocaleDateString('en-IN') : 'N/A'}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Code:</span> {patient?.visit?.visitCode || 'N/A'}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">ID:</span> {patient?.visit?.visitId || 'N/A'}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Billing:</span> {patient?.visit?.billing?.billingCode || 'N/A'}</p>
            </div>
            <div>
              <p className="font-semibold mb-1 border-b pb-0.5" style={{ color: c.black, borderColor: c.gray400 }}>Reference</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Referred By:</span> {doctor?.name || 'N/A'}</p>
              <p className="leading-tight" style={{ color: c.black }}><span className="font-medium">Patient Type:</span> {patient?.visit?.visitType || 'N/A'}</p>
            </div>
          </div>
        </div>

        {/* Tests Table - Compact */}
        {pageTests.length > 0 && (
          <div className="mb-4">
            <h2 className="text-xs font-bold mb-1.5 border-b pb-0.5 uppercase" style={{ color: c.black, borderColor: c.gray600 }}>
              Tests Conducted{departmentName ? ` — Department: ${departmentName}` : ''}
            </h2>
            {/* Scrolls on its own, and only when the page itself is narrow; at A4 width this
                wrapper is a plain block so the exported page is untouched. */}
            <div className="@max-lg:overflow-x-auto">
              <table className="w-full border-collapse border text-xs" style={{ borderColor: c.gray600 }}>
                <thead>
                  <tr style={{ backgroundColor: c.white }}>
                    <th className="text-left p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Test Name</th>
                    <th className="text-left p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Category</th>
                    <th className="text-right p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Price</th>
                    <th className="text-right p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Discount</th>
                    <th className="text-right p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {pageTests.map((test, idx) => {
                    const discountInfo = getTestDiscount(test.id);
                    const originalPrice = discountInfo ? discountInfo.finalPrice + discountInfo.discountAmount : test.price;
                    const finalAmount = discountInfo ? discountInfo.finalPrice : test.price;
                    return (
                      <tr key={`test-${idx}`} style={{ backgroundColor: c.white }}>
                        <td className="p-1.5 border leading-tight break-words" style={{ borderColor: c.gray400, color: c.black }}>{test.name}</td>
                        <td className="p-1.5 border leading-tight break-words" style={{ borderColor: c.gray400, color: c.black }}>{test.category || 'General'}</td>
                        <td className="p-1.5 text-right border leading-tight" style={{ borderColor: c.gray400, color: c.black }}>₹{originalPrice.toFixed(2)}</td>
                        <td className="p-1.5 text-right border leading-tight" style={{ borderColor: c.gray400, color: c.black }}>
                          {discountInfo && discountInfo.discountAmount > 0 ? `-₹${discountInfo.discountAmount.toFixed(2)}` : '₹0.00'}
                        </td>
                        <td className="p-1.5 text-right border font-semibold leading-tight" style={{ borderColor: c.gray400, color: c.black }}>
                          ₹{finalAmount.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Packages Section (only on the page(s) this fix assigns them to) - Compact */}
        {page.packages.length > 0 && (
          <div className="mb-4">
            <h2 className="text-xs font-bold mb-1.5 border-b pb-0.5 uppercase" style={{ color: c.black, borderColor: c.gray600 }}>Health Packages</h2>
            <div className="@max-lg:overflow-x-auto">
              <table className="w-full border-collapse border text-xs" style={{ borderColor: c.gray600 }}>
                <thead>
                  <tr style={{ backgroundColor: c.white }}>
                    <th className="text-left p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Package Name</th>
                    <th className="text-right p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Price</th>
                    <th className="text-right p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Discount</th>
                    <th className="text-right p-1.5 font-semibold border" style={{ borderColor: c.gray600, color: c.black }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {page.packages.map((pkg, idx) => {
                    const grossPrice = pkg.tests?.reduce((sum, t) => sum + t.price, 0) ?? pkg.price;
                    const discountAmount = (grossPrice * pkg.discount) / 100;
                    return (
                    <React.Fragment key={`pkg-${idx}`}>
                      <tr style={{ backgroundColor: c.white }}>
                        <td className="p-1.5 border leading-tight break-words" style={{ borderColor: c.gray400, color: c.black }}>{pkg.packageName}</td>
                        <td className="p-1.5 text-right border leading-tight" style={{ borderColor: c.gray400, color: c.black }}>₹{grossPrice.toFixed(2)}</td>
                        <td className="p-1.5 text-right border leading-tight" style={{ borderColor: c.gray400, color: c.black }}>-₹{discountAmount.toFixed(2)}</td>
                        <td className="p-1.5 text-right border font-semibold leading-tight" style={{ borderColor: c.gray400, color: c.black }}>₹{(grossPrice - discountAmount).toFixed(2)}</td>
                      </tr>
                      {pkg.tests && pkg.tests.length > 0 && (
                        <tr style={{ backgroundColor: c.white }}>
                          <td colSpan={4} className="p-1.5 border" style={{ borderColor: c.gray400 }}>
                            <div className="pl-1">
                              <p className="text-xs font-semibold mb-0.5" style={{ color: c.black }}>Includes:</p>
                              <div className="grid grid-cols-3 gap-0.5">
                                {pkg.tests.map((test, testIdx) => (
                                  <div key={testIdx} className="text-xs p-0.5 border leading-tight break-words" style={{ backgroundColor: c.white, borderColor: c.gray300, color: c.black }}>
                                    {test.name}
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Payment Summary Section */}
        {page.showSummary && (() => {
          const summaryTxn = transaction ? transaction : undefined;
          const totalDue = summaryTxn
            ? Math.max(0, Number(summaryTxn.due_amount || 0))
            : Number(patient?.visit?.billing?.due_amount || 0);
          const dueAmount = Number(patient?.visit?.billing?.due_amount || 0);
          const isPaid = dueAmount === 0;

          return (
            <div className="border-t pt-2" style={{ borderColor: c.gray600 }}>
              <h2 className="text-xs font-bold mb-1.5 border-b pb-0.5 uppercase" style={{ color: c.black, borderColor: c.gray600 }}>Payment Summary</h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex justify-between py-1 border-b" style={{ borderColor: c.gray400 }}>
                  <span className="font-semibold" style={{ color: c.black }}>Tests Total:</span>
                  <span style={{ color: c.black }}>₹{tests.reduce((sum, test) => {
                    const discountInfo = getTestDiscount(test.id);
                    return sum + (discountInfo ? discountInfo.finalPrice : test.price);
                  }, 0).toFixed(2)}</span>
                </div>
                {healthPackage && healthPackage.length > 0 && (
                  <div className="flex justify-between py-1 border-b" style={{ borderColor: c.gray400 }}>
                    <span className="font-semibold" style={{ color: c.black }}>Packages Total:</span>
                    <span style={{ color: c.black }}>₹{healthPackage.reduce((sum, pkg) => {
                      const grossPrice = pkg.tests?.reduce((s, t) => s + t.price, 0) ?? pkg.price;
                      return sum + (grossPrice - (grossPrice * pkg.discount) / 100);
                    }, 0).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between py-1 border-b font-bold" style={{ borderColor: c.gray400 }}>
                  <span style={{ color: c.black }}>Subtotal:</span>
                  <span style={{ color: c.black }}>₹{calculateTotal().toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1 border-b" style={{ borderColor: c.gray400 }}>
                  <span style={{ color: c.black }}>Discount:</span>
                  <span style={{ color: c.black }}>-₹{Number(patient?.visit?.billing?.discount || 0).toFixed(2)}</span>
                </div>
                <div className="col-span-2 flex justify-between py-2 font-bold border px-2 mt-1" style={{ backgroundColor: c.white, borderColor: c.gray600, color: c.black }}>
                  <span>TOTAL AMOUNT:</span>
                  <span>
                    ₹{Number(patient?.visit?.billing?.netAmount || calculateTotal()).toFixed(2)}
                    {totalDue > 0 && (
                      <span className="ml-2 text-xs">(Due: ₹{totalDue.toFixed(2)})</span>
                    )}
                  </span>
                </div>
                <div className="col-span-2 grid grid-cols-3 gap-2 mt-1.5 pt-1.5 border-t text-xs" style={{ borderColor: c.gray400 }}>
                  <div>
                    <span className="font-semibold" style={{ color: c.black }}>Status:</span>
                    <span className="ml-1 font-bold" style={{ color: c.black }}>{isPaid ? 'PAID' : (patient?.visit?.billing?.paymentStatus || 'DUE')}</span>
                  </div>
                  <div>
                    <span className="font-semibold" style={{ color: c.black }}>Method:</span>
                    <span className="ml-1" style={{ color: c.black }}>{formatPaymentMethod(summaryTxn ? summaryTxn.payment_method : (patient?.visit?.billing?.paymentMethod || 'N/A'))}</span>
                  </div>
                  <div>
                    <span className="font-semibold" style={{ color: c.black }}>Date:</span>
                    <span className="ml-1" style={{ color: c.black }}>{invoiceDateTime}</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Transactions Table */}
        {printMode === 'all' && page.transactions.length > 0 && renderTransactionTable(undefined, page.transactions, page.isLastTransactionsChunk)}
        {printMode === 'per-transaction' && transaction && page.showSummary && renderTransactionTable(transaction)}

        {/* Individual Transaction Action Buttons - Only for Per Transaction mode */}
        {!hideButtons && printMode === 'per-transaction' && transaction && (
          <div className="mt-6 pt-4 border-t border-gray-200 print:hidden">
            <div className="flex justify-end gap-2">
              <button
                onClick={() => generatePDF('print', transaction)}
                disabled={isGeneratingPDF || isLoading}
                className="px-3 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center gap-1 disabled:opacity-50 text-xs"
              >
                {isGeneratingPDF ? (
                  <MdDownloading className="animate-spin" size={12} />
                ) : (
                  <FaPrint size={12} />
                )}
                {isGeneratingPDF ? 'Generating...' : 'Print'}
              </button>
              <button
                onClick={() => generatePDF('download', transaction)}
                disabled={isGeneratingPDF || isLoading}
                className="px-3 py-1.5 bg-green-600 text-white rounded hover:bg-green-700 flex items-center gap-1 disabled:opacity-50 text-xs"
              >
                <FaFilePdf size={12} />
                PDF
              </button>
            </div>
          </div>
        )}

        {/* Footer - Compact */}
        <div className="mt-4 pt-2 border-t text-center text-xs" style={{ borderColor: c.gray600 }}>
          <p className="mb-1 leading-tight" style={{ color: c.black }}>This is an electronically generated invoice. No signature required.</p>
          <p className="mb-2 leading-tight" style={{ color: c.black }}>For queries, contact: {currentLab?.name || 'N/A'}</p>
          <div className="mt-2 flex justify-between items-center border-t pt-1.5" style={{ borderColor: c.gray400 }}>
            <div className="flex items-center gap-1">
              <FaSignature className="text-xs" style={{ color: c.black }} />
              <span className="font-semibold text-xs" style={{ color: c.black }}>Authorized Signatory</span>
            </div>
            <p className="text-xs" style={{ color: c.black }}><span className="font-semibold">Generated:</span> {invoiceDateTime}</p>
          </div>
          <div className="mt-2 flex justify-center items-center pt-1.5 border-t" style={{ borderColor: c.gray400 }}>
            <Image src="/tiamed1.svg" alt="TiaMeds Logo" width={14} height={14} className="h-3.5 mr-1.5" style={{ filter: 'grayscale(100%)' }} />
            <span className="text-xs font-medium" style={{ color: c.black }}>Powered by TiaMeds Technologies Pvt.Ltd</span>
          </div>
        </div>
      </div>
    );
  };

  // Rasterises the invoice into a jsPDF document. Shared by the Print / PDF buttons and the WhatsApp
  // dispatcher, so the bill a patient gets on WhatsApp is exactly the one the counter prints.
  // `strict` (WhatsApp) throws if any page fails to render; the buttons keep their lenient behaviour of
  // skipping a failed page.
  const buildInvoicePdf = async (specificTransaction?: BillingTransaction, strict = false, compact = false): Promise<jsPDF> => {
      const pages = generateInvoicePages();
      const transactions = patient?.visit?.billing?.transactions || [];
      const pdf = new jsPDF('p', 'mm', 'a4');

      const renderPages = () => {
        // If specific transaction is provided, generate only for that transaction
        if (specificTransaction) {
          return pages.map((page, index) =>
            renderInvoicePage(page, index + 1, pages.length, specificTransaction, true)
          );
        }

        if (printMode === 'per-transaction' && transactions.length > 0) {
          // Generate one invoice per transaction
          return transactions.flatMap((txn: BillingTransaction) => {
            return pages.map((page, index) =>
              renderInvoicePage(page, index + 1, pages.length, txn, true)
            );
          });
        } else {
          // 'no-transaction' or 'all' (the latter's transactions are already assigned
          // per-page inside `pages` by generateInvoicePages())
          return pages.map((page, index) =>
            renderInvoicePage(page, index + 1, pages.length, undefined, true)
          );
        }
      };

      const pagesToRender = renderPages();
      if (strict && pagesToRender.length === 0) throw new Error('Invoice has nothing to render');

      for (let i = 0; i < pagesToRender.length; i++) {
        if (i > 0) pdf.addPage();

        const tempDiv = document.createElement('div');
        tempDiv.style.position = 'absolute';
        tempDiv.style.left = '-9999px';
        tempDiv.style.width = `${A4_WIDTH_MM}mm`;
        document.body.appendChild(tempDiv);

        await new Promise<void>((resolve, reject) => {
          const root = createRoot(tempDiv);
          root.render(pagesToRender[i]);

          setTimeout(async () => {
            try {
              // Make sure Inter (regular + bold) is loaded before rasterising, otherwise
              // the capture can snapshot the fallback font.
              await Promise.all([
                document.fonts.load('400 12px Inter'),
                document.fonts.load('700 12px Inter'),
              ]).catch(() => undefined);
              await document.fonts.ready;

              const canvas = await html2canvas(tempDiv.firstChild as HTMLElement, {
                logging: false,
                useCORS: true,
                allowTaint: true,
                scale: compact ? WHATSAPP_CAPTURE_SCALE : PDF_CAPTURE_SCALE,
                backgroundColor: INVOICE_COLORS.white
              });

              const imgWidth = PDF_IMAGE_WIDTH_MM;
              const imgHeight = (canvas.height * imgWidth) / canvas.width;

              if (compact) {
                // WhatsApp copy: smaller file (see compactPdfImage). Print/download keep the lossless PNG.
                pdf.addImage(canvasToCompactJpeg(canvas), 'JPEG', PDF_IMAGE_OFFSET_MM, PDF_IMAGE_OFFSET_MM, imgWidth, imgHeight, undefined, 'FAST');
              } else {
                pdf.addImage(canvas.toDataURL('image/png'), 'PNG', PDF_IMAGE_OFFSET_MM, PDF_IMAGE_OFFSET_MM, imgWidth, imgHeight, undefined, 'FAST');
              }

              document.body.removeChild(tempDiv);
              resolve();
            } catch (err) {
              // Handle page generation error
              console.error('PDF page generation failed:', err);
              document.body.removeChild(tempDiv);
              // a silently blank page must never reach a patient
              if (strict) reject(err);
              else resolve();
            }
          }, 500);
        });
      }

      return pdf;
  };

  const generatePDF = async (action: 'print' | 'download', specificTransaction?: BillingTransaction) => {
    if (!invoiceRef.current) return;

    setIsGeneratingPDF(true);
    setError(null);

    try {
      const pdf = await buildInvoicePdf(specificTransaction);

      if (action === 'print') {
        const pdfBlob = pdf.output('blob');
        const pdfUrl = URL.createObjectURL(pdfBlob);
        const printWindow = window.open(pdfUrl);
        if (printWindow) {
          printWindow.onload = () => {
            printWindow.print();
          };
        }
      } else {
        const transactionSuffix = specificTransaction ? `_txn_${specificTransaction.id}` : '';
        pdf.save(`invoice_${patient?.firstName}_${patient?.lastName || 'patient'}${transactionSuffix}.pdf`);
      }
    } catch (err) {
      // Handle PDF generation error
      setError('Failed to generate PDF. Please try again.');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  // Hand the PDF builder to the WhatsApp dispatcher when it renders this view off-screen. Re-assigned
  // after every render so `build` always closes over the loaded tests / packages / doctor.
  useEffect(() => {
    if (!pdfExportRef) return;
    pdfExportRef.current = {
      build: async () => (await buildInvoicePdf(undefined, true, true)).output('blob'),
      isReady: () => !isLoading && !isGeneratingPDF && !!invoiceRef.current,
    };
  });
  useEffect(() => {
    if (!pdfExportRef) return;
    return () => {
      pdfExportRef.current = null;
    };
  }, [pdfExportRef]);

  const handlePrint = async () => {
    await generatePDF('print');
  };

  const handleDownloadPDF = async () => {
    await generatePDF('download');
  };

  const renderInvoicePreview = () => {
    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center h-64">
          <Loader type="progress" fullScreen={false} text="Loading invoice data..." />
        </div>
      );
    }

    const pages = generateInvoicePages();
    const transactions = patient?.visit?.billing?.transactions || [];

    if (printMode === 'per-transaction' && transactions.length > 0) {
      return transactions.flatMap((txn: BillingTransaction) => {
        return pages.map((page, index) =>
          renderInvoicePage(page, index + 1, pages.length, txn, false)
        );
      });
    } else {
      // 'no-transaction' or 'all' (the latter's transactions are already assigned
      // per-page inside `pages` by generateInvoicePages())
      return pages.map((page, index) =>
        renderInvoicePage(page, index + 1, pages.length, undefined, false)
      );
    }
  };

  if (!currentLab || !patient) {
    return (
      <div className="flex flex-col items-center justify-center h-64">
        <Loader type="progress" fullScreen={false} text="Loading lab and patient data..." />
      </div>
    );
  }

  return (
    <>
      <div className="w-full max-w-4xl mx-auto">
        {/* Action Buttons. Wraps instead of overflowing: the title keeps its full width on its
            own row and the controls drop below it whenever they don't fit beside it. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-4 print:hidden">
          <div className="text-sm text-black flex items-center gap-2">
            <FaFileInvoiceDollar className="shrink-0" />
            <span>Invoice for Visit Code: {patient?.visit?.visitCode || patient?.visit?.visitId || 'N/A'}</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 w-full sm:w-auto">
            <PrintTypeSelect
              value={printType}
              onChange={setPrintType}
              options={INVOICE_PRINT_TYPE_OPTIONS}
              disabled={isGeneratingPDF}
            />

            <div className="flex gap-3 items-center w-full sm:w-auto">
              <label className="text-sm font-medium whitespace-nowrap">Print Mode:</label>
              <select
                value={printMode}
                onChange={(e) => setPrintMode(e.target.value as "all" | "per-transaction" | "no-transaction")}
                className="border rounded px-2 py-1 text-sm min-w-0 flex-1 sm:flex-none sm:min-w-[150px]"
                disabled={isGeneratingPDF}
              >
                <option value="all">All Transactions</option>
                <option value="per-transaction">Per Transaction</option>
                <option value="no-transaction">No Transactions</option>
              </select>
            </div>

            <div className="flex gap-2 w-full sm:w-auto">
              <button
                onClick={handlePrint}
                disabled={isGeneratingPDF || isLoading}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center justify-center gap-2 disabled:opacity-50 flex-1 sm:flex-none"
              >
                {isGeneratingPDF ? (
                  <MdDownloading className="animate-spin" />
                ) : (
                  <FaPrint />
                )}
                {isGeneratingPDF ? 'Generating...' : 'Print'}
              </button>
              <button
                onClick={handleDownloadPDF}
                disabled={isGeneratingPDF || isLoading}
                className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 flex items-center justify-center gap-2 disabled:opacity-50 flex-1 sm:flex-none"
              >
                <FaFilePdf />
                PDF
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-2 bg-black text-white rounded text-sm print:hidden">
            {error}
          </div>
        )}

        {/* Invoice Container */}
        <div ref={invoiceRef}>
          {renderInvoicePreview()}
        </div>
      </div>
    </>
  );
};

export default PatientDetailsViewComponent;











// old code , written by abhishek , do not change it .........................................................

// 'use client';
// import { doctorGetById } from '@/../services/doctorServices';
// import { getHealthPackageById } from '@/../services/packageServices';
// import { getTestById } from '@/../services/testService';
// import { useLabs } from '@/context/LabContext';
// import { Doctor } from '@/types/doctor/doctor';
// import { Packages } from '@/types/package/package';
// import { TestList } from '@/types/test/testlist';
// import { Patient, BillingTransaction } from '@/types/patient/patient';
// // import { calculateAge, formatAgeForDisplay } from '@/utils/ageUtils';
// import { formatAgeForDisplay } from '@/utils/ageUtils';
// import html2canvas from 'html2canvas';
// import jsPDF from 'jspdf'
// import React, { useEffect, useRef, useState } from 'react';
// import { createRoot } from 'react-dom/client';
// import { FaFileInvoiceDollar, FaFilePdf, FaPrint, FaSignature } from 'react-icons/fa';
// import Loader from '../common/Loader';
// import { MdDownloading } from "react-icons/md";
// import Image from 'next/image';

// const A4_WIDTH = 210; // mm
// const TESTS_PER_PAGE = 10;

// type PatientWithVisit = Patient;

// const PatientDetailsViewComponent = ({ patient }: { patient: PatientWithVisit }) => {
//   const { currentLab } = useLabs();
//   const [tests, setTests] = useState<TestList[]>([]);
//   const [doctor, setDoctor] = useState<Doctor>();
//   const [healthPackage, setHealthPackage] = useState<Packages[]>([]);
//   const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
//   const [error, setError] = useState<string | null>(null);
//   const [isLoading, setIsLoading] = useState(true);
//   const [printMode, setPrintMode] = useState<'all' | 'per-transaction' | 'no-transaction'>('no-transaction');
//   const invoiceRef = useRef<HTMLDivElement>(null);

//   useEffect(() => {
//     const fetchData = async () => {
//       try {
//         setIsLoading(true);
//         // Fetch tests
//         if (patient?.visit?.testIds?.length && currentLab?.id) {
//           const testPromises = patient.visit.testIds.map((id: number) =>
//             id !== undefined ? getTestById(currentLab.id.toString(), id) : Promise.resolve(null)
//           );
//           const testResults = await Promise.all(testPromises);
//           setTests(testResults.filter((test) => test !== null) as TestList[]);
//         }

//         // Fetch doctor
//         if (patient?.visit?.doctorId && currentLab?.id) {
//           const doctorResult = await doctorGetById(currentLab.id.toString(), Number(patient.visit.doctorId));
//           setDoctor(doctorResult.data);
//         }

//         // Fetch health packages
//         if (patient?.visit?.packageIds?.length && currentLab?.id) {
//           const healthPackagePromises = patient.visit.packageIds.map((id: number) =>
//             id !== undefined ? getHealthPackageById(currentLab.id, id) : Promise.resolve(null)
//           );
//           const healthPackageResults = await Promise.all(healthPackagePromises);
//           const validPackages = healthPackageResults
//             .filter((pkg) => pkg !== null && pkg.data !== null)
//             .map((pkg) => pkg.data);
//           setHealthPackage(validPackages as Packages[]);
//         } else {
//           setHealthPackage([]);
//         }
//       } catch (error) {
//         // Handle data fetch error
//       } finally {
//         setIsLoading(false);
//       }
//     };

//     fetchData();
//   }, [patient, currentLab]);



//   const getTestDiscount = (testId: number) => {
//     if (!patient?.visit?.listofeachtestdiscount) return { discountAmount: 0, finalPrice: 0 };
//     const discountInfo = patient.visit.listofeachtestdiscount.find((item: { id: number; discountAmount: number; finalPrice: number }) => item.id === testId);
//     return discountInfo || { discountAmount: 0, finalPrice: 0 };
//   };

//   const calculateTotal = () => {
//     let total = 0;
//     tests.forEach(test => {
//       const discountInfo = getTestDiscount(test.id);
//       total += discountInfo.finalPrice || test.price;
//     });
//     healthPackage?.forEach(pkg => total += (pkg.price - pkg.discount));
//     return total;
//   };

//   const generateInvoicePages = () => {
//     if (!invoiceRef.current) return [];

//     const testChunks = [];
//     for (let i = 0; i < tests.length; i += TESTS_PER_PAGE) {
//       testChunks.push(tests.slice(i, i + TESTS_PER_PAGE));
//     }

//     if (testChunks.length === 0) testChunks.push([]);

//     return testChunks;
//   };

//   const formatPaymentMethod = (method: string) => {
//     if (!method) return 'N/A';
//     return method.split('+').map(m => m.charAt(0).toUpperCase() + m.slice(1)).join(' + ');
//   };

//   const formatDateTime = (dateString: string) => {
//     if (!dateString) return 'N/A';
//     const date = new Date(dateString);
//     return date.toLocaleString();
//   };

//   const renderTransactionTable = (transaction?: BillingTransaction) => {
//     const transactions: BillingTransaction[] = transaction ? [transaction] : (patient?.visit?.billing?.transactions || []);
//     if (transactions.length === 0) return null;

//     // Use API's due_amount instead of calculating on frontend
//     const totalReceived = transactions.reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.received_amount || 0), 0);
//     const remainingDue = Number(patient?.visit?.billing?.due_amount || 0);

//     return (
//       <div className="mt-4 pt-2 border-t border-gray-600 print:mt-3 print:pt-1.5">
//         <h3 className="font-bold text-black mb-1.5 text-xs print:mb-1 border-b border-gray-600 pb-0.5 uppercase">Payment Transactions</h3>
//         <div className="overflow-x-auto print:overflow-visible">
//           <table className="w-full text-xs border-collapse border border-gray-600 print:table-fixed print:w-full">
//             <thead>
//               <tr className="bg-white">
//                 <th className="p-1.5 font-semibold text-left border border-gray-600 text-black">Txn Code</th>
//                 <th className="p-1.5 font-semibold text-left border border-gray-600 text-black">Method</th>
//                 <th className="p-1.5 font-semibold text-right border border-gray-600 text-black">UPI</th>
//                 <th className="p-1.5 font-semibold text-right border border-gray-600 text-black">Card</th>
//                 <th className="p-1.5 font-semibold text-right border border-gray-600 text-black">Cash</th>
//                 <th className="p-1.5 font-semibold text-right border border-gray-600 text-black">Received</th>
//                 <th className="p-1.5 font-semibold text-right border border-gray-600 text-black">Due</th>
//                 <th className="p-1.5 font-semibold text-left border border-gray-600 text-black">Date/Time</th>
//                 <th className="p-1.5 font-semibold text-left border border-gray-600 text-black">By</th>
//                 <th className="p-1.5 font-semibold text-left border border-gray-600 text-black">Remarks</th>
//               </tr>
//             </thead>
//             <tbody>
//               {[...transactions]
//                 .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
//                 .map((txn: BillingTransaction, idx: number) => {
//                   return (
//                     <tr
//                       key={`txn-${idx}`}
//                       className="bg-white"
//                     >
//                       <td className="p-1.5 border border-gray-400 align-top text-black leading-tight">
//                         {txn.transactionCode || txn.id || '-'}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 font-medium align-top text-black leading-tight">
//                         {formatPaymentMethod(txn.payment_method)}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 align-top text-right text-black leading-tight">
//                         {Number(txn.upi_amount ?? 0) > 0 ? `₹${Number(txn.upi_amount ?? 0).toFixed(2)}` : '-'}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 align-top text-right text-black leading-tight">
//                         {Number(txn.card_amount ?? 0) > 0 ? `₹${Number(txn.card_amount ?? 0).toFixed(2)}` : '-'}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 align-top text-right text-black leading-tight">
//                         {Number(txn.cash_amount ?? 0) > 0 ? `₹${Number(txn.cash_amount ?? 0).toFixed(2)}` : '-'}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 font-bold align-top text-right text-black leading-tight">
//                         ₹{Number(txn.received_amount || 0).toFixed(2)}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 align-top text-right text-black leading-tight">
//                         {Number(txn.due_amount ?? 0) > 0 ? `₹${Number(txn.due_amount ?? 0).toFixed(2)}` : '-'}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 whitespace-nowrap align-top text-black leading-tight text-xs">
//                         {formatDateTime(txn.created_at || '')}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 align-top text-black leading-tight">
//                         {txn.createdBy || '-'}
//                       </td>
//                       <td className="p-1.5 border border-gray-400 align-top text-black leading-tight">
//                         {txn.remarks || '-'}
//                       </td>
//                     </tr>
//                   );
//                 })}
//             </tbody>

//             {!transaction && (
//               <tfoot>
//                 <tr className="bg-white font-semibold">
//                   <td colSpan={2} className="p-1.5 border border-gray-600 align-top text-black">Total:</td>
//                   <td className="p-1.5 border border-gray-600 align-top text-right text-black">
//                     ₹{transactions
//                       .reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.upi_amount || 0), 0)
//                       .toFixed(2)}
//                   </td>
//                   <td className="p-1.5 border border-gray-600 align-top text-right text-black">
//                     ₹{transactions
//                       .reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.card_amount || 0), 0)
//                       .toFixed(2)}
//                   </td>
//                   <td className="p-1.5 border border-gray-600 align-top text-right text-black">
//                     ₹{transactions
//                       .reduce((sum: number, txn: BillingTransaction) => sum + Number(txn.cash_amount || 0), 0)
//                       .toFixed(2)}
//                   </td>
//                   <td className="p-1.5 border border-gray-600 font-bold align-top text-right text-black">
//                     ₹{totalReceived.toFixed(2)}
//                   </td>
//                   <td className="p-1.5 border border-gray-600 font-bold align-top text-right text-black">
//                     ₹{remainingDue.toFixed(2)}
//                   </td>
//                   <td className="p-1.5 border border-gray-600 align-top"></td>
//                   <td className="p-1.5 border border-gray-600 align-top"></td>
//                   <td className="p-1.5 border border-gray-600 align-top"></td>
//                 </tr>
//                 <tr className="bg-white font-bold">
//                   <td colSpan={9} className="p-1.5 border border-gray-600 align-top text-right text-black">Net Amount:</td>
//                   <td className="p-1.5 border border-gray-600 font-bold align-top text-right text-black" colSpan={1}>
//                     ₹{Number(patient?.visit?.billing?.netAmount || 0).toFixed(2)}
//                   </td>
//                 </tr>
//               </tfoot>
//             )}
//           </table>
//         </div>
//       </div>
//     );
//   };

//   const formatInvoiceDateTime = (dateString?: string) => {
//     if (!dateString) return 'N/A';
//     const date = new Date(dateString);
//     return date.toLocaleString('en-IN', {
//       year: 'numeric',
//       month: '2-digit',
//       day: '2-digit',
//       hour: '2-digit',
//       minute: '2-digit',
//       second: '2-digit',
//       hour12: true
//     });
//   };

//   const renderInvoicePage = (pageTests: TestList[], pageNumber: number, totalPages: number, transaction?: BillingTransaction, hideButtons: boolean = false) => {
//     // Get invoice date/time from API - use billing createdAt or updatedAt or paymentDate
//     const billing = patient?.visit?.billing;
//     const invoiceDateTime = billing?.createdAt
//       ? formatInvoiceDateTime(billing.createdAt)
//       : (billing?.updatedAt
//         ? formatInvoiceDateTime(billing.updatedAt)
//         : (billing?.paymentDate
//           ? formatInvoiceDateTime(billing.paymentDate)
//           : formatInvoiceDateTime(new Date().toISOString())));

//     return (
//       <div
//         key={`page-${pageNumber}${transaction ? `-txn-${transaction.id}` : ''}`}
//         className="bg-white p-5 mb-6 font-sans"
//         style={{
//           width: '210mm',
//           minHeight: '297mm',
//           pageBreakAfter: pageNumber < totalPages ? 'always' : 'auto'
//         }}
//       >
//         {/* Header Section - Compact */}
//         <div className="flex justify-between items-start mb-4 border-b border-gray-600 pb-2">
//           <div className="flex items-center gap-3">
//             <div>
//               <Image src="/CUREPLUS HOSPITALS (1).png"
//                 alt="Lab Logo" width={70} height={44}
//                 className="h-11 w-auto" priority loading="eager"
//                 unoptimized crossOrigin="anonymous" data-print-logo="true"
//                 quality={100}
//               />
//             </div>
//             <div>
//               <h1 className="text-lg font-bold text-black uppercase tracking-tight leading-tight">{currentLab?.name || 'DIAGNOSTIC CENTER'}</h1>
//               <p className="text-xs text-black leading-tight">{currentLab?.address || ''}</p>
//               {(currentLab?.city || currentLab?.state) && (
//                 <p className="text-xs text-black leading-tight">
//                   {[currentLab?.city, currentLab?.state].filter(Boolean).join(', ')}
//                 </p>
//               )}
//               {currentLab?.labPhone && (
//                 <p className="text-xs text-black leading-tight">Phone: {currentLab.labPhone}</p>
//               )}
//             </div>
//           </div>
//           <div className="text-right border border-gray-600 px-3 py-1.5 bg-white">
//             <p className="text-xs font-bold text-black mb-0.5">INVOICE</p>
//             <p className="text-xs text-black leading-tight"><span className="font-semibold">No:</span> {patient?.visit?.billing?.billingCode || patient?.visit?.billing?.billingId || 'N/A'}</p>
//             <p className="text-xs text-black leading-tight"><span className="font-semibold">Date:</span> {invoiceDateTime}</p>
//           </div>
//         </div>

//         {/* Patient & Visit Info Section - Ultra Compact */}
//         <div className="mb-4 border border-gray-600 p-2">
//           <div className="grid grid-cols-3 gap-3 text-xs">
//             <div>
//               <p className="font-semibold text-black mb-1 border-b border-gray-400 pb-0.5">Patient</p>
//               <p className="text-black leading-tight"><span className="font-medium">Name:</span> {patient?.firstName || ''} {patient?.lastName || ''}</p>
//               <p className="text-black leading-tight"><span className="font-medium">Age/Sex:</span> {formatAgeForDisplay(patient?.dateOfBirth, patient?.age)} / {patient?.gender || 'N/A'}</p>
//               <p className="text-black leading-tight"><span className="font-medium">Contact:</span> {patient?.phone || 'N/A'}</p>
//               <p className="text-black leading-tight"><span className="font-medium">Code:</span> {patient?.patientCode || 'N/A'}</p>
//             </div>
//             <div>
//               <p className="font-semibold text-black mb-1 border-b border-gray-400 pb-0.5">Visit</p>
//               <p className="text-black leading-tight"><span className="font-medium">Date:</span> {patient?.visit?.visitDate ? new Date(patient.visit.visitDate).toLocaleDateString('en-IN') : 'N/A'}</p>
//               <p className="text-black leading-tight"><span className="font-medium">Code:</span> {patient?.visit?.visitCode || 'N/A'}</p>
//               <p className="text-black leading-tight"><span className="font-medium">ID:</span> {patient?.visit?.visitId || 'N/A'}</p>
//               <p className="text-black leading-tight"><span className="font-medium">Billing:</span> {patient?.visit?.billing?.billingCode || 'N/A'}</p>
//             </div>
//             <div>
//               <p className="font-semibold text-black mb-1 border-b border-gray-400 pb-0.5">Reference</p>
//               <p className="text-black leading-tight"><span className="font-medium">Referred By:</span> {doctor?.name || 'N/A'}</p>
//             </div>
//           </div>
//         </div>

//         {/* Tests Table - Compact */}
//         <div className="mb-4">
//           <h2 className="text-xs font-bold mb-1.5 border-b border-gray-600 pb-0.5 text-black uppercase">Tests Conducted</h2>
//           <table className="w-full border-collapse border border-gray-600 text-xs">
//             <thead>
//               <tr className="bg-white">
//                 <th className="text-left p-1.5 font-semibold border border-gray-600 text-black">Test Name</th>
//                 <th className="text-left p-1.5 font-semibold border border-gray-600 text-black">Category</th>
//                 <th className="text-right p-1.5 font-semibold border border-gray-600 text-black">Price</th>
//                 <th className="text-right p-1.5 font-semibold border border-gray-600 text-black">Discount</th>
//                 <th className="text-right p-1.5 font-semibold border border-gray-600 text-black">Amount</th>
//               </tr>
//             </thead>
//             <tbody>
//               {pageTests.map((test, idx) => {
//                 const discountInfo = getTestDiscount(test.id);
//                 const hasDiscount = discountInfo.discountAmount > 0;
//                 return (
//                   <tr key={`test-${idx}`} className="bg-white">
//                     <td className="p-1.5 border border-gray-400 text-black leading-tight">{test.name}</td>
//                     <td className="p-1.5 border border-gray-400 text-black leading-tight">{test.category || 'General'}</td>
//                     <td className="p-1.5 text-right border border-gray-400 text-black leading-tight">₹{test.price.toFixed(2)}</td>
//                     <td className="p-1.5 text-right border border-gray-400 text-black leading-tight">
//                       {hasDiscount ? `-₹${discountInfo.discountAmount.toFixed(2)}` : '₹0.00'}
//                     </td>
//                     <td className="p-1.5 text-right border border-gray-400 font-semibold text-black leading-tight">
//                       ₹{hasDiscount ? discountInfo.finalPrice.toFixed(2) : test.price.toFixed(2)}
//                     </td>
//                   </tr>
//                 );
//               })}
//             </tbody>
//           </table>
//         </div>

//         {/* Packages Section (only on last page) - Compact */}
//         {pageNumber === totalPages && healthPackage && healthPackage.length > 0 && (
//           <div className="mb-4">
//             <h2 className="text-xs font-bold mb-1.5 border-b border-gray-600 pb-0.5 text-black uppercase">Health Packages</h2>
//             <table className="w-full border-collapse border border-gray-600 text-xs">
//               <thead>
//                 <tr className="bg-white">
//                   <th className="text-left p-1.5 font-semibold border border-gray-600 text-black">Package Name</th>
//                   <th className="text-right p-1.5 font-semibold border border-gray-600 text-black">Price</th>
//                   <th className="text-right p-1.5 font-semibold border border-gray-600 text-black">Discount</th>
//                   <th className="text-right p-1.5 font-semibold border border-gray-600 text-black">Amount</th>
//                 </tr>
//               </thead>
//               <tbody>
//                 {healthPackage.map((pkg, idx) => (
//                   <React.Fragment key={`pkg-${idx}`}>
//                     <tr className="bg-white">
//                       <td className="p-1.5 border border-gray-400 text-black leading-tight">{pkg.packageName}</td>
//                       <td className="p-1.5 text-right border border-gray-400 text-black leading-tight">₹{pkg.price.toFixed(2)}</td>
//                       <td className="p-1.5 text-right border border-gray-400 text-black leading-tight">-₹{pkg.discount.toFixed(2)}</td>
//                       <td className="p-1.5 text-right border border-gray-400 font-semibold text-black leading-tight">₹{(pkg.price - pkg.discount).toFixed(2)}</td>
//                     </tr>
//                     {pkg.tests && pkg.tests.length > 0 && (
//                       <tr className="bg-white">
//                         <td colSpan={4} className="p-1.5 border border-gray-400">
//                           <div className="pl-1">
//                             <p className="text-xs font-semibold mb-0.5 text-black">Includes:</p>
//                             <div className="grid grid-cols-3 gap-0.5">
//                               {pkg.tests.map((test, testIdx) => (
//                                 <div key={testIdx} className="text-xs bg-white p-0.5 border border-gray-300 text-black leading-tight">
//                                   {test.name}
//                                 </div>
//                               ))}
//                             </div>
//                           </div>
//                         </td>
//                       </tr>
//                     )}
//                   </React.Fragment>
//                 ))}
//               </tbody>
//             </table>
//           </div>
//         )}

//         {/* Payment Summary Section */}
//         {pageNumber === totalPages && (() => {
//           const summaryTxn = transaction ? transaction : undefined;
//           const totalDue = summaryTxn
//             ? Math.max(0, Number(summaryTxn.due_amount || 0))
//             : Number(patient?.visit?.billing?.due_amount || 0);
//           const dueAmount = Number(patient?.visit?.billing?.due_amount || 0);
//           const isPaid = dueAmount === 0;

//           return (
//             <div className="border-t border-gray-600 pt-2">
//               <h2 className="text-xs font-bold mb-1.5 border-b border-gray-600 pb-0.5 text-black uppercase">Payment Summary</h2>
//               <div className="grid grid-cols-2 gap-2 text-xs">
//                 <div className="flex justify-between py-1 border-b border-gray-400">
//                   <span className="font-semibold text-black">Tests Total:</span>
//                   <span className="text-black">₹{tests.reduce((sum, test) => sum + (getTestDiscount(test.id).finalPrice || test.price), 0).toFixed(2)}</span>
//                 </div>
//                 {healthPackage && healthPackage.length > 0 && (
//                   <div className="flex justify-between py-1 border-b border-gray-400">
//                     <span className="font-semibold text-black">Packages Total:</span>
//                     <span className="text-black">₹{healthPackage.reduce((sum, pkg) => sum + (pkg.price - pkg.discount), 0).toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between py-1 border-b border-gray-400 font-bold">
//                   <span className="text-black">Subtotal:</span>
//                   <span className="text-black">₹{calculateTotal().toFixed(2)}</span>
//                 </div>
//                 <div className="flex justify-between py-1 border-b border-gray-400">
//                   <span className="text-black">Discount:</span>
//                   <span className="text-black">-₹{Number(patient?.visit?.billing?.discount || 0).toFixed(2)}</span>
//                 </div>
//                 <div className="col-span-2 flex justify-between py-2 font-bold bg-white border border-gray-600 text-black px-2 mt-1">
//                   <span>TOTAL AMOUNT:</span>
//                   <span>
//                     ₹{Number(patient?.visit?.billing?.netAmount || calculateTotal()).toFixed(2)}
//                     {totalDue > 0 && (
//                       <span className="ml-2 text-xs">(Due: ₹{totalDue.toFixed(2)})</span>
//                     )}
//                   </span>
//                 </div>
//                 <div className="col-span-2 grid grid-cols-3 gap-2 mt-1.5 pt-1.5 border-t border-gray-400 text-xs">
//                   <div>
//                     <span className="font-semibold text-black">Status:</span>
//                     <span className="ml-1 text-black font-bold">{isPaid ? 'PAID' : (patient?.visit?.billing?.paymentStatus || 'DUE')}</span>
//                   </div>
//                   <div>
//                     <span className="font-semibold text-black">Method:</span>
//                     <span className="ml-1 text-black">{formatPaymentMethod(summaryTxn ? summaryTxn.payment_method : (patient?.visit?.billing?.paymentMethod || 'N/A'))}</span>
//                   </div>
//                   <div>
//                     <span className="font-semibold text-black">Date:</span>
//                     <span className="ml-1 text-black">{invoiceDateTime}</span>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           );
//         })()}

//         {/* Transactions Table */}
//         {printMode === 'all' && pageNumber === totalPages && renderTransactionTable()}
//         {printMode === 'per-transaction' && transaction && pageNumber === totalPages && renderTransactionTable(transaction)}

//         {/* Individual Transaction Action Buttons - Only for Per Transaction mode */}
//         {!hideButtons && printMode === 'per-transaction' && transaction && (
//           <div className="mt-6 pt-4 border-t border-gray-200 print:hidden">
//             <div className="flex justify-end gap-2">
//               <button
//                 onClick={() => generatePDF('print', transaction)}
//                 disabled={isGeneratingPDF || isLoading}
//                 className="px-3 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center gap-1 disabled:opacity-50 text-xs"
//               >
//                 {isGeneratingPDF ? (
//                   <MdDownloading className="animate-spin" size={12} />
//                 ) : (
//                   <FaPrint size={12} />
//                 )}
//                 {isGeneratingPDF ? 'Generating...' : 'Print'}
//               </button>
//               <button
//                 onClick={() => generatePDF('download', transaction)}
//                 disabled={isGeneratingPDF || isLoading}
//                 className="px-3 py-1.5 bg-green-600 text-white rounded hover:bg-green-700 flex items-center gap-1 disabled:opacity-50 text-xs"
//               >
//                 <FaFilePdf size={12} />
//                 PDF
//               </button>
//             </div>
//           </div>
//         )}

//         {/* Footer - Compact */}
//         <div className="mt-4 pt-2 border-t border-gray-600 text-center text-xs">
//           <p className="text-black mb-1 leading-tight">This is an electronically generated invoice. No signature required.</p>
//           <p className="text-black mb-2 leading-tight">For queries, contact: {currentLab?.name || 'N/A'}</p>
//           <div className="mt-2 flex justify-between items-center border-t border-gray-400 pt-1.5">
//             <div className="flex items-center gap-1">
//               <FaSignature className="text-black text-xs" />
//               <span className="text-black font-semibold text-xs">Authorized Signatory</span>
//             </div>
//             <p className="text-black text-xs"><span className="font-semibold">Generated:</span> {invoiceDateTime}</p>
//           </div>
//           <div className="mt-2 flex justify-center items-center pt-1.5 border-t border-gray-400">
//             <Image src="/tiamed1.svg" alt="TiaMeds Logo" width={14} height={14} className="h-3.5 mr-1.5" style={{ filter: 'grayscale(100%)' }} />
//             <span className="text-xs font-medium text-black">Powered by TiaMeds Technologies Pvt.Ltd</span>
//           </div>
//         </div>
//       </div>
//     );
//   };

//   const generatePDF = async (action: 'print' | 'download', specificTransaction?: BillingTransaction) => {
//     if (!invoiceRef.current) return;

//     setIsGeneratingPDF(true);
//     setError(null);

//     try {
//       const pages = generateInvoicePages();
//       const transactions = patient?.visit?.billing?.transactions || [];
//       const pdf = new jsPDF('p', 'mm', 'a4');

//       const renderPages = () => {
//         // If specific transaction is provided, generate only for that transaction
//         if (specificTransaction) {
//           return pages.map((pageTests, index) =>
//             renderInvoicePage(pageTests, index + 1, pages.length, specificTransaction, true)
//           );
//         }

//         if (printMode === 'per-transaction' && transactions.length > 0) {
//           // Generate one invoice per transaction
//           return transactions.flatMap((txn: BillingTransaction) => {
//             return pages.map((pageTests, index) =>
//               renderInvoicePage(pageTests, index + 1, pages.length, txn, true)
//             );
//           });
//         } else if (printMode === 'no-transaction') {
//           // Generate invoice without transactions
//           return pages.map((pageTests, index) =>
//             renderInvoicePage(pageTests, index + 1, pages.length, undefined, true)
//           );
//         } else {
//           // Default: generate invoice with all transactions
//           return pages.map((pageTests, index) =>
//             renderInvoicePage(pageTests, index + 1, pages.length, undefined, true)
//           );
//         }
//       };

//       const pagesToRender = renderPages();

//       for (let i = 0; i < pagesToRender.length; i++) {
//         if (i > 0) pdf.addPage();

//         const tempDiv = document.createElement('div');
//         tempDiv.style.position = 'absolute';
//         tempDiv.style.left = '-9999px';
//         tempDiv.style.width = '210mm';
//         document.body.appendChild(tempDiv);

//         await new Promise<void>((resolve) => {
//           const root = createRoot(tempDiv);
//           root.render(pagesToRender[i]);

//           setTimeout(async () => {
//             try {
//               const canvas = await html2canvas(tempDiv.firstChild as HTMLElement, {
//                 logging: false,
//                 useCORS: true,
//                 allowTaint: true
//               });

//               const imgData = canvas.toDataURL('image/png');
//               const imgWidth = A4_WIDTH - 20;
//               const imgHeight = (canvas.height * imgWidth) / canvas.width;

//               pdf.addImage(imgData, 'PNG', 10, 10, imgWidth, imgHeight);

//               document.body.removeChild(tempDiv);
//               resolve();
//             } catch (err) {
//               // Handle page generation error
//               console.error('PDF page generation failed:', err);
//               document.body.removeChild(tempDiv);
//               resolve();
//             }
//           }, 500);
//         });
//       }

//       if (action === 'print') {
//         const pdfBlob = pdf.output('blob');
//         const pdfUrl = URL.createObjectURL(pdfBlob);
//         const printWindow = window.open(pdfUrl);
//         if (printWindow) {
//           printWindow.onload = () => {
//             printWindow.print();
//           };
//         }
//       } else {
//         const transactionSuffix = specificTransaction ? `_txn_${specificTransaction.id}` : '';
//         pdf.save(`invoice_${patient?.firstName}_${patient?.lastName || 'patient'}${transactionSuffix}.pdf`);
//       }
//     } catch (err) {
//       // Handle PDF generation error
//       setError('Failed to generate PDF. Please try again.');
//     } finally {
//       setIsGeneratingPDF(false);
//     }
//   };

//   const handlePrint = async () => {
//     await generatePDF('print');
//   };

//   const handleDownloadPDF = async () => {
//     await generatePDF('download');
//   };

//   const renderInvoicePreview = () => {
//     if (isLoading) {
//       return (
//         <div className="flex flex-col items-center justify-center h-64">
//           <Loader type="progress" fullScreen={false} text="Loading invoice data..." />
//         </div>
//       );
//     }

//     const pages = generateInvoicePages();
//     const transactions = patient?.visit?.billing?.transactions || [];

//     if (printMode === 'per-transaction' && transactions.length > 0) {
//       return transactions.flatMap((txn: BillingTransaction) => {
//         return pages.map((pageTests, index) =>
//           renderInvoicePage(pageTests, index + 1, pages.length, txn)
//         );
//       });
//     } else if (printMode === 'no-transaction') {
//       return pages.map((pageTests, index) =>
//         renderInvoicePage(pageTests, index + 1, pages.length)
//       );
//     } else {
//       return pages.map((pageTests, index) =>
//         renderInvoicePage(pageTests, index + 1, pages.length)
//       );
//     }
//   };

//   if (!currentLab || !patient) {
//     return (
//       <div className="flex flex-col items-center justify-center h-64">
//         <Loader type="progress" fullScreen={false} text="Loading lab and patient data..." />
//       </div>
//     );
//   }

//   return (
//     <>
//       <div className="max-w-4xl mx-auto">
//         {/* Action Buttons */}
//         <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 print:hidden gap-4">
//           <div className="text-sm text-black flex items-center gap-2">
//             <FaFileInvoiceDollar />
//             <span>Invoice for Visit Code: {patient?.visit?.visitCode || patient?.visit?.visitId || 'N/A'}</span>
//           </div>

//           <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
//             <div className="flex gap-3 items-center">
//               <label className="text-sm font-medium whitespace-nowrap">Print Mode:</label>
//               <select
//                 value={printMode}
//                 onChange={(e) => setPrintMode(e.target.value as "all" | "per-transaction" | "no-transaction")}
//                 className="border rounded px-2 py-1 text-sm min-w-[150px]"
//                 disabled={isGeneratingPDF}
//               >
//                 <option value="all">All Transactions</option>
//                 <option value="per-transaction">Per Transaction</option>
//                 <option value="no-transaction">No Transactions</option>
//               </select>
//             </div>

//             <div className="flex gap-2">
//               <button
//                 onClick={handlePrint}
//                 disabled={isGeneratingPDF || isLoading}
//                 className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
//               >
//                 {isGeneratingPDF ? (
//                   <MdDownloading className="animate-spin" />
//                 ) : (
//                   <FaPrint />
//                 )}
//                 {isGeneratingPDF ? 'Generating...' : 'Print'}
//               </button>
//               <button
//                 onClick={handleDownloadPDF}
//                 disabled={isGeneratingPDF || isLoading}
//                 className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 flex items-center gap-2 disabled:opacity-50"
//               >
//                 <FaFilePdf />
//                 PDF
//               </button>
//             </div>
//           </div>
//         </div>

//         {error && (
//           <div className="mb-4 p-2 bg-black text-white rounded text-sm print:hidden">
//             {error}
//           </div>
//         )}

//         {/* Invoice Container */}
//         <div ref={invoiceRef}>
//           {renderInvoicePreview()}
//         </div>
//       </div>
//     </>
//   );
// };

// export default PatientDetailsViewComponent;



