"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  Package,
  ChevronDown,
  ChevronUp,
  Plus,
} from "lucide-react";
import NewCommonTable from "../../newcommoncomponent/NewCommonTable";
import { getHealthPackageById } from '@/../services/packageServices';
import { getVisitsByDate } from '@/../services/patientServices';
import { addSampleToVisit } from "../../../../../../services/sampleServices";
import { useLabs } from '@/context/LabContext';
import { HealthPackage, Patient } from '@/types/pendingTable/PendingTatbleDataType';
import { DATE_FILTER_OPTIONS, DateFilterOption, formatDateForAPI, getDateRange } from '@/utils/dateUtils';
import { calculateAgeInYears } from '@/utils/ageUtils';
import { toast } from 'react-toastify';
import Loader from '@/app/(admin)/component/common/Loader';
import SampleCollect from './SampleCollect';
import NewModal from "../../newcommoncomponent/NewModal";

type SortOption = 'patientName' | 'patientId';
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 350;

interface PendingTableProps {
  onDataUpdate?: (count: number) => void;
  onDateFilterChange?: (filter: DateFilterOption, startDate?: Date | null, endDate?: Date | null) => void;

 refreshTrigger?: number;
  onSampleAdded?: () => void;
}

const PendingTable = ({ onDataUpdate,  onDateFilterChange, refreshTrigger, 
  onSampleAdded }: PendingTableProps) => {
  const { currentLab } = useLabs();
  
  // State management
  const [patientList, setPatientList] = useState<Patient[]>([]);
  const [filteredPatients, setFilteredPatients] = useState<Patient[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(0); // 0-based, matches backend
  const [totalPages, setTotalPages] = useState<number>(0);
  const [totalElements, setTotalElements] = useState<number>(0);
  // Search box value vs. the debounced term actually sent to the server
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [dateFilter, setDateFilter] = useState<DateFilterOption>('today');
  const [customStartDate, setCustomStartDate] = useState<Date | null>(null);
  const [customEndDate, setCustomEndDate] = useState<Date | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('patientId');
  const [healthPackages, setHealthPackages] = useState<HealthPackage[]>([]);
  
  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [selectedVisitId, setSelectedVisitId] = useState<number | null>(null);
  const [samples, setSamples] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  
  // Expanded row state for dropdown
  // const [expandedRow, setExpandedRow] = useState<string | null>(null);
const [expandedSections, setExpandedSections] = useState<{
  [key: string]: boolean;
}>({});

  // Debounce the search box so we don't hit the server on every keystroke
  useEffect(() => {
    const handle = setTimeout(() => {
      setSearchTerm(searchInput);
      setCurrentPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchInput]);

  // Report the real total (across all pages) to the parent KPI card, not just this page's count
  useEffect(() => {
    if (onDataUpdate) {
      onDataUpdate(totalElements);
    }
  }, [totalElements, onDataUpdate]);

  useEffect(() => {
  if (onDateFilterChange) {
    onDateFilterChange(dateFilter, customStartDate, customEndDate);
  }
}, [dateFilter, customStartDate, customEndDate, onDateFilterChange]);

  // Fetch a single page from the server - real server-side pagination + search.
  // The backend always filters to "Pending" visits; search matches name/phone/patient code.
  const fetchVisits = useCallback(async (page: number) => {
    if (!currentLab?.id) return;

    try {
      setIsFetching(true);
      const { startDate, endDate } = getDateRange(dateFilter, customStartDate, customEndDate);

      if (!startDate || !endDate) return;

      const response = await getVisitsByDate(
        currentLab.id,
        formatDateForAPI(startDate),
        formatDateForAPI(endDate),
        page,
        PAGE_SIZE,
        searchTerm
      );

      const visits = response?.data || [];

      const normalizedVisits = visits.map((visit: Patient) => ({
        ...visit,
        visitDetailDto: {
          ...visit.visitDetailDto,
          testIds: visit.visitDetailDto.testIds ?? [],
          tests: visit.visitDetailDto.tests ?? [],
        },
      }));

      setPatientList(normalizedVisits);
      setTotalPages(response?.totalPages ?? 0);
      setTotalElements(response?.totalElements ?? 0);

      // Fetch health packages
      const packageIds = visits.flatMap((visit: Patient) => visit.visitDetailDto.packageIds);
      const uniquePackageIds = Array.from(new Set(packageIds));

      if (uniquePackageIds.length > 0) {
        const fetchedPackages = await Promise.all(
          uniquePackageIds.map((packageId) => getHealthPackageById(currentLab.id, packageId as number))
        );
        setHealthPackages(fetchedPackages.map((pkg) => pkg.data));
      } else {
        setHealthPackages([]);
      }

    } catch (error: unknown) {
      toast.error((error as Error).message || 'An error occurred while fetching visits', { autoClose: 2000 });
      setPatientList([]);
      setTotalPages(0);
      setTotalElements(0);
    } finally {
      setIsFetching(false);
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
        const nameA = `${a.firstName} ${a.lastName}`.toLowerCase();
        const nameB = `${b.firstName} ${b.lastName}`.toLowerCase();
        return nameA.localeCompare(nameB);
      } else {
        // Sort by patient ID
        return a.id - b.id;
      }
    });

    setFilteredPatients(filtered);
  }, [patientList, sortBy]);

  // Get test items for a patient
  const getPatientTestItems = (patient: Patient) => {
    const packageTestIds = new Set<number>();
    patient.visitDetailDto.packageIds.forEach(packageId => {
      const packageDetails = healthPackages.find((pkg) => pkg.id === packageId);
      if (packageDetails) {
        packageDetails.tests.forEach(test => {
          packageTestIds.add(test.id);
        });
      }
    });

    const visitTests = patient.visitDetailDto.tests || [];
    const individualTests = visitTests.filter(test => !packageTestIds.has(test.id));
    
    return {
      tests: individualTests,
      hasPackages: patient.visitDetailDto.packageIds.length > 0,
      totalTestCount: individualTests.length + patient.visitDetailDto.packageIds.reduce((total, packageId) => {
        const pkg = healthPackages.find((p) => p.id === packageId);
        return total + (pkg?.tests?.length || 0);
      }, 0),
      packageNames: patient.visitDetailDto.packageIds.map(id => 
        healthPackages.find(pkg => pkg.id === id)?.packageName
      ).filter(Boolean)
    };
  };

  // Handle sample collection
  const handleSampleCollect = (visitId: number) => {
    setSelectedVisitId(visitId);
    setShowModal(true);
  };

  const handleVisitSample = async () => {
    try {
      if (samples.length === 0) {
        return toast.error("Please add samples to the visit.");
      }
      setLoading(true);
      if (selectedVisitId !== null) {
        await addSampleToVisit(selectedVisitId, samples);
      } else {
        toast.error("Visit ID is not available.");
      }

      toast.success("Samples added to the visit successfully.");
      setSamples([]);
      setLoading(false);
      setShowModal(false);
      
      // Refresh this table
      fetchVisits(currentPage);

      // Notify parent to refresh other tables
      if (onSampleAdded) {
        onSampleAdded();
      }
    } catch (error) {
      setLoading(false);
      toast.error("Failed to add samples");
    }
  };

  // Table columns definition
  const columns = [
    {
      header: "Patient ID",
      accessor: "id",
      render: (row: Patient) => (
        <div>
          <p className="font-semibold text-p3 text-pneutral-900">
            {row.visitDetailDto.visitCode || `#${row.id}`}
          </p>
          <p className="text-[12px] leading-[16px] font-normal text-pneutral-500">
            {row.visitDetailDto.visitDate ? new Date(row.visitDetailDto.visitDate).toLocaleDateString('en-IN') : ''}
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
            {`${row.firstName} ${row.lastName}`}
          </p>
          <p className="text-p2 leading-[16px] font-normal text-pneutral-500">
            {calculateAgeInYears(row.dateOfBirth)} | {row.gender}
          </p>
        </div>
      ),
    },
    {
      header: "Report Status",
      accessor: "status",
      render: (row: Patient) => (
        <span className="inline-flex rounded-full bg-danger-100 px-5 py-1 text-p2 font-medium text-warning-800">
          {row.visitDetailDto.visitStatus}
        </span>
      ),
    },
    {
      header: "Tests/Package",
      accessor: "title",
    render: (row: Patient) => {
  const { tests, hasPackages } = getPatientTestItems(row);
  
  const toggleSection = (key: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  // If only one individual test and no packages
  if (tests.length === 1 && !hasPackages) {
    return (
      <span className="rounded-full bg-secondary-50 px-3 py-1 text-xs font-medium text-secondary-700">
        {tests[0].name}
      </span>
    );
  }

  // If only packages and no individual tests
  if (!tests.length && hasPackages) {
    return (
      <div className="w-[274px] space-y-2">
        {row.visitDetailDto.packageIds.map((packageId) => {
          const pkg = healthPackages.find(p => p.id === packageId);
          if (!pkg) return null;
          
          const packageKey = `package-${pkg.id}-${row.id}`;
          const isPackageOpen = expandedSections[packageKey] || false;
          
          return (
            <div key={packageId}>
              <button
                onClick={() => toggleSection(packageKey)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-3
                ${isPackageOpen
                    ? "border-secondary-300 bg-secondary-50 rounded-b-none border-b-0"
                    : "border-secondary-200 bg-secondary-50"
                  }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-label-l4">
                    {pkg.packageName}
                  </span>
                </div>
                {isPackageOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>

              {isPackageOpen && (
                <div className="w-full rounded-xl rounded-t-none border border-t-0 border-secondary-300 bg-pneutral-50 p-4">
                  {pkg.tests.map((test, index) => (
                    <p key={index} className="text-sm font-medium text-secondary-700">
                      {test.name}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // If both packages and individual tests exist
  return (
    <div className="w-[274px] space-y-2">
      {/* Packages - Each package as separate dropdown */}
      {hasPackages && (
        <div className="space-y-2">
          {row.visitDetailDto.packageIds.map((packageId) => {
            const pkg = healthPackages.find(p => p.id === packageId);
            if (!pkg) return null;
            
            const packageKey = `package-${pkg.id}-${row.id}`;
            const isPackageOpen = expandedSections[packageKey] || false;
            
            return (
              <div key={packageId}>
                <button
                  onClick={() => toggleSection(packageKey)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-3
                  ${isPackageOpen
                      ? "border-secondary-300 bg-secondary-50 rounded-b-none border-b-0"
                      : "border-secondary-200 bg-secondary-50"
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <Package size={18} />
                    <span className="font-medium text-label-l4">
                       {pkg.packageName}
                    </span>
                  </div>
                  {isPackageOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>

                {isPackageOpen && (
                  <div className="w-full rounded-xl rounded-t-none border border-t-0 border-secondary-300 bg-pneutral-50 p-4">
                    {pkg.tests.map((test, index) => (
                      <p key={index} className="text-sm font-medium text-secondary-700">
                        {test.name}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Individual Tests Section */}
      {tests.length > 0 && (
        <div>
          {tests.length === 1 ? (
            // Single individual test - show as badge
            <span className="inline-block rounded-full bg-secondary-50 px-3 py-1 text-xs font-medium text-secondary-700">
              {tests[0].name}
            </span>
          ) : (
            // Multiple individual tests - show as dropdown
            (() => {
              const individualKey = `individual-${row.id}`;
              const isIndividualOpen = expandedSections[individualKey] || false;
              
              return (
                <div>
                  <button
                    onClick={() => toggleSection(individualKey)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-3
                    ${isIndividualOpen
                        ? "border-secondary-300 bg-secondary-50 rounded-b-none border-b-0"
                        : "border-secondary-200 bg-secondary-50"
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-label-l4">
                        {tests.length} Tests
                      </span>
                    </div>
                    {isIndividualOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>

                  {isIndividualOpen && (
                    <div className="w-full rounded-xl rounded-t-none border border-t-0 border-secondary-300 bg-pneutral-50 p-4">
                      {tests.map((test, index) => (
                        <p key={index} className="text-sm font-medium text-secondary-700">
                          {test.name}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
    },
    {
      header: "Actions",
      accessor: "actions",
      render: (row: Patient) => (
        <button 
          onClick={() => row.visitDetailDto.visitId && handleSampleCollect(row.visitDetailDto.visitId)}
          className="flex items-center gap-1 rounded-lg border border-success-900 px-4 py-1 text-label-l2 font-medium text-success-900"
        >
          <Plus size={12} strokeWidth={4} />
          <span>Add Sample</span>
        </button>
      ),
    },
  ];

  if (isFetching) {
    return (
      <div className="flex flex-col items-center justify-center h-64">
        <Loader type="progress" fullScreen={false} text="Loading pending Samples..." />
        <p className="mt-4 text-sm text-gray-500">Fetching the latest pending samples...</p>
      </div>
    );
  }

  return (
    <div className="w-full h-screen">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-pneutral-900">
          Pending Samples Status
        </h1>
        <p className="mt-1 text-sm text-pneutral-500">
          Manage and track pending patient Samples
        </p>
      </div>

      {/* Filters */}
      <div className="mt-5 rounded-xl border border-pneutral-200 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-sneutral-700"
            />
            <input
              type="text"
              placeholder="Search by name, phone, or patient code"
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

      {/* Table - NewCommonTable handles pagination internally */}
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
        {searchInput ? `No results found for "${searchInput}"` : "No pending samples found"}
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
      {/* <div className="mt-5 relative">
        <NewCommonTable 
          columns={columns} 
          data={filteredPatients} 
          pageSize={10}
          showPagination={true}
        />
      </div> */}

      {/* Sample Collection Modal */}
      {showModal && selectedVisitId && (
        <NewModal
          isOpen={showModal}
          title="Collect Sample"
          onClose={() => setShowModal(false)}
          modalClassName="max-w-xl"
        >
          <SampleCollect
            visitId={selectedVisitId}
            samples={samples}
            setSamples={setSamples}
            handleVititSample={handleVisitSample}
            loading={loading}
            setShowModal={setShowModal}
            onClose={() => setShowModal(false)}
          />
        </NewModal>
      )}
    </div>
  );
};

export default PendingTable;