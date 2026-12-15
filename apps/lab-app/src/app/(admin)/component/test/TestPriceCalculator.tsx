'use client';
import { getTests } from '@/../services/testService';
import { useLabs } from '@/context/LabContext';
import { TestList } from '@/types/test/testlist';
import { Check, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import Loader from '@/app/(admin)/component/common/Loader';

const PAGE_SIZE = 100;

// What the customer actually pays for a test: the discounted price when one exists.
const effectivePrice = (t: TestList) =>
  typeof t.discountedPrice === 'number' && t.discountedPrice > 0 && t.discountedPrice < t.price
    ? t.discountedPrice
    : t.price;

// Round to 2 decimals (avoids float noise like 0.1 + 0.2).
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const formatINR = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default function TestPriceCalculator() {
  const { currentLab } = useLabs();
  const [tests, setTests] = useState<TestList[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent');
  const [discountInput, setDiscountInput] = useState('');

  useEffect(() => {
    if (!currentLab?.id) return;
    setLoading(true);
    setSelectedIds([]);
    getTests(String(currentLab.id))
      .then(data => setTests(Array.isArray(data) ? data : []))
      .catch(err => {
        toast.error(err instanceof Error ? err.message : 'Failed to load tests');
        setTests([]);
      })
      .finally(() => setLoading(false));
  }, [currentLab?.id]);

  const categories = useMemo(
    () => Array.from(new Set(tests.map(t => t.category).filter(Boolean))).sort(),
    [tests]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tests
      .filter(t => !category || t.category === category)
      .filter(
        t =>
          !term ||
          t.name?.toLowerCase().includes(term) ||
          t.testCode?.toLowerCase().includes(term) ||
          t.category?.toLowerCase().includes(term)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [tests, search, category]);

  useEffect(() => setVisibleCount(PAGE_SIZE), [search, category]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedTests = useMemo(
    () => selectedIds.map(id => tests.find(t => t.id === id)).filter((t): t is TestList => !!t),
    [selectedIds, tests]
  );
  const subtotal = round2(selectedTests.reduce((sum, t) => sum + effectivePrice(t), 0));
  const originalTotal = round2(selectedTests.reduce((sum, t) => sum + t.price, 0));
  const savings = round2(originalTotal - subtotal);

  // Extra discount typed in by the desk, as a % of the subtotal or a flat amount.
  // An invalid value (negative, >100%, or more than the subtotal) is flagged and NOT applied.
  const parsedDiscount = parseFloat(discountInput);
  const discountValue = Number.isFinite(parsedDiscount) ? parsedDiscount : 0;
  let discountError: string | null = null;
  if (discountInput !== '') {
    if (discountValue < 0) discountError = 'Discount cannot be negative.';
    else if (discountType === 'percent' && discountValue > 100) discountError = 'Discount cannot be more than 100%.';
    else if (discountType === 'amount' && discountValue > subtotal)
      discountError = `Discount cannot be more than the total amount (${formatINR(subtotal)}).`;
  }
  const rawDiscount = discountType === 'percent' ? (subtotal * discountValue) / 100 : discountValue;
  const extraDiscount = discountError ? 0 : round2(rawDiscount);
  const total = round2(subtotal - extraDiscount);

  // "Select all" works on the tests currently listed (the chosen category, narrowed by any search).
  const allFilteredSelected = filtered.length > 0 && filtered.every(t => selectedSet.has(t.id));
  const someFilteredSelected = filtered.some(t => selectedSet.has(t.id));
  const toggleAllFiltered = () =>
    setSelectedIds(prev => {
      const filteredIds = new Set(filtered.map(t => t.id));
      if (allFilteredSelected) return prev.filter(id => !filteredIds.has(id));
      const have = new Set(prev);
      return [...prev, ...filtered.filter(t => !have.has(t.id)).map(t => t.id)];
    });

  const toggle = (id: number) =>
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader type="progress" fullScreen={false} text="Loading tests..." />
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-5">
        <h2 className="text-2xl font-bold text-pneutral-900">Test List</h2>
        <p className="text-sm text-pneutral-500">
          Search tests to check prices. Tick the tests a customer asks about to see the total.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left: searchable list */}
        <div className="lg:col-span-2">
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pneutral-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by test name or code..."
                className="w-full rounded-lg border border-pneutral-200 bg-base-white py-2.5 pl-10 pr-9 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-secondary-500"
                autoFocus
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-pneutral-400 hover:text-pneutral-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="rounded-lg border border-pneutral-200 bg-base-white p-2.5 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-secondary-500"
            >
              <option value="">All categories</option>
              {categories.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <p className="mb-2 text-xs text-pneutral-500">
            Showing {Math.min(visibleCount, filtered.length)} of {filtered.length} tests
          </p>

          <div className="overflow-hidden rounded-xl border border-pneutral-100 bg-base-white shadow-sm">
            {filtered.length > 0 && (
              <label className="flex cursor-pointer items-center gap-3 border-b border-pneutral-100 bg-pneutral-50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  ref={el => {
                    if (el) el.indeterminate = !allFilteredSelected && someFilteredSelected;
                  }}
                  onChange={toggleAllFiltered}
                  className="h-5 w-5 flex-shrink-0 rounded border-pneutral-200 accent-secondary-600"
                />
                <span className="text-sm font-medium text-pneutral-900">
                  Select all{category ? ` in ${category}` : ''}{search.trim() ? ' (matching search)' : ''} ({filtered.length})
                </span>
              </label>
            )}
            {filtered.length === 0 ? (
              <div className="p-10 text-center text-pneutral-500">
                {tests.length === 0 ? 'No tests available.' : 'No tests match your search.'}
              </div>
            ) : (
              <ul className="max-h-[65vh] divide-y divide-pneutral-100 overflow-y-auto">
                {filtered.slice(0, visibleCount).map(t => {
                  const checked = selectedSet.has(t.id);
                  const price = effectivePrice(t);
                  return (
                    <li key={t.id}>
                      <label
                        className={`flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors ${
                          checked ? 'bg-secondary-50' : 'hover:bg-pneutral-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(t.id)}
                          className="h-5 w-5 flex-shrink-0 rounded border-pneutral-200 accent-secondary-600"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-pneutral-900">{t.name}</p>
                          <p className="truncate text-xs text-pneutral-500">
                            {t.category}
                            {t.testCode ? ` • ${t.testCode}` : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-success-700">{formatINR(price)}</p>
                          {price < t.price && (
                            <p className="text-xs text-pneutral-400 line-through">{formatINR(t.price)}</p>
                          )}
                        </div>
                      </label>
                    </li>
                  );
                })}
                {filtered.length > visibleCount && (
                  <li className="p-3 text-center">
                    <button
                      onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                      className="text-sm font-medium text-secondary-600 hover:text-secondary-800"
                    >
                      Show more
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        {/* Right: selection + total */}
        <aside className="lg:col-span-1">
          <div className="rounded-xl border border-pneutral-100 bg-base-white shadow-sm lg:sticky lg:top-4">
            <div className="flex items-center justify-between border-b border-pneutral-100 px-4 py-3">
              <h3 className="font-semibold text-pneutral-900">
                Selected tests{' '}
                <span className="ml-1 rounded-full bg-secondary-100 px-2 py-0.5 text-xs text-secondary-700">
                  {selectedTests.length}
                </span>
              </h3>
              {selectedTests.length > 0 && (
                <button
                  onClick={() => {
                    setSelectedIds([]);
                    setDiscountInput('');
                  }}
                  className="flex items-center gap-1 text-sm text-red-500 hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" /> Clear
                </button>
              )}
            </div>

            {selectedTests.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-pneutral-500">
                <Check className="h-8 w-8 text-pneutral-300" />
                No tests selected yet. Tick a test on the left to add it here.
              </div>
            ) : (
              <>
                <ul className="max-h-[40vh] divide-y divide-pneutral-100 overflow-y-auto">
                  {selectedTests.map(t => (
                    <li key={t.id} className="flex items-center gap-2 px-4 py-2.5">
                      <span className="min-w-0 flex-1 truncate text-sm text-pneutral-900">{t.name}</span>
                      <span className="text-sm font-medium text-pneutral-900">{formatINR(effectivePrice(t))}</span>
                      <button
                        onClick={() => toggle(t.id)}
                        aria-label={`Remove ${t.name}`}
                        className="text-pneutral-400 hover:text-red-500"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="space-y-1 border-t border-pneutral-100 bg-pneutral-50 px-4 py-4">
                  {savings > 0 && (
                    <div className="flex justify-between text-sm text-pneutral-500">
                      <span>Original price</span>
                      <span className="line-through">{formatINR(originalTotal)}</span>
                    </div>
                  )}
                  {savings > 0 && (
                    <div className="flex justify-between text-sm text-success-600">
                      <span>Discount</span>
                      <span>-{formatINR(savings)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 text-sm text-pneutral-500">
                    <span>Subtotal</span>
                    <span>{formatINR(subtotal)}</span>
                  </div>
                  <div className="flex items-center gap-2 py-2">
                    <span className="text-sm text-pneutral-900">Discount</span>
                    <div className="ml-auto flex overflow-hidden rounded-lg border border-pneutral-200 text-sm">
                      {(['percent', 'amount'] as const).map(type => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            if (type !== discountType) {
                              setDiscountType(type);
                              setDiscountInput('');
                            }
                          }}
                          className={`px-3 py-1.5 ${
                            discountType === type ? 'bg-secondary-600 text-pneutral-50' : 'bg-base-white text-pneutral-900'
                          }`}
                        >
                          {type === 'percent' ? '%' : '₹'}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      max={discountType === 'percent' ? 100 : undefined}
                      value={discountInput}
                      onChange={e => {
                        const v = e.target.value;
                        // allow only digits with at most 2 decimal places
                        if (v === '' || /^\d*\.?\d{0,2}$/.test(v)) setDiscountInput(v);
                      }}
                      placeholder="0"
                      aria-label="Discount"
                      aria-invalid={!!discountError}
                      className={`w-24 rounded-lg border px-2 py-1.5 text-right text-sm focus:border-transparent focus:outline-none focus:ring-2 ${
                        discountError
                          ? 'border-red-500 focus:ring-red-500'
                          : 'border-pneutral-200 focus:ring-secondary-500'
                      }`}
                    />
                  </div>
                  {discountError && (
                    <p role="alert" className="text-xs text-red-600">
                      {discountError}
                    </p>
                  )}
                  {extraDiscount > 0 && (
                    <div className="flex justify-between text-sm text-success-600">
                      <span>Discount applied</span>
                      <span>-{formatINR(extraDiscount)}</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold text-pneutral-900">Total</span>
                    <span className="text-2xl font-bold text-success-700">{formatINR(total)}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
