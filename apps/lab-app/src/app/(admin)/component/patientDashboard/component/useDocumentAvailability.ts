import { getPaymentDocuments, getPregnancyIdentity } from '@/../services/patientDocumentServices';
import { Patient } from '@/types/patient/patient';
import { useEffect, useRef, useState } from 'react';

export interface DocumentAvailability {
  aadhaar: boolean;
  payment: boolean;
}

// Screenshots can only be attached to UPI payments, so other bills need no lookup
const hasUpiPayment = (patient: Patient) => {
  const billing = patient.visit?.billing;
  return [billing, ...(billing?.transactions ?? [])].some((entry) => {
    if (!entry) return false;
    const method = 'paymentMethod' in entry ? entry.paymentMethod : (entry as { payment_method?: string }).payment_method;
    return !!method?.toUpperCase().includes('UPI') || Number(entry.upi_amount ?? 0) > 0;
  });
};

/**
 * Which visits have documents, keyed by visit id. The visit list does not say, so each row is looked up.
 * Positive answers are remembered because the backend audit-logs every Aadhaar lookup that finds a record.
 */
export const useDocumentAvailability = (
  labId: number | undefined,
  patients: Patient[],
  enabled: boolean,
  refreshKey: unknown,
) => {
  const [availability, setAvailability] = useState<Record<number, DocumentAvailability>>({});
  const found = useRef(new Set<string>());

  useEffect(() => {
    if (!labId || !enabled) return;
    let stale = false;

    const exists = async (key: string, lookup: () => Promise<boolean>) => {
      if (found.current.has(key)) return true;
      try {
        const result = await lookup();
        if (result) found.current.add(key);
        return result;
      } catch {
        // No icon if the check fails; it is retried the next time the list loads
        return false;
      }
    };

    patients.forEach(async (patient) => {
      const patientId = patient?.id;
      const visitId = patient?.visit?.visitId;
      const billingId = patient?.visit?.billing?.billingId;
      if (!visitId) return;

      const [aadhaar, payment] = await Promise.all([
        // Aadhaar details are never stored for male patients
        patientId && patient.gender?.toLowerCase() !== 'male'
          ? exists(`${labId}:patient:${patientId}`, async () => !!(await getPregnancyIdentity(labId, patientId)))
          : false,
        billingId && hasUpiPayment(patient)
          ? exists(`${labId}:bill:${billingId}`, async () => (await getPaymentDocuments(labId, billingId)).length > 0)
          : false,
      ]);

      if (!stale) setAvailability((current) => ({ ...current, [visitId]: { aadhaar, payment } }));
    });

    return () => {
      stale = true;
    };
  }, [labId, patients, enabled, refreshKey]);

  return availability;
};
