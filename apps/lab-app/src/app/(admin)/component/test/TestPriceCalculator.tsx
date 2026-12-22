'use client';
import { getTests } from '@/../services/testService';
import { getPackage } from '@/../services/packageServices';
import { Package } from '@/types/package/package';
import { useLabs } from '@/context/LabContext';
import { TestList } from '@/types/test/testlist';
import { Check, ChevronDown, ChevronUp, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import Loader from '@/app/(admin)/component/common/Loader';

const PAGE_SIZE = 100;

// One row in the calculator: either a single test or a health package.
// `key` is prefixed with the kind because test and package ids can overlap.
type PriceItem = {
  key: string;
  kind: 'test' | 'package';
  name: string;
  code?: string;
  category: string; // packages use the fixed label "Package"
  subtitle?: string;
  discountPercent?: number; // packages only
  includedTests?: { name: string; price: number }[]; // packages only
  price: number; // original (undiscounted) price
  effective: number; // what the customer pays
};

type KindFilter = 'all' | 'test' | 'package';
const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'test', label: 'Tests' },
  { value: 'package', label: 'Packages' },
];

// What the customer actually pays for a test: the discounted price when one exists.
const effectivePrice = (t: TestList) =>
  typeof t.discountedPrice === 'number' && t.discountedPrice > 0 && t.discountedPrice < t.price
    ? t.discountedPrice
    : t.price;

// Round to 2 decimals (avoids float noise like 0.1 + 0.2).
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const formatINR = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const testToItem = (t: TestList): PriceItem => ({
  key: `test-${t.id}`,
  kind: 'test',
  name: t.name,
  code: t.testCode,
  category: t.category,
  price: t.price,
  effective: effectivePrice(t),
});

// Package `price` is already the discounted price (sum of its tests minus `discount` %).
// The "original" price is the sum of its tests' prices, or backed out from the discount.
const packageToItem = (p: Package): PriceItem => {
  const testsTotal = (p.tests ?? []).reduce((sum, t) => sum + (Number(t.price) || 0), 0);
  const effective = Number(p.price) || 0;
  const discount = Number(p.discount) || 0;
  const original =
    testsTotal > effective
      ? testsTotal
      : discount > 0 && discount < 100
        ? round2(effective / (1 - discount / 100))
        : effective;
  const count = p.tests?.length ?? p.testIds?.length ?? 0;
  return {
    key: `package-${p.id}`,
    kind: 'package',
    name: p.packageName,
    category: 'Package',
    subtitle: count ? `${count} test${count === 1 ? '' : 's'}` : undefined,
    includedTests: (p.tests ?? []).map(t => ({ name: t.name, price: Number(t.price) || 0 })),
    price: original,
    effective,
    discountPercent: discount > 0 ? discount : undefined,
  };
};

export default function TestPriceCalculator() {
  const { currentLab } = useLabs();
  const [items, setItems] = useState<PriceItem[]>([]);
  const [kind, setKind] = useState<KindFilter>('all');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (key: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent');
  const [discountInput, setDiscountInput] = useState('');

  useEffect(() => {
    if (!currentLab?.id) return;
    setLoading(true);
    setSelectedKeys([]);
    // Tests and packages load independently: one failing must not hide the other.
    Promise.allSettled([getTests(String(currentLab.id)), getPackage(currentLab.id)])
      .then(([testsRes, packagesRes]) => {
        const next: PriceItem[] = [];
        if (testsRes.status === 'fulfilled') {
          if (Array.isArray(testsRes.value)) next.push(...(testsRes.value as TestList[]).map(testToItem));
        } else {
          toast.error(testsRes.reason instanceof Error ? testsRes.reason.message : 'Failed to load tests');
        }
        if (packagesRes.status === 'fulfilled') {
          const list = packagesRes.value?.data;
          if (Array.isArray(list)) next.push(...(list as Package[]).map(packageToItem));
        } else {
          toast.error('Failed to load packages');
        }
        setItems(next);
      })
      .finally(() => setLoading(false));
  }, [currentLab?.id]);

  const categories = useMemo(
    () => Array.from(new Set(items.filter(i => i.kind === 'test').map(i => i.category).filter(Boolean))).sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items
      .filter(i => kind === 'all' || i.kind === kind)
      // A chosen test category only applies to tests, so packages are hidden while one is picked.
      .filter(i => !category || i.category === category)
      .filter(
        i =>
          !term ||
          i.name?.toLowerCase().includes(term) ||
          i.code?.toLowerCase().includes(term) ||
          i.category?.toLowerCase().includes(term)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items, search, category, kind]);

  useEffect(() => setVisibleCount(PAGE_SIZE), [search, category, kind]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const selectedTests = useMemo(
    () => selectedKeys.map(k => items.find(i => i.key === k)).filter((i): i is PriceItem => !!i),
    [selectedKeys, items]
  );
  const subtotal = round2(selectedTests.reduce((sum, t) => sum + t.effective, 0));
  const testSavings = round2(
    selectedTests.filter(t => t.kind === 'test').reduce((sum, t) => sum + (t.price - t.effective), 0)
  );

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
  const allFilteredSelected = filtered.length > 0 && filtered.every(t => selectedSet.has(t.key));
  const someFilteredSelected = filtered.some(t => selectedSet.has(t.key));
  const toggleAllFiltered = () =>
    setSelectedKeys(prev => {
      const filteredKeys = new Set(filtered.map(t => t.key));
      if (allFilteredSelected) return prev.filter(k => !filteredKeys.has(k));
      const have = new Set(prev);
      return [...prev, ...filtered.filter(t => !have.has(t.key)).map(t => t.key)];
    });

  const toggle = (key: string) =>
    setSelectedKeys(prev => (prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]));

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader type="progress" fullScreen={false} text="Loading tests & packages..." />
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-5">
        <h2 className="text-2xl font-bold text-pneutral-900">Test &amp; Package Price List</h2>
        <p className="text-sm text-pneutral-500">
          Search tests and packages to check prices. Tick what a customer asks about to see the total.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left: searchable list */}
        <div className="lg:col-span-2">
          <div className="mb-3 inline-flex overflow-hidden rounded-lg border border-pneutral-200 text-sm">
            {KIND_OPTIONS.map(o => (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  setKind(o.value);
                  if (o.value === 'package') setCategory('');
                }}
                className={`px-4 py-1.5 ${
                  kind === o.value ? 'bg-secondary-600 text-pneutral-50' : 'bg-base-white text-pneutral-900'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pneutral-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by test/package name or code..."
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
              disabled={kind === 'package'}
              className="rounded-lg disabled:opacity-50 border border-pneutral-200 bg-base-white p-2.5 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-secondary-500"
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
            Showing {Math.min(visibleCount, filtered.length)} of {filtered.length}{' '}
            {kind === 'test' ? 'tests' : kind === 'package' ? 'packages' : 'tests & packages'}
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
                {items.length === 0 ? 'No tests or packages available.' : 'No results match your search.'}
              </div>
            ) : (
              <ul className="max-h-[65vh] divide-y divide-pneutral-100 overflow-y-auto">
                {filtered.slice(0, visibleCount).map(t => {
                  const checked = selectedSet.has(t.key);
                  const price = t.effective;
                  return (
                    <li key={t.key}>
                      <label
                        className={`flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors ${
                          checked ? 'bg-secondary-50' : 'hover:bg-pneutral-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(t.key)}
                          className="h-5 w-5 flex-shrink-0 rounded border-pneutral-200 accent-secondary-600"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 truncate font-medium text-pneutral-900">
                            <span className="truncate">{t.name}</span>
                            {t.kind === 'package' && (
                              <span className="flex-shrink-0 rounded-full bg-secondary-100 px-2 py-0.5 text-[11px] font-medium text-secondary-700">
                                Package
                              </span>
                            )}
                          </p>
                          <p className="truncate text-xs text-pneutral-500">
                            {t.kind === 'package' ? t.subtitle ?? '' : t.category}
                            {t.code ? ` • ${t.code}` : ''}
                          </p>
                          {t.kind === 'package' && !!t.includedTests?.length && (
                            <button
                              type="button"
                              onClick={e => {
                                e.preventDefault();
                                toggleExpanded(t.key);
                              }}
                              className="mt-0.5 flex items-center gap-1 text-xs font-medium text-secondary-600 hover:text-secondary-800"
                            >
                              {expanded.has(t.key) ? 'Hide tests' : 'View tests'}
                              {expanded.has(t.key) ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>
                          )}
                          {t.kind === 'package' && expanded.has(t.key) && (
                            <ul className="mt-1 space-y-0.5 border-l-2 border-secondary-100 pl-3">
                              {t.includedTests?.map((it, i) => (
                                <li key={i} className="flex justify-between gap-3 text-xs text-pneutral-700">
                                  <span className="truncate">{it.name}</span>
                                  <span className="flex-shrink-0 text-pneutral-500">{formatINR(it.price)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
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
                Selected items{' '}
                <span className="ml-1 rounded-full bg-secondary-100 px-2 py-0.5 text-xs text-secondary-700">
                  {selectedTests.length}
                </span>
              </h3>
              {selectedTests.length > 0 && (
                <button
                  onClick={() => {
                    setSelectedKeys([]);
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
              Select tests or packages to see price here.
              </div>
            ) : (
              <>
                <ul className="max-h-[40vh] divide-y divide-pneutral-100 overflow-y-auto">
                  {selectedTests.map(t => (
                    <li key={t.key} className="flex items-center gap-2 px-4 py-2.5">
                      <span className="min-w-0 flex-1 text-sm text-pneutral-900">
                        <span className="block truncate">
                          {t.name}
                          {t.kind === 'package' && !!t.discountPercent && (
                            <span className="ml-2 rounded-full bg-success-50 px-2 py-0.5 text-[11px] font-medium text-success-700">
                              {t.discountPercent}% package discount
                            </span>
                          )}
                        </span>
                        {t.kind === 'package' && !!t.includedTests?.length && (
                          <span className="block truncate text-xs text-pneutral-500" title={t.includedTests.map(x => x.name).join(', ')}>
                            {t.includedTests.map(x => x.name).join(', ')}
                          </span>
                        )}
                      </span>
                      <span className="text-sm font-medium text-pneutral-900">{formatINR(t.effective)}</span>
                      <button
                        onClick={() => toggle(t.key)}
                        aria-label={`Remove ${t.name}`}
                        className="text-pneutral-400 hover:text-red-500"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="space-y-1 border-t border-pneutral-100 bg-pneutral-50 px-4 py-4">
                  {testSavings > 0 && (
                    <div className="flex justify-between text-sm text-success-600">
                      <span>Test discount</span>
                      <span>-{formatINR(testSavings)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 text-sm text-pneutral-500">
                    <span>Subtotal</span>
                    <span>{formatINR(subtotal)}</span>
                  </div>
                  <div className="flex items-center gap-2 py-2">
                    <span className="text-sm text-pneutral-900">Extra discount</span>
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
                      <span>Extra discount applied</span>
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
