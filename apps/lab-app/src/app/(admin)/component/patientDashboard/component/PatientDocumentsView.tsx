import {
  getPaymentDocuments,
  getPregnancyIdentity,
  PaymentDocument,
  PregnancyIdentity,
} from '@/../services/patientDocumentServices';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { openFreshLink } from './openFreshLink';

interface PatientDocumentsViewProps {
  labId: number;
  patientId?: number;
  billingId?: number;
  showAadhaar: boolean;
  showPayment: boolean;
}

interface DocumentCardProps {
  fileName: string;
  url: string;
  getFreshUrl: () => Promise<string | null | undefined>;
}

const DocumentCard = ({ fileName, url, getFreshUrl }: DocumentCardProps) => {
  // PDFs have no image preview, and an image that cannot load falls back to the button alone
  const [hasPreview, setHasPreview] = useState(!fileName.toLowerCase().endsWith('.pdf'));

  return (
    <div className="border border-gray-200 rounded-xl p-3 space-y-2">
      {hasPreview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={fileName}
          onError={() => setHasPreview(false)}
          className="w-full max-h-72 object-contain rounded-lg bg-gray-50"
        />
      )}
      <p className="text-xs text-gray-600 break-all">{fileName}</p>
      <button
        type="button"
        onClick={() => openFreshLink(getFreshUrl)}
        className="text-xs font-medium text-purple-600 hover:underline"
      >
        View full
      </button>
    </div>
  );
};

// Read only: documents are added or replaced from the add and edit patient forms
const PatientDocumentsView = ({ labId, patientId, billingId, showAadhaar, showPayment }: PatientDocumentsViewProps) => {
  const [identity, setIdentity] = useState<PregnancyIdentity | null>(null);
  const [payments, setPayments] = useState<PaymentDocument[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let stale = false;
    const load = async () => {
      setLoading(true);
      const [identityResult, paymentResult] = await Promise.allSettled([
        showAadhaar && patientId ? getPregnancyIdentity(labId, patientId) : Promise.resolve(null),
        showPayment && billingId ? getPaymentDocuments(labId, billingId) : Promise.resolve([]),
      ]);
      if (stale) return;
      setIdentity(identityResult.status === 'fulfilled' ? identityResult.value : null);
      setPayments(paymentResult.status === 'fulfilled' ? paymentResult.value : []);
      [identityResult, paymentResult].forEach((result) => {
        if (result.status === 'rejected') toast.error((result.reason as Error).message);
      });
      setLoading(false);
    };
    load();
    return () => {
      stale = true;
    };
  }, [labId, patientId, billingId, showAadhaar, showPayment]);

  if (loading) return <p className="text-sm text-gray-500 py-6 text-center">Loading documents...</p>;

  if (!identity && payments.length === 0) {
    return <p className="text-sm text-gray-500 py-6 text-center">No documents to show.</p>;
  }

  return (
    <div className="space-y-6">
      {identity && (
        <section>
          <h3 className="text-sm font-semibold text-gray-700">Aadhaar</h3>
          <p className="text-sm text-gray-800 mt-1 mb-2">Number: {identity.maskedAadhaar}</p>
          {identity.documentUrl ? (
            <div className="md:w-1/2">
              <DocumentCard
                fileName={identity.documentFileName ?? 'Aadhaar card'}
                url={identity.documentUrl}
                getFreshUrl={async () => (await getPregnancyIdentity(labId, patientId!))?.documentUrl}
              />
            </div>
          ) : (
            <p className="text-xs text-gray-500">Aadhaar card not uploaded.</p>
          )}
        </section>
      )}

      {payments.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-gray-700 mb-2">UPI Payment Screenshots</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {payments.map((payment) => (
              <DocumentCard
                key={payment.id}
                fileName={payment.fileName}
                url={payment.url}
                getFreshUrl={async () =>
                  (await getPaymentDocuments(labId, billingId!)).find((d) => d.id === payment.id)?.url}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default PatientDocumentsView;
