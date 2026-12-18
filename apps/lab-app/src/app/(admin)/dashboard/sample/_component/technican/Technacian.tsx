"use client";

import React, { useCallback, useState } from 'react';
import KPISection from '../KPISection';
import PendingTable from '../PendingTable';
import CompletedTable from '../CompletedTable';
import CollectionTable from '../CollectionTable';
import CollectedSample from '../CollectedSample';

type ViewType = 'pending' | 'collected' | 'partial' | 'completed';

const Technician = () => {
  const [currentView, setCurrentView] = useState<ViewType>('pending');
  const [hideKPI, setHideKPI] = useState(false);
  
  // Add refresh trigger state
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // State to hold KPI data from child components
  const [kpiData, setKpiData] = useState({
    pending: 0,
    collected: 0,
    partial: 0,
    completed: 0
  });

  // Handler to update KPI data from child components
  const updateKPIData = useCallback((type: ViewType, count: number) => {
    setKpiData(prev => (prev[type] === count ? prev : { ...prev, [type]: count }));
  }, []);

  // Function to trigger refresh of all tables
  const refreshAllTables = useCallback(() => {
    setRefreshTrigger(prev => prev + 1);
  }, []);

  const handlePendingUpdate = useCallback((count: number) => updateKPIData('pending', count), [updateKPIData]);
  const handleCollectedUpdate = useCallback((count: number) => updateKPIData('collected', count), [updateKPIData]);
  const handlePartialUpdate = useCallback((count: number) => updateKPIData('partial', count), [updateKPIData]);
  const handleCompletedUpdate = useCallback((count: number) => updateKPIData('completed', count), [updateKPIData]);
  const handleHideKPI = useCallback(() => setHideKPI(true), []);
  const handleShowKPI = useCallback(() => setHideKPI(false), []);

  // Stats for KPISection
  const stats = [
    {
      title: "Samples Pending",
      value: kpiData.pending.toString(),
      count: kpiData.pending
    },
    {
      title: "Samples Collected",
      value: kpiData.collected.toString(),
      count: kpiData.collected
    },
    {
      title: "Pending Test Results",
      value: kpiData.partial.toString(),
      count: kpiData.partial
    },
    {
      title: "Completed Test",
      value: kpiData.completed.toString(),
      count: kpiData.completed
    },
  ];

  // Handle KPI card click
  const handleCardChange = (index: number) => {
    const views: ViewType[] = ['pending', 'collected', 'partial', 'completed'];
    setCurrentView(views[index]);
    setHideKPI(false);
  };

  const renderContent = () => {
    return (
      <>
        <div className={currentView === 'pending' ? '' : 'hidden'}>
          <PendingTable 
            onDataUpdate={handlePendingUpdate} 
            refreshTrigger={refreshTrigger}
            onSampleAdded={refreshAllTables}
          />
        </div>
        <div className={currentView === 'collected' ? '' : 'hidden'}>
          <CollectedSample 
            onDataUpdate={handleCollectedUpdate}
            refreshTrigger={refreshTrigger}
            onSampleEdited={refreshAllTables}
          />
        </div>
        <div className={currentView === 'partial' ? '' : 'hidden'}>
          <CollectionTable
            onDataUpdate={handlePartialUpdate}
            onHideKPI={handleHideKPI}
            onShowKPI={handleShowKPI}
            refreshTrigger={refreshTrigger}
            onResultAdded={refreshAllTables}
          />
        </div>
        <div className={currentView === 'completed' ? '' : 'hidden'}>
          <CompletedTable 
            onDataUpdate={handleCompletedUpdate}
            refreshTrigger={refreshTrigger}
          />
        </div>
      </>
    );
  };

  return (
    <div className="w-full">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-pneutral-900">
          Samples Status
        </h1>
        <p className="mt-1 text-sm text-pneutral-500">
          Manage and track pending patient Samples
        </p>
      </div>

      {/* KPI Section - Hide when on result entry screen */}
      {!hideKPI && (
        <KPISection
          data={stats}
          onCardChange={handleCardChange}
          selectedIndex={['pending', 'collected', 'partial', 'completed'].indexOf(currentView)}
        />
      )}

      {/* Dynamic Content */}
      <div className={`mt-5 ${hideKPI ? 'mt-0' : ''}`}>
        {renderContent()}
      </div>
    </div>
  );
};

export default Technician;