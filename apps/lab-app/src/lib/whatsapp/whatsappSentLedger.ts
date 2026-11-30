// Remembers which documents of a visit were already delivered on WhatsApp, so the same bill / report is
// never sent twice no matter how many triggers (payment, registration, report save, retries) fire.
// Stored per browser (localStorage); every access is guarded because storage can be blocked or empty.

const STORAGE_KEY = 'tiameds.whatsapp.sent.v1';
const MAX_VISITS = 300;

type Ledger = Record<string, string[]>;

export const BILL_KEY = 'bill';
export const reportKey = (reportId: number | string) => `report:${reportId}`;

const read = (): Ledger => {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? (parsed as Ledger) : {};
    } catch {
        return {};
    }
};

const write = (ledger: Ledger) => {
    try {
        const visitIds = Object.keys(ledger);
        // object keys keep insertion order, so the oldest visits are dropped first
        visitIds.slice(0, Math.max(0, visitIds.length - MAX_VISITS)).forEach((id) => delete ledger[id]);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
    } catch {
        /* storage unavailable: the ledger just won't persist */
    }
};

export const wasSent = (labId: number, visitId: number, key: string): boolean =>
    (read()[`${labId}:${visitId}`] ?? []).includes(key);

export const markSent = (labId: number, visitId: number, key: string): void => {
    const ledger = read();
    const id = `${labId}:${visitId}`;
    const keys = ledger[id] ?? [];
    if (!keys.includes(key)) keys.push(key);
    delete ledger[id]; // re-insert so recently used visits sit at the end
    ledger[id] = keys;
    write(ledger);
};
