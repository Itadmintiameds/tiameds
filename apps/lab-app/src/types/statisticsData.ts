export interface PatientTestSummary {
    total: number;
    pending: number;
    cancelled: number;
    partiallyCompleted: number;
    completed: number;
}

export interface TotalLabsCount {
    totalLabs: number;
}

export interface TotalAdmins {
    totalAdmins: number;
}

export interface TotalTechnicians {
    totalTechnicians: number;
}

export interface TotalDeskRoles {
    totalDeskRoles: number;
}

// ---- GET /lab-super-admin/stats/all ----

// Role-count KPIs (totalAdmins/totalTechnicians/totalDeskRoles) are shaped differently
// depending on whether `labId` was passed to the request: a plain number when scoped to
// one lab, or this richer per-lab breakdown when aggregating across every lab (see
// SuperAdminDashboardController#buildRoleLabWise on the backend).
export interface RoleLabWiseRow {
    labId: number;
    labName: string;
    count: number;
}

export interface RoleLabWiseTotal {
    total: number;
    labWise: RoleLabWiseRow[];
}

export interface AllStatsKpis {
    totalLabs: number;
    totalAdmins: number | RoleLabWiseTotal;
    totalTechnicians: number | RoleLabWiseTotal;
    totalDeskRoles: number | RoleLabWiseTotal;
    totalTests: number;
    totalRevenue: number;
    reportsGenerated: number;
    pendingSamples: number;
}

export interface LabWiseSummary {
    labId: number;
    labName: string;
    revenue: number;
    tests: number;
    patients: number;
    pendingSamples: number;
    reportsGenerated: number;
    avgTatHours: number;
}

export interface DashboardSummary {
    cumulative: {
        totalLabs: number;
        totalRevenue: number;
        totalTests: number;
        totalPatients: number;
        reportsGenerated: number;
        pendingSamples: number;
    };
    labWise: LabWiseSummary[];
}

export interface RevenueTrendPoint {
    date: string;
    revenue: number;
}

export interface RevenueTrendData {
    totalRevenue: number;
    trend: RevenueTrendPoint[];
}

export interface RevenueByLabRow {
    labId?: number;
    labName: string;
    revenue: number;
    discount: number;
    packageRevenue: number;
}

export interface TestCategoryRow {
    category: string;
    testCount: number;
    revenue: number;
    discount: number;
    paidRevenue: number;
    dueRevenue: number;
    cashRevenue: number;
    upiRevenue: number;
    cardRevenue: number;
}

export interface PaymentModeBreakdown {
    cash: number;
    upi: number;
    card: number;
}

export interface BillingSummary {
    totalBillings: number;
    grossBilled: number;
    totalDiscount: number;
    totalGst: number;
    netBilled: number;
    totalPaid: number;
    totalDue: number;
    paymentMode: PaymentModeBreakdown;
}

export interface TestsSummary {
    totalCategories: number;
    totalTests: number;
    grossBilled: number;
    discount: number;
    paid: number;
    due: number;
    paymentMode: PaymentModeBreakdown;
}

export interface PackageSummaryTotals {
    totalPackages: number;
    totalVisits: number;
    grossBilled: number;
    discount: number;
    paid: number;
    due: number;
    paymentMode: PaymentModeBreakdown;
}

export interface PackageRow {
    packageId: number;
    packageName: string;
    packageCode: string;
    revenue: number;
    discount: number;
    visitCount: number;
    paidRevenue: number;
    dueRevenue: number;
    cashRevenue: number;
    upiRevenue: number;
    cardRevenue: number;
}

// One row of DetailedBilling.byLab (backend only fills it when no lab filter is applied).
export interface BillingByLabRow {
    labId: number;
    labName: string;
    totalBillings: number;
    netBilled: number;
    paid: number;
    due: number;
}

export interface DetailedBilling {
    summary: BillingSummary;
    byLab?: BillingByLabRow[];
    testsSummary: TestsSummary;
    testCategories: TestCategoryRow[];
    packageSummary: PackageSummaryTotals;
    packages: PackageRow[];
}

export interface EarningsTestRow {
    testId: number;
    testName: string;
    testCode: string;
    price: number;
    orderedCount: number;
    grossEarnings: number;
    // Named "revenue" by the backend, but it's actually the paid amount
    // (controller derives it from getPaidAmount()).
    revenue: number;
    dueAmount: number;
}

export interface EarningsCategoryRow {
    category: string;
    totalTests: number;
    revenue: number;
    dueAmount: number;
    tests: EarningsTestRow[];
}

export interface EarningsByCategoryData {
    summary: {
        totalCategories: number;
        totalTests: number;
        totalRevenue: number;
        totalDue: number;
    };
    categories: EarningsCategoryRow[];
}

export interface TopReferringDoctor {
    doctorId: number;
    doctorName: string;
    speciality: string;
    patientCount: number;
    labCount: number;
    totalTests: number;
    revenue: number;
}

// Test Performance Summary (TAT): one row per (lab, test). All times are seconds.
export interface TestTatRow {
    labId: number;
    labName: string;
    testId: number;
    testName: string;
    testCode: string | null;
    /** The test's configured TAT; null when the test has none. */
    turnAroundSeconds: number | null;
    completedCount: number;
    /** Average time taken from sample collection to report completion. */
    avgTimeTakenSeconds: number | null;
    minTimeTakenSeconds: number | null;
    maxTimeTakenSeconds: number | null;
    withinTatCount: number;
    delayedCount: number;
}

export interface TestTatPage {
    content: TestTatRow[];
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
}

export interface TestTatReport {
    startDate: string;
    endDate: string;
    rows: TestTatPage;
}

export interface LabPerformanceRow {
    rank: number;
    labId: number;
    labName: string;
    revenue: number;
    tests: number;
    patients: number;
    pendingSamples: number;
    avgTatHours: number;
    reportsGenerated: number;
    growthPct: number | null;
}

// ---- GET /lab-super-admin/stats/grid ----

export interface GridReportRow {
    paymentStatus: string;
    discount: number;
    dueAmount: number;
    refundAmount?: number | null;
    netAmount: number;
    paymentMethod: string;
    totalAmount: number;
    paidAmount: number;
    labId: number;
    labName: string;
    createdAt: string;
    visitCode: string;
    visitDate: string;
    visitId: number;
    patientCode: string;
    patientId: number;
    visitType: string;
    visitStatus: string;
    patientName: string;
    billingCode: string;
    billingId: number;
    billingDate: string;
    patientPhone: string;
    doctorName: string;
    // Comma-separated test names for the visit, e.g. "CBC, Lipid Profile"
    testNames?: string | null;
}

export interface GridReportResponse {
    page: number;
    size: number;
    totalRecords: number;
    totalPages: number;
    rows: GridReportRow[];
}

// ---- GET /lab-super-admin/stats/tests-by-category (standalone) ----
export interface TestsByCategoryData {
    summary: TestsSummary;
    categories: TestCategoryRow[];
}

// ---- GET /lab-super-admin/stats/packages-summary (standalone) ----
// Flat totals shape (backend's buildPackagesSummary), distinct from
// DetailedBilling["packageSummary"]'s nested paymentMode shape.
export interface PackagesSummaryTotals {
    totalPackages: number;
    totalVisits: number;
    totalRevenue: number;
    totalDiscount: number;
    totalPaid: number;
    totalDue: number;
    totalCash: number;
    totalUpi: number;
    totalCard: number;
}

export interface PackagesSummaryData {
    summary: PackagesSummaryTotals;
    packages: PackageRow[];
}

export interface AllStatsResponse {
    kpis: AllStatsKpis;
    dashboardSummary: DashboardSummary;
    revenueTrend: RevenueTrendData;
    revenueByLab: RevenueByLabRow[];
    detailedBilling: DetailedBilling;
    earningsByCategory: EarningsByCategoryData;
    topReferringDoctors: TopReferringDoctor[];
    labPerformance: LabPerformanceRow[];
}





// code dated 23.07.2026...
// export interface PatientTestSummary {
//     total: number;
//     pending: number;
//     cancelled: number;
//     partiallyCompleted: number;
//     completed: number;
// }

// export interface TotalLabsCount {
//     totalLabs: number;
// }

// export interface TotalAdmins {
//     totalAdmins: number;
// }

// export interface TotalTechnicians {
//     totalTechnicians: number;
// }

// export interface TotalDeskRoles {
//     totalDeskRoles: number;
// }