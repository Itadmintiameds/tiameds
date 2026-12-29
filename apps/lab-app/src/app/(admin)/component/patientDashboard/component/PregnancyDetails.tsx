import React from 'react';
import FileUploadField from './FileUploadField';

export interface PregnancyInfo {
  aadhaarNumber: string; // digits only
  aadhaarFile: File | null;
}

export const emptyPregnancyInfo: PregnancyInfo = {
  aadhaarNumber: '',
  aadhaarFile: null,
};

interface PregnancyDetailsProps {
  value: PregnancyInfo;
  onChange: (value: PregnancyInfo) => void;
  showError?: boolean;
}

const PregnancyDetails = ({ value, onChange, showError = false }: PregnancyDetailsProps) => {
  const isNumberInvalid = value.aadhaarNumber.length !== 12;
  // While typing, wait until the field has something in it before flagging it
  const hasError = isNumberInvalid && (showError || value.aadhaarNumber.length > 0);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <h3 className="text-sm font-semibold text-gray-700">Pregnancy Details</h3>
      <p className="text-xs text-gray-500 mt-0.5 mb-4">
        A pregnancy test is selected, so the Aadhaar number is required.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="text-xs font-medium text-gray-600 mb-1 block">
            Aadhaar Number <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={value.aadhaarNumber.replace(/(\d{4})(?=\d)/g, '$1 ')}
            onChange={(e) =>
              onChange({ ...value, aadhaarNumber: e.target.value.replace(/\D/g, '').slice(0, 12) })
            }
            placeholder="XXXX XXXX XXXX"
            className={`w-full border rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400 ${hasError ? 'border-red-400' : 'border-gray-300'}`}
          />
          {hasError && (
            <p className="text-xs text-red-500 mt-1">Enter a 12-digit Aadhaar number</p>
          )}
        </div>
        <FileUploadField
          label="Aadhaar Card (optional)"
          file={value.aadhaarFile}
          onChange={(aadhaarFile) => onChange({ ...value, aadhaarFile })}
          acceptedTypes={['image/jpeg', 'image/png', 'application/pdf']}
        />
      </div>
    </div>
  );
};

export default PregnancyDetails;
