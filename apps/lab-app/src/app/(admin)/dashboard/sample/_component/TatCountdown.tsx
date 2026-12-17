"use client";

import React, { useSyncExternalStore } from "react";
import { Flag } from "lucide-react";

// One shared 1s ticker for every countdown on the page (instead of one interval per cell).
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let currentSecond = Math.floor(Date.now() / 1000);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(() => {
      currentSecond = Math.floor(Date.now() / 1000);
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
};
const getSnapshot = () => currentSecond;
// Server render has no clock tick; the real value is picked up on hydration.
const getServerSnapshot = () => 0;

const pad = (n: number) => String(n).padStart(2, "0");
const formatDuration = (totalSeconds: number) => {
  const s = Math.abs(totalSeconds);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

interface TatCountdownProps {
  /** The test's TAT in seconds. */
  tatSeconds: number;
  /** When the clock started (sample collection time). Without it the TAT is shown static. */
  startedAt?: string | null;
  /** Shown in the hover tooltip. */
  testName?: string;
}

/**
 * Counts down from the test's TAT, starting at `startedAt`.
 * It never stops: past zero it goes red and keeps decreasing as a negative time.
 * (The red flag next to the test name is <TatOverdueFlag />.)
 */
const TatCountdown: React.FC<TatCountdownProps> = ({ tatSeconds, startedAt, testName }) => {
  const nowSec = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const startMs = startedAt ? new Date(startedAt).getTime() : NaN;

  // No start time to count from: just show the TAT itself.
  if (Number.isNaN(startMs)) {
    return <span className="font-mono text-p2 text-pneutral-600">{formatDuration(tatSeconds)}</span>;
  }

  const remaining = Math.floor(startMs / 1000) + tatSeconds - (nowSec || Math.floor(Date.now() / 1000));
  const overdue = remaining < 0;
  // Warn when under 10% of the TAT (at least 5 minutes' worth) remains.
  const warning = !overdue && remaining <= Math.max(tatSeconds * 0.1, 300);

  const tone = overdue
    ? "bg-warning-100 text-warning-600" // this theme's "warning" scale is the red one
    : warning
      ? "bg-danger-100 text-danger-800" // and its "danger" scale is the yellow/amber one
      : "bg-success-50 text-success-700";

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-p2 font-medium ${tone}`}
      title={
        overdue
          ? `${testName ? `${testName}: ` : ""}TAT exceeded`
          : `${testName ? `${testName}: ` : ""}Time left to report`
      }
    >
      {/* Past zero the clock keeps decreasing, shown as a negative time (-00:00:01, -00:00:02, ...) */}
      {overdue ? "-" : ""}
      {formatDuration(remaining)}
    </span>
  );
};

interface TatOverdueFlagProps {
  /** The test's TAT in seconds; nothing is shown when it has none. */
  tatSeconds?: number;
  startedAt?: string | null;
}

/** Red flag shown next to a test's name once its TAT has run out. Renders nothing otherwise. */
export const TatOverdueFlag: React.FC<TatOverdueFlagProps> = ({ tatSeconds, startedAt }) => {
  const nowSec = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const startMs = startedAt ? new Date(startedAt).getTime() : NaN;
  if (typeof tatSeconds !== "number" || Number.isNaN(startMs)) return null;

  const remaining = Math.floor(startMs / 1000) + tatSeconds - (nowSec || Math.floor(Date.now() / 1000));
  if (remaining >= 0) return null;

  return (
    <span title="TAT exceeded" className="inline-flex shrink-0">
      <Flag size={16} className="fill-warning-500 text-warning-500" aria-label="TAT exceeded" />
    </span>
  );
};

export default TatCountdown;
