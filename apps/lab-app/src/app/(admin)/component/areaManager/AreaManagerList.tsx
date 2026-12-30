'use client';

import { useCallback, useEffect, useState } from 'react';
import { FaEdit, FaSearch, FaUser } from 'react-icons/fa';
import { RiShieldUserFill } from 'react-icons/ri';
import { getAreaManagers } from '@/../services/areaManagerServices';
import { getLabList } from '@/../services/labServices';
import { AreaManager } from '@/types/areaManager';
import Loader from '../common/Loader';
import Pagination from '../common/Pagination';
import TableComponent from '../common/TableComponent';
import AreaManagerForm from './AreaManagerForm';
import { LabOption } from './LabPicker';

const ITEMS_PER_PAGE = 10;

const fullName = (manager: AreaManager) => `${manager.firstName} ${manager.lastName}`.trim();

const AreaManagerList = () => {
  const [managers, setManagers] = useState<AreaManager[]>([]);
  const [labs, setLabs] = useState<LabOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [editing, setEditing] = useState<AreaManager | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [managerList, labList] = await Promise.all([getAreaManagers(), getLabList()]);
      setManagers(managerList ?? []);
      // The backend sends null when the super admin has no labs
      setLabs(labList ?? []);
    } catch (error) {
      setLoadError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const term = searchTerm.trim().toLowerCase();
  const filtered = managers.filter((manager) =>
    [fullName(manager), manager.username, manager.email, ...manager.labs.map((lab) => lab.name)]
      .some((value) => value?.toLowerCase().includes(term))
  );
  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const pageRows = filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const columns = [
    {
      header: 'User',
      accessor: (manager: AreaManager) => (
        <div className="flex items-center">
          <div className="bg-indigo-100 p-1.5 rounded-full mr-3">
            <RiShieldUserFill className="text-indigo-600 h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">{fullName(manager)}</p>
            <p className="text-xs text-gray-600">{manager.email}</p>
          </div>
        </div>
      ),
    },
    {
      header: 'Username',
      accessor: (manager: AreaManager) => (
        <span className="text-sm font-medium text-gray-700">{manager.username}</span>
      ),
    },
    {
      header: 'Status',
      accessor: (manager: AreaManager) => (
        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
          manager.enabled ? 'text-emerald-700 bg-emerald-100' : 'text-red-700 bg-red-100'
        }`}>
          {manager.enabled ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      header: 'Labs',
      accessor: (manager: AreaManager) => (
        <div className="flex flex-wrap gap-1">
          {manager.labs.map((lab) => (
            <span key={lab.labId} className="px-2 py-1 text-xs rounded-full bg-indigo-100 text-indigo-800 font-medium">
              {lab.name}
            </span>
          ))}
        </div>
      ),
    },
    {
      header: 'Actions',
      accessor: (manager: AreaManager) => (
        <button
          type="button"
          onClick={() => setEditing(manager)}
          className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-md transition-colors"
          title="Edit"
          aria-label={`Edit ${fullName(manager)}`}
        >
          <FaEdit className="h-4 w-4" />
        </button>
      ),
    },
  ];

  return (
    <div className="w-full bg-secondary-50">
      <div className="max-w-9xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-4 gap-3">
          <div>
            <h1 className="text-xl font-semibold text-gray-900">Area Manager Management</h1>
            <p className="text-sm text-gray-600">Add area managers and assign their labs</p>
          </div>
          <div className="bg-blue-50 p-3 rounded-lg border border-blue-100">
            <div className="relative">
              <FaSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <input
                type="text"
                placeholder="Search area managers..."
                aria-label="Search area managers"
                className="pl-10 pr-4 py-2 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white text-sm w-full sm:w-64"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Form Section */}
          <AreaManagerForm
            key={editing?.id ?? 'new'}
            labs={labs}
            editing={editing}
            onCreated={(created) => setManagers((prev) => [created, ...prev])}
            onUpdated={(updated) =>
              setManagers((prev) => prev.map((manager) => (manager.id === updated.id ? updated : manager)))
            }
            onClose={() => setEditing(null)}
          />

          {/* List Section */}
          <div className="xl:col-span-2 bg-white p-4 rounded-xl shadow-lg border border-gray-200">
            <div className="bg-green-50 p-3 rounded-lg border border-green-100 mb-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center">
                  <div className="p-2 bg-green-100 rounded-lg mr-3">
                    <FaUser className="text-green-600 text-lg" />
                  </div>
                  <h2 className="text-lg font-semibold text-green-800">Area Managers</h2>
                </div>
                <div className="text-sm text-gray-600">
                  {filtered.length} {filtered.length === 1 ? 'area manager' : 'area managers'} found
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center p-6">
                <Loader type="progress" fullScreen={false} text="Loading area managers..." />
              </div>
            ) : loadError ? (
              <div className="text-center py-8">
                <p className="text-sm text-gray-600">{loadError}</p>
                <button type="button" onClick={load} className="mt-3 text-sm font-medium text-indigo-600 hover:underline">
                  Try again
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-8">
                <FaUser className="mx-auto text-3xl text-gray-400 mb-3" />
                <h3 className="text-base font-semibold text-gray-800 mb-1">No area managers found</h3>
                <p className="text-sm text-gray-600">
                  {searchTerm ? 'Try a different search term' : 'Add your first area manager to get started'}
                </p>
              </div>
            ) : (
              <>
                <div className="border border-gray-200 rounded-xl overflow-x-auto">
                  <TableComponent data={pageRows} columns={columns} className="min-w-full divide-y divide-gray-200" />
                </div>
                {filtered.length > ITEMS_PER_PAGE && (
                  <div className="mt-4 flex justify-center">
                    <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AreaManagerList;
