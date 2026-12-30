'use client';

export interface LabOption {
  id: number;
  name: string;
  city?: string | null;
  isActive?: boolean | null;
}

interface LabPickerProps {
  labs: LabOption[];
  selected: number[];
  onChange: (labIds: number[]) => void;
  /** Labs already assigned stay selectable even if they have since become inactive. */
  alreadyAssigned?: number[];
  error?: string;
}

const LabPicker = ({ labs, selected, onChange, alreadyAssigned = [], error }: LabPickerProps) => {
  const options = labs.filter((lab) => lab.isActive || alreadyAssigned.includes(lab.id));

  const toggle = (labId: number) =>
    onChange(selected.includes(labId) ? selected.filter((id) => id !== labId) : [...selected, labId]);

  return (
    <fieldset>
      <legend className="mb-1 block text-sm font-medium text-gray-600">
        Assigned labs* <span className="font-normal text-gray-500">({selected.length} selected)</span>
      </legend>
      {options.length === 0 ? (
        <p className="rounded-lg border border-blue-300 bg-white p-3 text-sm text-gray-500">
          You have no active labs to assign.
        </p>
      ) : (
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-blue-300 bg-white p-2">
          {options.map((lab) => (
            <label key={lab.id} className="flex cursor-pointer items-start gap-2 rounded-md p-2 hover:bg-blue-50">
              <input
                type="checkbox"
                className="mt-1"
                checked={selected.includes(lab.id)}
                onChange={() => toggle(lab.id)}
              />
              <span className="text-sm text-gray-900">
                {lab.name}
                <span className="block text-xs text-gray-600">
                  {[lab.city, lab.isActive === false ? 'Inactive' : null].filter(Boolean).join(' · ')}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </fieldset>
  );
};

export default LabPicker;
