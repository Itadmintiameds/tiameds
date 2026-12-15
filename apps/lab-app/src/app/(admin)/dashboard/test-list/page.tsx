'use client';

import TestPriceCalculator from '@/app/(admin)/component/test/TestPriceCalculator';
import Unauthorised from '@/app/(admin)/component/Unauthorised';
import useAuthStore from '@/context/userStore';

// Keep in sync with the "Test Price List" entry in Navigation.tsx.
const ALLOWED_ROLES = ['SUPERADMIN', 'ADMIN', 'TECHNICIAN', 'DESKROLE'];

const Page = () => {
  const { user } = useAuthStore();
  const roles = user?.roles || [];

  if (!roles.some(r => ALLOWED_ROLES.includes(r))) {
    return (
      <div className="mt-4 w-full rounded-lg border-2 border-gray-300 p-6">
        <Unauthorised
          username={user?.username || ''}
          currentRoles={roles}
          notallowedRoles={roles}
          allowedRoles={ALLOWED_ROLES}
        />
      </div>
    );
  }

  return (
    <div className="w-full bg-secondary-50 p-4">
      <TestPriceCalculator />
    </div>
  );
};

export default Page;
