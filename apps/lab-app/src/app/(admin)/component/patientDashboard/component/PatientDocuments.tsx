import {
  getPaymentDocuments,
  getPregnancyIdentity,
  PaymentDocument,
  PregnancyIdentity,
  savePregnancyAadhaar,
  uploadAadhaarDocument,
  uploadPaymentScreenshot,
} from '@/../services/patientDocumentServices';
import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import FileUploadField, { UploadFieldStatus } from './FileUploadField';

interface PatientDocumentsProps {
  labId: number;
  patientId?: number;
  billingId?: number;
  /** A pregnancy test is selected for a patient who is not male */
  isPregnancyPatient: boolean;
  isMale: boolean;
  isUpiPayment: boolean;
  /** null while unknown, e.g. still loading or the lookup failed */
  onAadhaarSavedChange: (saved: boolean | null) => void;
}

interface Selection {
  file: File;
  status: UploadFieldStatus;
}

// The links are signed and expire, so fetch a fresh one on each click. The tab is opened before the
// request, otherwise the browser blocks it as a pop-up.
const openFreshLink = async (getUrl: () => Promise<string | null | undefined>) => {
  const tab = window.open('', '_blank');
  try {
    const url = await getUrl();
    if (!url) throw new Error('The document is no longer available.');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    }
  } catch (error) {
    tab?.close();
    toast.error((error as Error).message);
  }
};

// Unlike the rest of the edit form, documents are saved as soon as they are chosen
const PatientDocuments = ({
  labId,
  patientId,
  billingId,
  isPregnancyPatient,
  isMale,
  isUpiPayment,
  onAadhaarSavedChange,
}: PatientDocumentsProps) => {
  const [identity, setIdentity] = useState<PregnancyIdentity | null>(null);
  const [documents, setDocuments] = useState<PaymentDocument[]>([]);
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [aadhaar, setAadhaar] = useState<Selection | null>(null);
  const [payment, setPayment] = useState<Selection | null>(null);
  const [savingNumber, setSavingNumber] = useState(false);

  const loadIdentity = useCallback(async () => {
    if (!patientId) return;
    try {
      const data = await getPregnancyIdentity(labId, patientId);
      setIdentity(data);
      onAadhaarSavedChange(!!data);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, [labId, patientId, onAadhaarSavedChange]);

  const loadDocuments = useCallback(async () => {
    if (!billingId) return;
    try {
      setDocuments(await getPaymentDocuments(labId, billingId));
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, [labId, billingId]);

  useEffect(() => {
    onAadhaarSavedChange(null);
    loadIdentity();
    loadDocuments();
  }, [loadIdentity, loadDocuments, onAadhaarSavedChange]);

  const isNumberComplete = aadhaarNumber.length === 12;

  const saveNumber = async () => {
    if (!patientId) return;
    setSavingNumber(true);
    try {
      await savePregnancyAadhaar(labId, patientId, aadhaarNumber);
      setAadhaarNumber('');
      await loadIdentity();
      toast.success('Aadhaar number saved.');
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSavingNumber(false);
    }
  };

  const handleAadhaarFile = async (file: File | null) => {
    if (!file || !patientId) return;
    // The backend accepts a document only once the number is on record
    if (!identity && !isNumberComplete) {
      toast.error('Enter the 12-digit Aadhaar number first.');
      return;
    }
    setAadhaar({ file, status: 'uploading' });
    try {
      if (isNumberComplete) await savePregnancyAadhaar(labId, patientId, aadhaarNumber);
      await uploadAadhaarDocument(labId, patientId, file);
      setAadhaar({ file, status: 'uploaded' });
      setAadhaarNumber('');
    } catch (error) {
      setAadhaar({ file, status: 'failed' });
      toast.error((error as Error).message);
    }
    loadIdentity();
  };

  const handlePaymentFile = async (file: File | null) => {
    if (!file || !billingId) return;
    setPayment({ file, status: 'uploading' });
    try {
      await uploadPaymentScreenshot(labId, billingId, file);
      setPayment({ file, status: 'uploaded' });
      loadDocuments();
    } catch (error) {
      setPayment({ file, status: 'failed' });
      toast.error((error as Error).message);
    }
  };

  const showAadhaar = !!patientId && !isMale && (isPregnancyPatient || !!identity);
  const showPayment = !!billingId && (isUpiPayment || documents.length > 0);

  if (!showAadhaar && !showPayment) return null;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-gray-700">Documents</h3>
        <p className="text-xs text-gray-500 mt-0.5">Saved as soon as you choose a file.</p>
      </div>

      {showAadhaar && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-gray-600 mb-1 block">
              Aadhaar Number {isPregnancyPatient && !identity && <span className="text-red-500">*</span>}
            </label>
            {identity && (
              <p className="text-sm text-gray-800 mb-1">Saved: {identity.maskedAadhaar}</p>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={aadhaarNumber.replace(/(\d{4})(?=\d)/g, '$1 ')}
                onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder={identity ? 'Enter a new number to change it' : 'XXXX XXXX XXXX'}
                className="flex-1 min-w-0 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              />
              <button
                type="button"
                onClick={saveNumber}
                disabled={!isNumberComplete || savingNumber}
                className="px-4 py-2 text-sm font-medium text-white bg-purple-600 rounded-xl hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {savingNumber ? 'Saving…' : 'Save'}
              </button>
            </div>
            {isPregnancyPatient && !identity && (
              <p className="text-xs text-red-500 mt-1">Required for a pregnancy test</p>
            )}
          </div>

          <div>
            <FileUploadField
              label={identity?.documentFileName ? 'Replace Aadhaar Card' : 'Aadhaar Card (optional)'}
              file={aadhaar?.file ?? null}
              status={aadhaar?.status}
              onChange={handleAadhaarFile}
              acceptedTypes={['image/jpeg', 'image/png', 'application/pdf']}
            />
            {identity?.documentFileName && (
              <button
                type="button"
                onClick={() => openFreshLink(async () => (await getPregnancyIdentity(labId, patientId!))?.documentUrl)}
                className="mt-1 text-xs font-medium text-purple-600 hover:underline break-all text-left"
              >
                View {identity.documentFileName}
              </button>
            )}
          </div>
        </div>
      )}

      {showPayment && (
        <div className="md:w-1/2">
          <FileUploadField
            label="UPI Payment Screenshot"
            file={payment?.file ?? null}
            status={payment?.status}
            onChange={handlePaymentFile}
            acceptedTypes={['image/jpeg', 'image/png']}
          />
          {documents.map((document) => (
            <button
              key={document.id}
              type="button"
              onClick={() =>
                openFreshLink(async () =>
                  (await getPaymentDocuments(labId, billingId!)).find((d) => d.id === document.id)?.url)
              }
              className="block mt-1 text-xs font-medium text-purple-600 hover:underline break-all text-left"
            >
              View {document.fileName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default PatientDocuments;
