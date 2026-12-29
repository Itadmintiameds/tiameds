import api from '@/utils/api';

// The shared api client defaults to JSON, which would serialise FormData; force multipart for uploads.
const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

// Surface the backend's own message (invalid number, file too large, duplicate file, ...)
const toError = (error: unknown, fallback: string) => {
    const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
    return new Error(message || fallback);
};

const toFileForm = (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return formData;
};

// Must be saved before the Aadhaar document can be uploaded
export const savePregnancyAadhaar = async (labId: number, patientId: number, aadhaarNumber: string) => {
    try {
        await api.put(`/lab/${labId}/patient/${patientId}/pregnancy-identity`, { aadhaarNumber });
    } catch (error: unknown) {
        throw toError(error, 'Could not save the Aadhaar number.');
    }
};

export const uploadAadhaarDocument = async (labId: number, patientId: number, file: File) => {
    try {
        await api.put(`/lab/${labId}/patient/${patientId}/pregnancy-identity/document`, toFileForm(file), multipart);
    } catch (error: unknown) {
        throw toError(error, 'Could not upload the Aadhaar document.');
    }
};

export const uploadPaymentScreenshot = async (labId: number, billingId: number, file: File) => {
    try {
        await api.post(`/lab/${labId}/billing/${billingId}/payment-documents`, toFileForm(file), multipart);
    } catch (error: unknown) {
        throw toError(error, 'Could not upload the payment screenshot.');
    }
};

export interface PregnancyIdentity {
    maskedAadhaar: string;
    documentFileName: string | null;
    documentUrl: string | null;
}

export interface PaymentDocument {
    id: number;
    fileName: string;
    url: string;
}

// null when the patient has no Aadhaar details
export const getPregnancyIdentity = async (labId: number, patientId: number): Promise<PregnancyIdentity | null> => {
    try {
        const response = await api.get(`/lab/${labId}/patient/${patientId}/pregnancy-identity`);
        return response.data.data ?? null;
    } catch (error: unknown) {
        throw toError(error, 'Could not load the Aadhaar details.');
    }
};

export const getPaymentDocuments = async (labId: number, billingId: number): Promise<PaymentDocument[]> => {
    try {
        const response = await api.get(`/lab/${labId}/billing/${billingId}/payment-documents`);
        return response.data.data ?? [];
    } catch (error: unknown) {
        throw toError(error, 'Could not load the payment screenshots.');
    }
};
