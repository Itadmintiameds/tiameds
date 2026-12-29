import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { FaCheckCircle, FaCloudUploadAlt, FaExclamationCircle, FaFilePdf, FaSpinner, FaTimes } from 'react-icons/fa';

// Same limit as the backend
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const TYPE_LABELS: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'application/pdf': 'PDF',
};

// Files that have already played the uploading state, so it is not replayed on moving between steps
const shownFiles = new WeakSet<File>();

export type UploadFieldStatus = 'uploading' | 'uploaded' | 'failed';

interface FileUploadFieldProps {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  acceptedTypes: string[];
  /** State of a real upload. Such a file cannot be removed here, only changed */
  status?: UploadFieldStatus;
}

const FileUploadField = ({ label, file, onChange, acceptedTypes, status }: FileUploadFieldProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [, setShownCount] = useState(0);
  const shownStatus = status ?? (file && !shownFiles.has(file) ? 'uploading' : 'uploaded');

  // Without a status this is visual feedback only: the file is sent after the patient is saved
  useEffect(() => {
    if (!file || shownFiles.has(file)) return;
    const timer = setTimeout(() => {
      shownFiles.add(file);
      setShownCount((count) => count + 1);
    }, 1200);
    return () => clearTimeout(timer);
  }, [file]);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const typeText = acceptedTypes.map((type) => TYPE_LABELS[type] || type).join(', ');

  const handleSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    // Reset so choosing the same file again still fires onChange
    event.target.value = '';
    if (!selected) return;

    if (!acceptedTypes.includes(selected.type)) {
      toast.error(`Only ${typeText} files are allowed.`);
      return;
    }
    if (selected.size > MAX_FILE_SIZE) {
      toast.error('File must not be larger than 5 MB.');
      return;
    }
    onChange(selected);
  };

  return (
    <div>
      <label className="text-xs font-medium text-gray-600 mb-1 block">{label}</label>
      <input
        ref={inputRef}
        type="file"
        accept={acceptedTypes.join(',')}
        onChange={handleSelect}
        className="hidden"
      />
      {file ? (
        <div className="flex items-center gap-3 border border-gray-200 rounded-xl bg-white px-3 py-2">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt={label} className="h-12 w-12 rounded-lg object-cover border border-gray-200" />
          ) : (
            <FaFilePdf className="h-8 w-8 text-red-500 flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm text-gray-800 truncate">{file.name}</p>
            {shownStatus === 'uploading' && (
              <p role="status" className="flex items-center gap-1 text-xs text-purple-600">
                <FaSpinner className="animate-spin flex-shrink-0" />
                Uploading…
              </p>
            )}
            {shownStatus === 'uploaded' && (
              <p role="status" className="flex items-center gap-1 text-xs text-green-600">
                <FaCheckCircle className="flex-shrink-0" />
                Uploaded
              </p>
            )}
            {shownStatus === 'failed' && (
              <p role="status" className="flex items-center gap-1 text-xs text-red-500">
                <FaExclamationCircle className="flex-shrink-0" />
                Upload failed
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={status === 'uploading'}
            className="text-xs font-medium text-purple-600 hover:text-purple-800"
          >
            Change
          </button>
          {!status && (
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label={`Remove ${label}`}
              className="text-gray-400 hover:text-red-500"
            >
              <FaTimes />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 border border-dashed border-gray-300 rounded-xl px-3 py-3 text-sm text-gray-600 hover:border-purple-400 hover:text-purple-600"
        >
          <FaCloudUploadAlt />
          Upload ({typeText}, max 5 MB)
        </button>
      )}
    </div>
  );
};

export default FileUploadField;
