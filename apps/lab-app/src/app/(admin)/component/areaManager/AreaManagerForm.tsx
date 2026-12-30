'use client';

import { useState } from 'react';
import { FaEdit, FaUserPlus } from 'react-icons/fa';
import { FiUserPlus } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { createAreaManager, setAreaManagerStatus, updateAreaManagerLabs } from '@/../services/areaManagerServices';
import { AreaManager, CreateAreaManagerPayload } from '@/types/areaManager';
import LabPicker, { LabOption } from './LabPicker';

type TextField = Exclude<keyof CreateAreaManagerPayload, 'labIds'>;

const FIELDS: { name: TextField; label: string; type?: string; required?: boolean; half?: boolean }[] = [
  { name: 'username', label: 'Username', required: true },
  { name: 'password', label: 'Password', type: 'password', required: true },
  { name: 'firstName', label: 'First Name', required: true, half: true },
  { name: 'lastName', label: 'Last Name', required: true, half: true },
  { name: 'email', label: 'Email', type: 'email', required: true },
  { name: 'phone', label: 'Phone', type: 'tel', required: true, half: true },
  { name: 'city', label: 'City', required: true, half: true },
  { name: 'address', label: 'Address' },
  { name: 'state', label: 'State', half: true },
  { name: 'zip', label: 'PIN Code', half: true },
  { name: 'country', label: 'Country' },
];

const EMPTY_FORM: Record<TextField, string> = {
  firstName: '', lastName: '', username: '', password: '', email: '', phone: '',
  city: '', state: '', address: '', zip: '', country: '',
};

// The backend cannot change profile details, so editing only shows these
const EDIT_FIELDS = ['username', 'firstName', 'lastName', 'email', 'phone', 'city'] as const;

const INPUT_CLASS =
  'w-full p-2.5 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white text-sm disabled:bg-gray-100 disabled:text-gray-500';

const validate = (form: Record<TextField, string>, labIds: number[]) => {
  const errors: Partial<Record<TextField | 'labIds', string>> = {};

  FIELDS.forEach(({ name, label, required }) => {
    if (required && !form[name].trim()) errors[name] = `${label} is required`;
  });

  // Same password rules as the Manage Members screen
  const { password, email, phone } = form;
  if (password && (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password))) {
    errors.password = 'Use at least 8 characters with an uppercase letter, a lowercase letter and a number';
  }
  if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    errors.email = 'Please enter a valid email address';
  }
  if (phone && phone.length !== 10) errors.phone = 'Phone number must be 10 digits';
  if (labIds.length === 0) errors.labIds = 'Assign at least one lab';

  return errors;
};

interface AreaManagerFormProps {
  labs: LabOption[];
  /** The area manager being edited; null when adding a new one. Remount (via `key`) when it changes. */
  editing: AreaManager | null;
  onCreated: (areaManager: AreaManager) => void;
  onUpdated: (areaManager: AreaManager) => void;
  onClose: () => void;
}

const AreaManagerForm = ({ labs, editing, onCreated, onUpdated, onClose }: AreaManagerFormProps) => {
  const initialLabIds = editing?.labs.map((lab) => lab.labId) ?? [];
  const [form, setForm] = useState<Record<TextField, string>>(() => {
    if (!editing) return EMPTY_FORM;
    const values = { ...EMPTY_FORM };
    EDIT_FIELDS.forEach((name) => { values[name] = editing[name] ?? ''; });
    return values;
  });
  const [labIds, setLabIds] = useState<number[]>(initialLabIds);
  const [enabled, setEnabled] = useState(editing?.enabled ?? true);
  const [errors, setErrors] = useState<ReturnType<typeof validate>>({});
  const [saving, setSaving] = useState(false);

  const labsChanged =
    initialLabIds.length !== labIds.length || initialLabIds.some((id) => !labIds.includes(id));
  const statusChanged = !!editing && enabled !== editing.enabled;
  const hasChanges = !editing || labsChanged || statusChanged;

  const handleChange = (name: TextField, value: string) => {
    const cleaned =
      name === 'phone' ? value.replace(/\D/g, '').slice(0, 10)
        : name === 'username' ? value.replace(/[^a-zA-Z0-9_]/g, '')
          : value;
    setForm((prev) => ({ ...prev, [name]: cleaned }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const create = async () => {
    const created = await createAreaManager({ ...form, labIds });
    toast.success('Area manager added successfully.');
    onCreated(created);
    setForm(EMPTY_FORM);
    setLabIds([]);
  };

  const update = async (current: AreaManager) => {
    let updated = current;
    if (labsChanged) {
      updated = await updateAreaManagerLabs(current.id, labIds);
      // Keep the list right even if the status call below fails
      onUpdated(updated);
    }
    if (statusChanged) {
      updated = await setAreaManagerStatus(current.id, enabled);
      onUpdated(updated);
    }
    toast.success('Area manager updated successfully.');
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found: ReturnType<typeof validate> = editing
      ? labIds.length === 0 ? { labIds: 'Assign at least one lab. To remove all access, set the status to Inactive.' } : {}
      : validate(form, labIds);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await (editing ? update(editing) : create());
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const visibleFields = editing
    ? FIELDS.filter(({ name }) => (EDIT_FIELDS as readonly string[]).includes(name))
    : FIELDS;

  return (
    <div className="bg-white p-4 rounded-xl shadow-lg border border-gray-200">
      <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 mb-4">
        <div className="flex items-center">
          <div className="p-2 bg-blue-100 rounded-lg mr-3">
            {editing ? <FaEdit className="text-blue-600 text-lg" /> : <FiUserPlus className="text-blue-600 text-lg" />}
          </div>
          <h2 className="text-lg font-semibold text-blue-800">
            {editing ? 'Edit Area Manager' : 'Add New Area Manager'}
          </h2>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {visibleFields.map(({ name, label, type = 'text', required, half }) => (
              <div key={name} className={half ? '' : 'col-span-2'}>
                <label htmlFor={`area-manager-${name}`} className="block text-sm font-medium text-gray-600 mb-1">
                  {label}{!editing && required && '*'}
                </label>
                <input
                  id={`area-manager-${name}`}
                  type={type}
                  value={form[name]}
                  disabled={!!editing}
                  autoComplete={name === 'password' ? 'new-password' : 'off'}
                  onChange={(e) => handleChange(name, e.target.value)}
                  className={`${INPUT_CLASS} ${errors[name] ? 'border-red-500' : 'border-blue-300'}`}
                />
                {errors[name] && <p className="mt-1 text-xs text-red-600">{errors[name]}</p>}
              </div>
            ))}
          </div>

          <LabPicker
            labs={labs}
            selected={labIds}
            alreadyAssigned={initialLabIds}
            onChange={(ids) => {
              setLabIds(ids);
              setErrors((prev) => ({ ...prev, labIds: undefined }));
            }}
            error={errors.labIds}
          />

          {editing && (
            <div>
              <label htmlFor="area-manager-status" className="block text-sm font-medium text-gray-600 mb-1">Active Status</label>
              <select
                id="area-manager-status"
                value={enabled ? 'true' : 'false'}
                onChange={(e) => setEnabled(e.target.value === 'true')}
                className={`${INPUT_CLASS} border-blue-300`}
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
              {statusChanged && !enabled && (
                <p className="mt-1 text-xs text-red-600">
                  Saving will sign them out, and they cannot sign in until made active again.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-3 pt-3">
          <button
            type="submit"
            disabled={saving || !hasChanges}
            className="flex-1 px-4 py-2.5 text-sm font-medium text-white rounded-lg transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(135deg, #8B5CF6 0%, #7C3AED 100%)' }}
          >
            <FaUserPlus className="h-4 w-4" />
            {saving ? 'Saving...' : editing ? 'Update Area Manager' : 'Add Area Manager'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-all duration-200 border border-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default AreaManagerForm;
