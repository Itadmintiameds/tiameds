// TAT (turn around time) is stored by the backend as a whole number of seconds
// (`turnAroundSeconds`, 0..3599999). Users only ever see / type HH:MM:SS.

/** 999:59:59 -- the largest value the backend accepts. */
export const MAX_TAT_SECONDS = 3599999;

const pad2 = (n: number) => String(n).padStart(2, '0');

export interface TatParts {
  hours: number;
  minutes: number;
  seconds: number;
}

export const secondsToParts = (totalSeconds: number): TatParts => ({
  hours: Math.floor(totalSeconds / 3600),
  minutes: Math.floor((totalSeconds % 3600) / 60),
  seconds: totalSeconds % 60,
});

export const partsToSeconds = ({ hours, minutes, seconds }: TatParts): number =>
  hours * 3600 + minutes * 60 + seconds;

/** 150804 -> "41:53:24". Empty / invalid -> "". */
export const formatTatSeconds = (totalSeconds?: number | null): string => {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '';
  }
  const { hours, minutes, seconds } = secondsToParts(Math.floor(totalSeconds));
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
};
