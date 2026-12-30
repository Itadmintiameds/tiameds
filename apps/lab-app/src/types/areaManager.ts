export interface AssignedLab {
  labId: number;
  name: string;
  city?: string | null;
  isActive?: boolean | null;
}

export interface AreaManager {
  id: number;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  city?: string | null;
  enabled: boolean;
  roles: string[];
  /** Only the labs that belong to the signed-in super admin. */
  labs: AssignedLab[];
}

export interface CreateAreaManagerPayload {
  username: string;
  password: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  city: string;
  address?: string;
  state?: string;
  zip?: string;
  country?: string;
  labIds: number[];
}
