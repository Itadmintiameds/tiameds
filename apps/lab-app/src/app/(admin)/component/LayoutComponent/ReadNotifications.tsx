"use client";

import { FiBell, FiChevronDown, FiChevronUp } from "react-icons/fi";
import NewCommonTable, { type Column } from "../../dashboard/newcommoncomponent/NewCommonTable";
import { timeAgo, typeStyles } from "./NotificationBell";
import { useNotificationContext } from "./NotificationContext";
import type { AppNotification, NotificationType } from "./notificationTypes";

const NOTIFICATIONS_PER_PAGE = 8;

const TYPE_LABELS: Record<NotificationType, string> = {
  info: "Info",
  warning: "Warning",
  alert: "Alert",
  approval: "Request",
  approved: "Approved",
  rejected: "Rejected",
};

// Colours of the Type label. Note: in this palette `warning-*` is red and `danger-*` is yellow.
const DEFAULT_TYPE_STYLE = "bg-secondary-50 text-secondary-800";
const TYPE_LABEL_STYLES: Partial<Record<NotificationType, string>> = {
  rejected: "bg-warning-50 text-warning-600",
  approved: "bg-success-50 text-success-800",
  alert: "bg-danger-50 text-danger-900",
};

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const notificationColumns = (onView: (n: AppNotification) => void): Column<AppNotification>[] => [
  {
    header: "Notification",
    accessor: "title",
    render: (n) => (
      <div className="flex items-start gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${typeStyles[n.type].bg}`}>
          {typeStyles[n.type].icon}
        </span>
        <span className="min-w-0 text-p3 font-semibold text-pneutral-900 wrap-break-word">{n.title}</span>
      </div>
    ),
  },
  {
    header: "Type",
    accessor: "type",
    render: (n) => (
      <span className={`rounded-full px-2.5 py-0.5 font-heading text-label-l2 ${TYPE_LABEL_STYLES[n.type] ?? DEFAULT_TYPE_STYLE}`}>
        {TYPE_LABELS[n.type]}
      </span>
    ),
  },
  {
    header: "Message",
    accessor: "message",
    render: (n) => <p className="max-w-md whitespace-pre-line text-p3 text-pneutral-700 wrap-break-word">{n.message}</p>,
  },
  {
    header: "Date",
    accessor: "createdAt",
    render: (n) => (
      <div className="whitespace-nowrap">
        <p className="text-p3 text-pneutral-900">{formatDateTime(n.createdAt)}</p>
        <p className="text-p2 text-pneutral-400">{timeAgo(n.createdAt)}</p>
      </div>
    ),
  },
  {
    header: "Action",
    accessor: "id",
    align: "center",
    render: (n) =>
      n.alertId !== undefined || n.requestId !== undefined ? (
        <button
          type="button"
          onClick={() => onView(n)}
          className="inline-flex h-9 items-center whitespace-nowrap rounded-full border border-secondary-600 px-4 font-heading text-p3 text-secondary-700 transition-colors hover:bg-secondary-100"
        >
          View details
        </button>
      ) : (
        <span className="text-pneutral-400">—</span>
      ),
  },
];

/** Notifications that were already read (they leave the bell), newest first. */
export const useReadNotifications = () => {
  const { notifications, onSelect } = useNotificationContext();
  const readNotifications = notifications
    .filter((n) => n.read)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { readNotifications, onSelect };
};

export const ReadNotificationsToggle = ({ open, onClick }: { open: boolean; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={open}
    className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-secondary-600 px-4 font-heading text-p3 text-pneutral-50 transition-colors hover:bg-secondary-700"
  >
    <FiBell className="h-4 w-4" />
    {open ? "Hide Notifications" : "View All Notification"}
    {open ? <FiChevronUp className="h-4 w-4" /> : <FiChevronDown className="h-4 w-4" />}
  </button>
);

export const ReadNotificationsTable = () => {
  const { readNotifications, onSelect } = useReadNotifications();

  if (readNotifications.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-pneutral-200 px-4 py-8 text-center text-p3 text-pneutral-500">
        No read notifications yet
      </div>
    );
  }

  return (
    <NewCommonTable<AppNotification>
      columns={notificationColumns(onSelect)}
      data={readNotifications}
      pageSize={NOTIFICATIONS_PER_PAGE}
    />
  );
};
