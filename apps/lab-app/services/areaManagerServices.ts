import api from '@/utils/api';
import { AreaManager, CreateAreaManagerPayload } from '@/types/areaManager';

const BASE_URL = 'lab-super-admin/area-managers';

type ApiResponse<T> = { data: T; message: string; status: string };

const request = async <T>(call: Promise<{ data: ApiResponse<T> }>, fallback: string): Promise<T> => {
  try {
    const response = await call;
    return response.data.data;
  } catch (error: unknown) {
    const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
    throw new Error(message || fallback);
  }
};

export const getAreaManagers = () =>
  request<AreaManager[]>(api.get(BASE_URL), 'Could not load area managers.');

export const createAreaManager = (payload: CreateAreaManagerPayload) =>
  request<AreaManager>(api.post(BASE_URL, payload), 'Could not create the area manager.');

/** `labIds` is the complete list the area manager should have afterwards, not a delta. */
export const updateAreaManagerLabs = (userId: number, labIds: number[]) =>
  request<AreaManager>(api.put(`${BASE_URL}/${userId}/labs`, { labIds }), 'Could not update the assigned labs.');

export const setAreaManagerStatus = (userId: number, enabled: boolean) =>
  request<AreaManager>(api.put(`${BASE_URL}/${userId}/status`, { enabled }), 'Could not update the status.');
