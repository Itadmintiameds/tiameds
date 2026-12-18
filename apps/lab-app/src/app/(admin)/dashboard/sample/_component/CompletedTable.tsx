"use client";

import React, { useCallback, useEffect, useState} from "react";
import {
  Search,
  Edit,
  Eye,
  Package,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import NewCommonTable from "../../newcommoncomponent/NewCommonTable";
import { getHealthPackageById } from '@/../services/packageServices';
import { useLabs } from '@/context/LabContext';
import { useAuth } from '@/hooks/useAuth';
import { TestList } from '@/types/test/testlist';
import { DATE_FILTER_OPTIONS, DateFilterOption, formatDateForAPI, getDateRange } from '@/utils/dateUtils';
import { calculateAgeInYears } from '@/utils/ageUtils';
import { toast } from 'react-toastify';
import Loader from '@/app/(admin)/component/common/Loader';
import NewModal from "../../newcommoncomponent/NewModal";
import { getCollectedCompleted } from '../../../../../../services/sampleServices';
import ViewReport from './Report/ViewReport';
import Editreport from '@/app/(admin)/dashboard/sample/_component/Report/Editreport';
import { formatTatSeconds } from '@/app/(admin)/component/test/tatFormat';
import { getTests } from '@/../services/testService';

interface HealthPackage {
  id: number;
  packageName: string;
  tests: Array<{
    id: number;
    name: string;
    price: number;
    category?: string;
  }>;
}

interface Patient {
  visitId: number;
  visitCode?: string;
  patientId?: number;
  patientname: string;
  visitDate: string;
  visitStatus: string;
  sampleNames: string[];
  tests?: Array<{
    id: number;
    name: string;
  }>;
  packageIds: number[];
  contactNumber?: string;
  gender?: string;
  email?: string;
  dateOfBirth?: string;
  testResult?: TestResult[];
  /** When the visit's (latest) sample was collected: the start of the TAT clock. */
  sampleCollectedAt?: string;
  doctorName?: string;
  visitType?: string;
}

interface TestResult {
  id: number;
  testId: number;
  isFilled: boolean;
  reportStatus: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  reportId?: number;
  /** Seconds from sample collection to first completion (backend must send it; null if unknown). */
  actualTatSeconds?: number | null;
  /** The test's TAT target, copied at completion time. */
  targetTatSeconds?: number | null;
}

// The backend sends zoneless UTC timestamps (e.g. "2026-12-18T10:00:00.123") for createdAt/updatedAt.
const parseUtcMs = (value?: string | null): number => {
  if (!value) return NaN;
  return new Date(/([zZ]|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`).getTime();
};

type SortOption = 'patientName' | 'patientId';
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 350;

interface CompletedTableProps {
  closeModal?: () => void;
  onDataUpdate?: (count: number) => void;
  onDateFilterChange?: (filter: DateFilterOption, startDate?: Date | null, endDate?: Date | null) => void;
  refreshTrigger?: number;
  onReportEdited?: () => void;
}

const CompletedTable: React.FC<CompletedTableProps> = ({ 
  onDataUpdate, 
  onDateFilterChange,
  refreshTrigger,
  onReportEdited 
}) => {
  const { currentLab } = useLabs();
  const { isAdmin, isSuperAdmin } = useAuth();
  
  // State management
  const [patientList, setPatientList] = useState<Patient[]>([]);
  const [filteredPatients, setFilteredPatients] = useState<Patient[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(0); // 0-based, matches backend
  const [totalPages, setTotalPages] = useState<number>(0);
  const [healthPackages, setHealthPackages] = useState<HealthPackage[]>([]);
  const [testTargetTat, setTestTargetTat] = useState<Record<number, number | undefined>>({});
  // Search box value vs. the debounced term actually sent to the server
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [dateFilter, setDateFilter] = useState<DateFilterOption>('today');
  const [customStartDate, setCustomStartDate] = useState<Date | null>(null);
  const [customEndDate, setCustomEndDate] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('patientId');
  
  // Modal states
  const [viewModel, setViewModel] = useState(false);
  const [editModel, setEditModel] = useState(false);
  const [viewPatient, setViewPatient] = useState<Patient | null>(null);
  const [editPatient, setEditPatient] = useState<Patient | null>(null);
  const [editTest, setEditTest] = useState<TestList | null>(null);
  const [editReportId, setEditReportId] = useState<number | null>(null);
  
  // Expanded row state for individual tests
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  
  // Expanded sections state for package dropdowns
  const [expandedSections, setExpandedSections] = useState<{
    [key: string]: boolean;
  }>({});
  
  useEffect(() => {
    if (onDataUpdate) {
      // Count individual completed tests across all patients
      const totalCompletedTests = filteredPatients.reduce((total, patient) => {
        if (!patient.testResult) return total;
        
        // Count all tests with reportStatus === 'Completed'
        const completedTests = patient.testResult.filter(
          tr => tr.reportStatus === 'Completed'
        ).length;
        
        return total + completedTests;
      }, 0);
      
      onDataUpdate(totalCompletedTests);
    }
  }, [filteredPatients, onDataUpdate]);

  useEffect(() => {
    if (onDateFilterChange) {
      onDateFilterChange(dateFilter, customStartDate, customEndDate);
    }
  }, [dateFilter, customStartDate, customEndDate, onDateFilterChange]);

  // Target TAT per test, so the "Total TAT" column can compare against it.
  useEffect(() => {
    if (!currentLab?.id) return;
    let cancelled = false;
    getTests(currentLab.id.toString())
      .then((labTests) => {
        if (cancelled) return;
        const map: Record<number, number | undefined> = {};
        (labTests ?? []).forEach((t) => {
          map[t.id] = t.turnAroundSeconds;
        });
        setTestTargetTat(map);
      })
      .catch(() => {
        if (!cancelled) setTestTargetTat({});
      });
    return () => {
      cancelled = true;
    };
  }, [currentLab?.id]);

  // Debounce the search box so we don't hit the server on every keystroke
  useEffect(() => {
    const handle = setTimeout(() => {
      setSearchTerm(searchInput);
      setCurrentPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchInput]);

  // Fetch a single page from the server - real server-side pagination + search.
  // The backend returns "Collected" + "Completed" visits combined and matches search
  // against name/phone/patient code/visit code; the "at least one completed test" filter
  // and sort-by below still only apply to the current page, not the whole date range.
  const fetchVisits = useCallback(async (page: number) => {
    if (!currentLab?.id) return;

    try {
      setIsLoading(true);
      const { startDate, endDate } = getDateRange(dateFilter, customStartDate, customEndDate);

      if (!startDate || !endDate) return;

      const response = await getCollectedCompleted(
        currentLab.id,
        formatDateForAPI(startDate),
        formatDateForAPI(endDate),
        page,
        PAGE_SIZE,
        searchTerm
      );

      // Filter to show visits where AT LEAST ONE test is completed
      const completedVisits = response.data.filter(visit => {
        if (!visit.testResult || visit.testResult.length === 0) {
          return false;
        }
        const hasCompletedTest = visit.testResult.some(tr => tr.reportStatus === 'Completed');
        return hasCompletedTest;
      });

      const sortedVisits = completedVisits.sort((a, b) => {
        const aLatestCompletion = a.testResult?.reduce((latest, tr) => {
          if (tr.reportStatus === 'Completed' && tr.updatedAt) {
            const updatedAt = new Date(tr.updatedAt).getTime();
            return updatedAt > latest ? updatedAt : latest;
          }
          return latest;
        }, 0) || 0;

        const bLatestCompletion = b.testResult?.reduce((latest, tr) => {
          if (tr.reportStatus === 'Completed' && tr.updatedAt) {
            const updatedAt = new Date(tr.updatedAt).getTime();
            return updatedAt > latest ? updatedAt : latest;
          }
          return latest;
        }, 0) || 0;

        if (aLatestCompletion > 0 && bLatestCompletion > 0) {
          return bLatestCompletion - aLatestCompletion;
        }
        if (aLatestCompletion > 0 && bLatestCompletion === 0) {
          return -1;
        }
        if (bLatestCompletion > 0 && aLatestCompletion === 0) {
          return 1;
        }
        return new Date(b.visitDate).getTime() - new Date(a.visitDate).getTime();
      });

      const normalizedVisits = sortedVisits.map(visit => ({
        ...visit,
        doctorName: visit.doctorName ?? '',
        visitType: visit.visitType ?? '',
      }));

      setPatientList(normalizedVisits);
      setFilteredPatients(normalizedVisits);
      setTotalPages(response.totalPages);

      // Fetch health packages
      const uniquePackageIds = Array.from(new Set(sortedVisits.flatMap((visit) => visit.packageIds)));
      if (uniquePackageIds.length > 0) {
        const fetchedPackages = await Promise.all(
          uniquePackageIds.map((packageId) =>
            getHealthPackageById(currentLab.id, packageId)
              .catch(() => ({ data: null }))
          )
        );
        setHealthPackages(fetchedPackages.map(pkg => pkg?.data).filter(Boolean) as HealthPackage[]);
      } else {
        setHealthPackages([]);
      }
    } catch (error) {
      toast.error((error as Error).message || 'Error fetching visits', { autoClose: 2000 });
      setPatientList([]);
      setFilteredPatients([]);
      setTotalPages(0);
    } finally {
      setIsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLab?.id, dateFilter, customStartDate, customEndDate, searchTerm]);

  // Fetch on page change, or when the list is externally invalidated
  useEffect(() => {
    fetchVisits(currentPage);
  }, [fetchVisits, currentPage, refreshTrigger]);

  // Reset to first page whenever the date range changes
  useEffect(() => {
    setCurrentPage(0);
  }, [dateFilter, customStartDate, customEndDate]);

  // Search is applied server-side; sort by name/ID only needs to run on the current page
  useEffect(() => {
    const filtered = [...patientList].sort((a, b) => {
      if (sortBy === 'patientName') {
        const nameA = a.patientname?.toLowerCase() || '';
        const nameB = b.patientname?.toLowerCase() || '';
        return nameA.localeCompare(nameB);
      } else {
        return a.visitId - b.visitId;
      }
    });

    setFilteredPatients(filtered);
  }, [patientList, sortBy]);

  // Get test items for a patient - FILTER ONLY COMPLETED TESTS
  const getPatientTestItems = (patient: Patient) => {
    const packageTestIds = new Set<number>();
    patient.packageIds.forEach(packageId => {
      const packageDetails = healthPackages.find((pkg) => pkg.id === packageId);
      if (packageDetails) {
        packageDetails.tests.forEach(test => {
          packageTestIds.add(test.id);
        });
      }
    });

    const visitTests = patient.tests || [];
    const individualTests = visitTests.filter(test => !packageTestIds.has(test.id));
    
    // Filter to only include completed tests
    const completedIndividualTests = individualTests.filter(test => {
      const testResult = patient.testResult?.find(tr => tr.testId === test.id);
      return testResult?.reportStatus === 'Completed';
    });
    
    // Get completed test IDs from packages
    const completedPackageTestIds = new Set<number>();
    patient.packageIds.forEach(packageId => {
      const packageDetails = healthPackages.find((pkg) => pkg.id === packageId);
      if (packageDetails) {
        packageDetails.tests.forEach(test => {
          const testResult = patient.testResult?.find(tr => tr.testId === test.id);
          if (testResult?.reportStatus === 'Completed') {
            completedPackageTestIds.add(test.id);
          }
        });
      }
    });
    
    return {
      tests: completedIndividualTests,
      hasPackages: patient.packageIds.length > 0,
      completedPackageTestIds: completedPackageTestIds,
    };
  };

  // Handle view report
  const handleViewReport = (patient: Patient) => {
    setViewPatient(patient);
    setViewModel(true);
  };

  // Handle edit report
  const handleEditReport = (patient: Patient, testId: number) => {
    const visitTest = patient.tests?.find((t) => t.id === testId);
    let test: TestList | null = visitTest
      ? {
          id: visitTest.id,
          name: visitTest.name,
          price: 0,
          category: '',
        }
      : null;
    
    if (!test) {
      for (const packageId of patient.packageIds) {
        const packageDetails = healthPackages.find((pkg) => pkg.id === packageId);
        if (packageDetails) {
          const packageTest = packageDetails.tests.find((t) => t.id === testId);
          if (packageTest) {
            test = {
              id: packageTest.id,
              name: packageTest.name,
              price: packageTest.price,
              category: packageTest.category || '',
            };
            break;
          }
        }
      }
    }

    if (!test) return;

    const testResult = patient.testResult?.find(tr => tr.testId === testId);
    if (!testResult || !testResult.reportId) {
      toast.error('Report ID missing for this test.');
      return;
    }

    setEditPatient(patient);
    setEditTest(test);
    setEditReportId(testResult.reportId);
    setEditModel(true);
  };

  // Check if user has permission for actions
  const canEdit = isAdmin || isSuperAdmin;
  const canView = true;

  // Table columns definition
  const columns = [
    {
      header: "Patient ID",
      accessor: "id",
      render: (row: Patient) => (
        <div>
          <p className="font-semibold text-p3 text-pneutral-900">
            {row.visitCode || `#${row.visitId}`}
          </p>
          <p className="text-[12px] leading-[16px] font-normal text-pneutral-500">
            {row.visitDate ? new Date(row.visitDate).toLocaleDateString('en-IN') : ''}
          </p>
        </div>
      ),
    },
    {
      header: "Patient Details",
      accessor: "name",
      render: (row: Patient) => (
        <div>
          <p className="font-semibold text-p3 text-pneutral-900">
            {row.patientname}
          </p>
          <p className="text-p2 leading-[16px] font-normal text-pneutral-500">
            {row.dateOfBirth ? calculateAgeInYears(row.dateOfBirth) : 'N/A'} | {row.gender}
          </p>
        </div>
      ),
    },
    {
      header: "Status",
      accessor: "status",
      render: () => (
        <span className="inline-flex rounded-full bg-success-50 px-3 py-1 text-p2 font-medium text-success-900 border border-success-900">
          Completed
        </span>
      ),
    },
    {
      header: "Tests/Package",
      accessor: "title",
      render: (row: Patient) => {
        const { tests, hasPackages, completedPackageTestIds } = getPatientTestItems(row);
        
        const isExpanded = expandedRow === row.visitId.toString();
        const displayTests = isExpanded ? tests : tests.slice(0, 3);
        const hasMoreTests = tests.length > 3;

        const toggleSection = (key: string) => {
          setExpandedSections(prev => ({
            ...prev,
            [key]: !prev[key]
          }));
        };

        // If only individual tests (no packages)
        if (!hasPackages) {
          return (
            <div className="flex flex-col gap-1 min-w-[250px] max-w-[350px]">
              {displayTests.map((test) => (
                <div key={test.id} className="flex items-center gap-1 py-1">
                  <span className="bg-success-50 text-success-900 px-2 py-1 rounded-full text-p2 inline-block w-fit">
                    {test.name}
                  </span>
                  {/* Only show Edit button if user has permission */}
                  {canEdit && (
                    <button
                      onClick={() => handleEditReport(row, test.id)}
                      className="text-blue-600"
                    >
                      <Edit size={20} />
                    </button>
                  )}
                </div>
              ))}
              
              {hasMoreTests && (
                <button
                  onClick={() => setExpandedRow(isExpanded ? null : row.visitId.toString())}
                  className="text-xs text-blue-600 hover:text-blue-800 font-medium mt-1 w-fit"
                >
                  {isExpanded ? 'Show Less' : `View All (${tests.length})`}
                </button>
              )}
            </div>
          );
        }

        // If there are packages
        return (
          <div className="flex flex-col gap-2 min-w-[250px] max-w-[350px]">
            {/* Individual tests section */}
            {tests.length > 0 && (
              <div className="flex flex-col gap-1">
                {displayTests.map((test) => (
                  <div key={test.id} className="flex items-center gap-1 py-1">
                    <span className="bg-success-50 text-success-900 px-2 py-1 rounded-full text-p2 inline-block w-fit">
                      {test.name}
                    </span>
                    {/* Only show Edit button if user has permission */}
                    {canEdit && (
                      <button
                        onClick={() => handleEditReport(row, test.id)}
                        className="text-blue-600"
                      >
                        <Edit size={20} />
                      </button>
                    )}
                  </div>
                ))}
                
                {hasMoreTests && (
                  <button
                    onClick={() => setExpandedRow(isExpanded ? null : row.visitId.toString())}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium mt-1 w-fit"
                  >
                    {isExpanded ? 'Show Less' : `View All (${tests.length})`}
                  </button>
                )}
              </div>
            )}

            {/* Divider when both sections exist */}
            {tests.length > 0 && hasPackages && (
              <div className="border-t border-white"></div>
            )}

            {/* Packages section - only show packages that have completed tests */}
            {hasPackages && (
              <div className="flex flex-col gap-2">
                {row.packageIds.map((packageId) => {
                  const packageDetails = healthPackages.find((pkg) => pkg.id === packageId);
                  if (!packageDetails) return null;

                  // Filter to only show completed tests in this package
                  const completedTestsInPackage = packageDetails.tests.filter(test => 
                    completedPackageTestIds.has(test.id)
                  );

                  // Skip this package if it has no completed tests
                  if (completedTestsInPackage.length === 0) return null;

                  const isPackageExpanded = expandedSections[`package-${row.visitId}-${packageId}`] || false;

                  return (
                    <div key={packageDetails.id} className="flex flex-col">
                      {/* Package dropdown button */}
                      <button
                        onClick={() => toggleSection(`package-${row.visitId}-${packageId}`)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2
                        ${isPackageExpanded
                            ? "border-secondary-300 bg-secondary-50 rounded-b-none border-b-0"
                            : "border-secondary-200 bg-secondary-50"
                          }`}
                      >
                        <div className="flex items-center gap-2">
                          <Package size={16} />
                          <span className="font-medium text-label-l4 text-pneutral-900">
                            {packageDetails.packageName}
                          </span>
                          <span className="text-xs text-success-700">
                            ({completedTestsInPackage.length}/{packageDetails.tests.length})
                          </span>
                        </div>
                        {isPackageExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>

                      {/* Package tests - shown when expanded */}
                      {isPackageExpanded && (
                        <div className="w-full rounded-xl rounded-t-none border border-t-0 border-secondary-300 bg-pneutral-50 p-3">
                          <div className="flex flex-col gap-1.5">
                            {completedTestsInPackage.map((test, index) => (
                              <div key={index} className="flex items-center gap-1 py-1">
                                <span className="bg-success-50 text-success-900 px-2 py-1 rounded-full text-p2 inline-block w-fit">
                                  {test.name}
                                </span>
                                {/* Only show Edit button if user has permission */}
                                {canEdit && (
                                  <button
                                    onClick={() => handleEditReport(row, test.id)}
                                    className="text-blue-600"
                                  >
                                    <Edit size={20} />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }).filter(Boolean)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      header: "Total TAT",
      accessor: "totalTat",
      render: (row: Patient) => {
        // One line per completed test: the time actually taken, coloured against the test's target TAT.
        const nameById = new Map<number, string>();
        (row.tests ?? []).forEach((t) => nameById.set(t.id, t.name));
        row.packageIds.forEach((packageId) => {
          healthPackages
            .find((pkg) => pkg.id === packageId)
            ?.tests.forEach((t) => nameById.set(t.id, t.name));
        });

        const completed = (row.testResult ?? []).filter((tr) => tr.reportStatus === 'Completed');
        if (completed.length === 0) {
          return <span className="text-p3 text-pneutral-500">-</span>;
        }

        return (
          <div className="flex flex-col items-start gap-1.5">
            {completed.map((tr) => {
              // Prefer the value the backend stored at completion; otherwise estimate it as
              // (last save of the result) - (sample collected).
              let actualSeconds: number | null | undefined = tr.actualTatSeconds;
              let estimated = false;
              if (typeof actualSeconds !== 'number') {
                const diff = Math.floor((parseUtcMs(tr.updatedAt) - new Date(row.sampleCollectedAt ?? '').getTime()) / 1000);
                actualSeconds = Number.isFinite(diff) ? Math.max(0, diff) : null;
                estimated = actualSeconds !== null;
              }
              const actual = formatTatSeconds(actualSeconds);
              if (!actual) {
                return <span key={tr.testId} className="text-p3 text-pneutral-500">-</span>;
              }
              const targetSeconds = typeof tr.targetTatSeconds === 'number' ? tr.targetTatSeconds : testTargetTat[tr.testId];
              const hasTarget = typeof targetSeconds === 'number';
              const exceeded = hasTarget && actualSeconds! > targetSeconds!;
              const name = nameById.get(tr.testId);
              const title = `${name ? `${name}: ` : ''}${
                hasTarget
                  ? `${exceeded ? 'exceeded' : 'within'} target TAT ${formatTatSeconds(targetSeconds)}`
                  : 'no target TAT set'
              }${estimated ? ' (estimated from last save)' : ''}`;
              const tone = !hasTarget
                ? 'bg-pneutral-100 text-pneutral-700'
                : exceeded
                  ? 'bg-warning-100 text-warning-600' // this theme's "warning" scale is the red one
                  : 'bg-success-50 text-success-700';
              return (
                <span
                  key={tr.testId}
                  title={title}
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-p2 font-medium ${tone}`}
                >
                  {actual}
                </span>
              );
            })}
          </div>
        );
      },
    },
    {
      header: "Actions",
      accessor: "actions",
      render: (row: Patient) => (
        <div className="flex items-center gap-2">
          {canView && (
            <button
              onClick={() => handleViewReport(row)}
              className="p-1.5 text-info-500 hover:text-info-700 transition-colors rounded hover:bg-info-50"
              title="View Report"
            >
              <Eye size={20} />
            </button>
          )}
        </div>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64">
        <Loader type="progress" fullScreen={false} text="Loading completed tests..." />
        <p className="mt-4 text-sm text-gray-500">Fetching the latest completed tests...</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-pneutral-900">
          Completed Tests
        </h1>
        <p className="mt-1 text-sm text-pneutral-500">
          View and manage completed test reports
        </p>
      </div>

      <div className="mt-5 rounded-xl border border-pneutral-200 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-sneutral-700"
            />
            <input
              type="text"
              placeholder="Search by name, phone, patient code, or visit code"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-10 w-full rounded-lg border border-pneutral-200 pl-10 pr-4 text-sm outline-none focus:border-pneutral-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Date Range:</span>
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as DateFilterOption)}
                className="h-10 rounded-md border border-pneutral-200 px-3 text-sm focus:border-pneutral-500"
              >
                {DATE_FILTER_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            
            {dateFilter === 'custom' && (
              <>
                <input
                  type="date"
                  value={customStartDate ? customStartDate.toISOString().split('T')[0] : ''}
                  onChange={(e) => setCustomStartDate(e.target.value ? new Date(e.target.value) : null)}
                  className="h-10 rounded-md border border-pneutral-200 px-3 text-sm focus:border-pneutral-500"
                  placeholder="Start Date"
                />
                <input
                  type="date"
                  value={customEndDate ? customEndDate.toISOString().split('T')[0] : ''}
                  onChange={(e) => setCustomEndDate(e.target.value ? new Date(e.target.value) : null)}
                  className="h-10 rounded-md border border-pneutral-200 px-3 text-sm focus:border-pneutral-500"
                  placeholder="End Date"
                />
              </>
            )}

            <div className="flex items-center gap-2">
              <span className="text-sm text-pneutral-500">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-10 rounded-md border border-pneutral-200 px-3 text-sm focus:border-pneutral-500"
              >
                <option value="patientId">Patient ID</option>
                <option value="patientName">Patient Name</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 relative">
        {filteredPatients.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-pneutral-200 bg-white py-16">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-16 w-16 text-pneutral-300"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1}
                d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <p className="mt-4 text-sm font-medium text-pneutral-500">
              {searchInput ? `No results found for "${searchInput}"` : "No completed tests found"}
            </p>
            {searchInput && (
              <p className="mt-1 text-xs text-pneutral-400">
                Try adjusting your search or filter criteria
              </p>
            )}
          </div>
        ) : (
          <NewCommonTable
            columns={columns}
            data={filteredPatients}
            pageSize={PAGE_SIZE}
            showPagination={true}
            serverPagination={{
              currentPage: currentPage + 1,
              totalPages,
              onPageChange: (page) => setCurrentPage(page - 1),
            }}
          />
        )}
      </div>

      {viewModel && viewPatient && (
        <NewModal
          isOpen={viewModel}
          title="View Report"
          onClose={() => {
            setViewModel(false);
            setViewPatient(null);
          }}
          modalClassName="max-w-4xl max-h-[90vh] rounded-lg overflow-y-auto overflow-hidden"
        >
          <ViewReport 
            viewPatient={{
              ...viewPatient,
              gender: viewPatient.gender ?? '',
              contactNumber: viewPatient.contactNumber ?? '',
              email: viewPatient.email ?? '',
              doctorName: viewPatient.doctorName ?? '',
              visitType: viewPatient.visitType ?? '',
              visitStatus: viewPatient.visitStatus ?? ''
            }}
            hidePrintButton={false}
          />
        </NewModal>
      )}

      {editModel && editPatient && editTest && editReportId !== null && (
        <NewModal
          isOpen={editModel}
          title={`Edit Report - ${editTest.name}`}
          onClose={() => {
            setEditModel(false);
            setEditPatient(null);
            setEditTest(null);
            setEditReportId(null);
          }}
          modalClassName="max-w-6xl max-h-[90vh] rounded-lg overflow-y-auto overflow-y-auto"
        >
          <Editreport
            editPatient={editPatient}
            selectedTest={editTest}
            reportId={editReportId}
            setShowModal={(value) => {
              setEditModel((prev) => {
                const next = typeof value === 'function' ? value(prev) : value;
                if (!next) {
                  setEditPatient(null);
                  setEditTest(null);
                  setEditReportId(null);

                  // 🔥 NOTIFY PARENT TO REFRESH OTHER TABLES
                  if (onReportEdited) {
                    onReportEdited();
                  }
                }
                return next;
              });
            }}
            refreshReports={() => fetchVisits(currentPage)}
          />
        </NewModal>
      )}
    </div>
  );
};

export default CompletedTable;