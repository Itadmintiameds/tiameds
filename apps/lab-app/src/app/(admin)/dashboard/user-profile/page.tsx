'use client';

import { useEffect, useRef, useState } from 'react';
import type { IconType } from 'react-icons';
import { FaCalendarAlt, FaCity, FaEnvelope, FaIdBadge, FaPhoneAlt, FaShieldAlt, FaUserAlt } from 'react-icons/fa';
import { FiBell } from 'react-icons/fi';
import useAuthStore from '@/context/userStore';
import { getRoleLabel } from '@/utils/roleLabels';
import Loader from '../../component/common/Loader';
import Unauthorised from '../../component/Unauthorised';
import {
    ReadNotificationsTable,
    ReadNotificationsToggle,
    useReadNotifications,
} from '../../component/LayoutComponent/ReadNotifications';
import { PROFILE_ROLES as ALLOWED_ROLES } from '../../component/LayoutComponent/notificationTypes';

const isEmpty =(value?: string | number | null) => value === null || value === undefined || value === '';

const formatDate = (value?: string | null) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const InfoCard = ({
    icon: Icon,
    label,
    value,
    children,
}: {
    icon: IconType;
    label: string;
    value?: string | number | null;
    children?: React.ReactNode;
}) => (
    <div className="flex items-start gap-4 rounded-lg border border-pneutral-100 bg-base-white p-4 transition-colors hover:border-secondary-100 hover:bg-secondary-50">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary-100 text-secondary-700">
            <Icon className="h-4 w-4" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
            <span className="font-heading text-label-l2 text-pneutral-500">{label}</span>
            {children ?? (
                <span className={`text-p3 wrap-break-word ${isEmpty(value) ? 'text-pneutral-400' : 'text-pneutral-900'}`}>
                    {isEmpty(value) ? 'Not provided' : String(value)}
                </span>
            )}
        </div>
    </div>
);

const RoleBadges = ({ roles }: { roles: string[] }) => (
    <div className="flex flex-wrap gap-2">
        {roles.map(role => (
            <span
                key={role}
                className="rounded-full bg-secondary-100 px-3 py-1 font-heading text-label-l2 text-secondary-800"
            >
                {getRoleLabel(role)}
            </span>
        ))}
    </div>
);

const SectionHeader = ({
    icon: Icon,
    title,
    subtitle,
    action,
}: {
    icon: IconType;
    title: string;
    subtitle?: string;
    action?: React.ReactNode;
}) => (
    <div className="mb-5 flex flex-col gap-3 border-b border-pneutral-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary-100 text-secondary-700">
                <Icon className="h-5 w-5" />
            </span>
            <div>
                <h2 className="font-heading text-h6 text-pneutral-900">{title}</h2>
                {subtitle && <p className="text-p2 text-pneutral-500">{subtitle}</p>}
            </div>
        </div>
        {action}
    </div>
);

const UserProfilePage = () => {
    const { user, isLoading } = useAuthStore();
    const { readNotifications } = useReadNotifications();
    const [showNotifications, setShowNotifications] = useState(false);
    const notificationsRef = useRef<HTMLElement>(null);

    // Bring the freshly opened list into view
    useEffect(() => {
        if (showNotifications) notificationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [showNotifications]);

    if (isLoading && !user) return <Loader />;
    if (!user) return null;

    const roles = user.roles || [];

    // Super Admin has Profile under Settings; this page is for the other roles only
    if (!roles.some(role => ALLOWED_ROLES.includes(role))) {
        return (
            <div className="w-full p-6 mt-4 border-2 border-gray-300 rounded-lg">
                <Unauthorised
                    username={user.username || ''}
                    currentRoles={roles}
                    notallowedRoles={['SUPERADMIN']}
                    allowedRoles={ALLOWED_ROLES}
                />
            </div>
        );
    }

    const initials = `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() || 'U';
    const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');
    // Only show a status when the backend told us one
    const isActive = user.enabled;

    return (
        <div className="w-full p-4 bg-secondary-50 min-h-screen">
            <div className="mx-auto flex w-full flex-col gap-4">
                {/* Page title; the button at the far right opens the read notifications */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div>
                        <h1 className="font-heading text-h5 text-pneutral-900">User Profile</h1>
                        <p className="text-p3 text-pneutral-500">Your account details and notification history.</p>
                    </div>
                    <ReadNotificationsToggle open={showNotifications} onClick={() => setShowNotifications(v => !v)} />
                </div>

                {/* Identity card: avatar, name, roles, status, account dates */}
                <section className="overflow-hidden rounded-lg bg-base-white shadow-xsm">
                    <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
                        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-secondary-600 font-heading text-h4 text-pneutral-50">
                            {initials}
                        </div>
                        <div className="min-w-0 flex-1">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-50 px-2.5 py-0.5 text-p2 text-secondary-800">
                                <FaUserAlt className="h-3 w-3" /> @{user.username}
                            </span>
                            <h2 className="mt-1 font-heading text-h5 text-pneutral-900 wrap-break-word">{fullName}</h2>
                            <div className="mt-2">
                                <RoleBadges roles={roles} />
                            </div>
                        </div>
                        {typeof isActive === 'boolean' && (
                            <span
                                className={`inline-flex w-fit items-center gap-2 self-start rounded-full px-3 py-1 font-heading text-label-l2 ${
                                    isActive ? 'bg-success-50 text-success-900' : 'bg-warning-100 text-warning-700'
                                }`}
                            >
                                <span className={`h-2 w-2 rounded-full ${isActive ? 'bg-success-900' : 'bg-warning-700'}`} />
                                {isActive ? 'Active' : 'Inactive'}
                            </span>
                        )}
                    </div>
                    <div className="grid grid-cols-1 divide-y divide-pneutral-100 border-t border-pneutral-100 bg-secondary-50 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                        <div className="flex items-center gap-3 px-6 py-3">
                            <FaCalendarAlt className="h-4 w-4 text-secondary-700" />
                            <span className="text-p2 text-pneutral-500">Member since</span>
                            <span className="font-heading text-p3 text-pneutral-900">{formatDate(user.createdAt)}</span>
                        </div>
                        <div className="flex items-center gap-3 px-6 py-3">
                            <FaCalendarAlt className="h-4 w-4 text-secondary-700" />
                            <span className="text-p2 text-pneutral-500">Last updated</span>
                            <span className="font-heading text-p3 text-pneutral-900">{formatDate(user.updatedAt)}</span>
                        </div>
                    </div>
                </section>

                {/* Details: the same fields collected when the user was added */}
                <section className="rounded-lg bg-base-white p-6 shadow-xsm">
                    <SectionHeader icon={FaIdBadge} title="User Details" subtitle="Information added when your account was created." />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <InfoCard icon={FaIdBadge} label="Username" value={user.username} />
                        <InfoCard icon={FaUserAlt} label="Name" value={fullName} />
                        <InfoCard icon={FaEnvelope} label="Email" value={user.email} />
                        <InfoCard icon={FaPhoneAlt} label="Phone" value={user.phone} />
                        <InfoCard icon={FaCity} label="City" value={user.city} />
                        <InfoCard icon={FaShieldAlt} label="Roles">
                            <RoleBadges roles={roles} />
                        </InfoCard>
                    </div>
                </section>

                {/* Notification history: the bell only shows unread ones, read ones are kept here.
                    Opens below the details so nothing above it moves. */}
                {showNotifications && (
                    <section ref={notificationsRef} className="scroll-mt-4 rounded-lg bg-base-white p-6 shadow-xsm">
                        <SectionHeader
                            icon={FiBell}
                            title="Read Notifications"
                            subtitle={`Notifications you have already read${readNotifications.length ? ` (${readNotifications.length})` : ''}.`}
                        />
                        <ReadNotificationsTable />
                    </section>
                )}
            </div>
        </div>
    );
};

export default UserProfilePage;
