"use client";

import { createContext, useContext } from "react";
import type { AppNotification } from "./notificationTypes";

interface NotificationContextValue {
  /** Every notification (read and unread) of the current user, as built by useNotificationCenter. */
  notifications: AppNotification[];
  /** Opens the same pop-up the bell opens for a notification. */
  onSelect: (notification: AppNotification) => void;
}

const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  onSelect: () => undefined,
});

export const NotificationProvider = NotificationContext.Provider;

export const useNotificationContext = () => useContext(NotificationContext);
