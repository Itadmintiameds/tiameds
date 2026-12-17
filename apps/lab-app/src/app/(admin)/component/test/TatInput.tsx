'use client';

import React, { useState } from 'react';
import { FaClock } from 'react-icons/fa';
import { MAX_TAT_SECONDS, partsToSeconds, secondsToParts } from './tatFormat';

interface TatInputProps {
  /** TAT in seconds (undefined = no TAT). Only read for the initial value. */
  initialSeconds?: number;
  /** Called with the total seconds, or undefined when every box is empty. */
  onChange: (seconds: number | undefined) => void;
  idPrefix?: string;
}

const boxClass =
  'w-full rounded-lg border border-pneutral-200 py-2 text-center text-p3 focus:border-secondary-500 focus:outline-none focus:ring-1 focus:ring-secondary-500 bg-white';

/**
 * HH : MM : SS entry. Users type hours / minutes / seconds; the form only ever sees seconds.
 * Hours go up to 999 (the backend limit), minutes and seconds up to 59.
 */
const TatInput = ({ initialSeconds, onChange, idPrefix = 'tat' }: TatInputProps) => {
  const initial = initialSeconds !== undefined && initialSeconds !== null ? secondsToParts(initialSeconds) : null;
  const [hh, setHh] = useState(initial ? String(initial.hours) : '');
  const [mm, setMm] = useState(initial ? String(initial.minutes) : '');
  const [ss, setSs] = useState(initial ? String(initial.seconds) : '');

  const emit = (h: string, m: string, s: string) => {
    if (h === '' && m === '' && s === '') {
      onChange(undefined);
      return;
    }
    const total = partsToSeconds({ hours: Number(h) || 0, minutes: Number(m) || 0, seconds: Number(s) || 0 });
    onChange(Math.min(total, MAX_TAT_SECONDS));
  };

  // Digits only, capped to the field's maximum.
  const clean = (value: string, maxDigits: number, max: number) => {
    const digits = value.replace(/\D/g, '').slice(0, maxDigits);
    if (digits === '') return '';
    return String(Math.min(Number(digits), max));
  };

  const handle = (field: 'h' | 'm' | 's') => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (field === 'h') {
      const v = clean(e.target.value, 3, 999);
      setHh(v);
      emit(v, mm, ss);
    } else if (field === 'm') {
      const v = clean(e.target.value, 2, 59);
      setMm(v);
      emit(hh, v, ss);
    } else {
      const v = clean(e.target.value, 2, 59);
      setSs(v);
      emit(hh, mm, v);
    }
  };

  const labelClass = 'mt-1 block text-center text-p2 text-pneutral-500';

  return (
    <div className="flex items-start gap-2">
      <FaClock className="mt-3 text-pneutral-400" size={14} />
      <div className="flex-1">
        <input
          id={`${idPrefix}-hours`}
          type="text"
          inputMode="numeric"
          value={hh}
          onChange={handle('h')}
          className={boxClass}
          placeholder="00"
          aria-label="TAT hours"
        />
        <span className={labelClass}>Hours</span>
      </div>
      <span className="mt-2 text-pneutral-500">:</span>
      <div className="flex-1">
        <input
          id={`${idPrefix}-minutes`}
          type="text"
          inputMode="numeric"
          value={mm}
          onChange={handle('m')}
          className={boxClass}
          placeholder="00"
          aria-label="TAT minutes"
        />
        <span className={labelClass}>Minutes</span>
      </div>
      <span className="mt-2 text-pneutral-500">:</span>
      <div className="flex-1">
        <input
          id={`${idPrefix}-seconds`}
          type="text"
          inputMode="numeric"
          value={ss}
          onChange={handle('s')}
          className={boxClass}
          placeholder="00"
          aria-label="TAT seconds"
        />
        <span className={labelClass}>Seconds</span>
      </div>
    </div>
  );
};

export default TatInput;
