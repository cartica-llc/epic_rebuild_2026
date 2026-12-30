// ─── components/projects_page/projectsList/ProjectsList_Filters.tsx ─────


'use client';

import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X, Check, ChevronDown, Loader2, MapPin, Minus, Plus, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

type LookupOption = { id: number; name: string; count?: number };

interface LookupData {
    investmentAreas: LookupOption[];
    projectTypes: LookupOption[];
    developmentStages: LookupOption[];
    projectStatuses: string[];
    projectStatusCounts?: Record<string, number>;
    programAdmins: LookupOption[];
    businessClassifications: LookupOption[];
    investmentProgramPeriods: LookupOption[];
    cpucProceedings: LookupOption[];
    utilityServiceAreas: LookupOption[];
    assemblyDistricts: LookupOption[];
    senateDistricts: LookupOption[];
    organizations: LookupOption[];
    flagCounts?: Partial<Record<FlagKey, number>>;
    projectLengthCounts?: Record<string, number>;
    yearRange?: { first: number; last: number } | null;
    runningByYear?: Record<string, number>;
    totalProjects?: number;
}

export interface FilterValues {
    investmentAreaId: string[];
    projectTypeId: string[];
    developmentStageId: string[];
    status: string[];
    programAdminId: string[];
    investmentPeriodId: string[];
    cpucProceedingId: string[];
    businessClassId: string[];
    utilityServiceId: string[];
    assemblyDistrictId: string[];
    senateDistrictId: string[];
    organizationId: string[];
    organizationRole: string[];
    projectLength: string[];
    activeFrom: string;
    activeTo: string;
    near: string;
    radius: string;
    contractMin: string;
    contractMax: string;
    disadvantaged: boolean;
    lowIncome: boolean;
    communityBenefits: boolean;
    outsideFunding: boolean;
    standards: boolean;
    cybersecurity: boolean;
    workpaper: boolean;
    inactiveFilter: string;
}

export const defaultFilters: FilterValues = {
    investmentAreaId: [],
    projectTypeId: [],
    developmentStageId: [],
    status: [],
    programAdminId: [],
    investmentPeriodId: [],
    cpucProceedingId: [],
    businessClassId: [],
    utilityServiceId: [],
    assemblyDistrictId: [],
    senateDistrictId: [],
    organizationId: [],
    organizationRole: [],
    projectLength: [],
    activeFrom: '',
    activeTo: '',
    near: '',
    radius: '',
    contractMin: '',
    contractMax: '',
    disadvantaged: false,
    lowIncome: false,
    communityBenefits: false,
    outsideFunding: false,
    standards: false,
    cybersecurity: false,
    workpaper: false,
    inactiveFilter: '',
};

type MultiKey = {
    [K in keyof FilterValues]: FilterValues[K] extends string[] ? K : never;
}[keyof FilterValues];

type FlagKey = {
    [K in keyof FilterValues]: FilterValues[K] extends boolean ? K : never;
}[keyof FilterValues];

const FLAG_LABELS: Record<FlagKey, string> = {
    communityBenefits: 'Community benefits',
    disadvantaged: 'Disadvantaged community',
    lowIncome: 'Low-income community',
    outsideFunding: 'Has outside funding',
    standards: 'Standards referenced or developed',
    cybersecurity: 'Cybersecurity considerations',
    workpaper: 'Energy efficiency workpaper',
};
const FLAG_KEYS = Object.keys(FLAG_LABELS) as FlagKey[];

const ORGANIZATION_ROLES = [
    { value: 'lead', label: 'Lead' },
    { value: 'partner', label: 'Partner' },
    { value: 'funder', label: 'Match funder' },
];

const PROJECT_LENGTHS = [
    { value: 'short', label: 'Under 2 years' },
    { value: 'medium', label: '2–4 years' },
    { value: 'long', label: 'Over 4 years' },
];

export const RADIUS_MILES = ['10', '25', '50', '100'] as const;
export const DEFAULT_RADIUS = '25';

export function normalizeNear(raw: string | null | undefined): string {
    const m = /^(zip|place):([\d-]{5,10})$/.exec(raw?.trim() ?? '');
    if (!m) return '';
    const digits = m[2].replace(/-/g, '');
    if (m[1] === 'zip') return /^\d{5}(\d{4})?$/.test(digits) ? `zip:${digits.slice(0, 5)}` : '';
    return /^\d{7}$/.test(digits) ? `place:${digits}` : '';
}

const radiusOf = (f: FilterValues) => f.radius || DEFAULT_RADIUS;

type Option = { value: string; label: string; count?: number; rank?: number };

type LiveCounts = { total: number; counts: Record<string, Record<string, number>>; runningByYear: Record<string, number> };

const MULTI_FILTERS: { key: MultiKey; label: string; options: (l: LookupData) => Option[] }[] = [
    { key: 'investmentAreaId',   label: 'Investment area',         options: (l) => toOptions(l.investmentAreas) },
    { key: 'status',             label: 'Status',                  options: (l) => l.projectStatuses.filter((s) => s.trim()).map((s) => ({ value: s, label: s, count: l.projectStatusCounts?.[s] })) },
    { key: 'programAdminId',     label: 'Program administrator',   options: (l) => toOptions(l.programAdmins) },
    { key: 'investmentPeriodId', label: 'Investment period',       options: (l) => toOptions(l.investmentProgramPeriods) },
    { key: 'projectTypeId',      label: 'Project type',            options: (l) => toOptions(l.projectTypes) },
    { key: 'developmentStageId', label: 'Development stage',       options: (l) => toOptions(l.developmentStages) },
    { key: 'organizationId',     label: 'Organization',            options: (l) => toOptions(l.organizations ?? []) },
    { key: 'cpucProceedingId',   label: 'CPUC proceeding',        options: (l) => toOptions(l.cpucProceedings) },
    { key: 'businessClassId',    label: 'Business classification', options: (l) => toOptions(l.businessClassifications) },
    { key: 'utilityServiceId',   label: 'Utility service area',    options: (l) => toOptions(l.utilityServiceAreas) },
    { key: 'assemblyDistrictId', label: 'Assembly district',       options: (l) => districtOptions(l.assemblyDistricts) },
    { key: 'senateDistrictId',   label: 'Senate district',         options: (l) => districtOptions(l.senateDistricts) },
    { key: 'projectLength',      label: 'Project length',          options: (l) => PROJECT_LENGTHS.map((o) => ({ ...o, count: l.projectLengthCounts?.[o.value] })) },
];

const LIST_PREVIEW = 5;

const SEARCH_PREVIEW = 8;
const SEARCH_MAX = 50;

function toOptions(list: LookupOption[]): Option[] {
    const byId = new Map<string, { names: string[]; count?: number }>();
    for (const o of list) {
        const value = String(o.id);
        const name = String(o.name ?? o.id).trim();
        const existing = byId.get(value);
        if (!existing) {
            byId.set(value, { names: [name], count: o.count });
            continue;
        }
        if (!existing.names.some((n) => n.toLowerCase() === name.toLowerCase())) existing.names.push(name);
        if (o.count !== undefined) existing.count = Math.max(existing.count ?? 0, o.count);
    }
    return [...byId].map(([value, { names, count }]) => ({ value, label: names.join(' / '), count }));
}

function districtOptions(list: LookupOption[]): Option[] {
    return toOptions(list).map((o) => (/^\d+$/.test(o.label) ? { ...o, label: `District ${o.label}` } : o));
}

function multiFilter(key: MultiKey) {
    return MULTI_FILTERS.find((m) => m.key === key)!;
}

export function countActiveFilters(f: FilterValues): number {
    const { organizationRole: _roles, radius: _radius, ...rest } = f;
    return Object.values(rest).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : v ? 1 : 0), 0);
}

export function filtersToParams(f: FilterValues): [string, string][] {
    const p: [string, string][] = [];
    for (const { key } of MULTI_FILTERS) {
        if (key === 'status') f.status.forEach((s) => p.push(['status', s]));
        else if (f[key].length) p.push([key, f[key].join(',')]);
    }
    if (f.organizationId.length && f.organizationRole.length) p.push(['organizationRole', f.organizationRole.join(',')]);
    if (f.contractMin) p.push(['contractMin', f.contractMin]);
    if (f.contractMax) p.push(['contractMax', f.contractMax]);
    if (f.activeFrom) p.push(['activeFrom', f.activeFrom]);
    if (f.activeTo) p.push(['activeTo', f.activeTo]);
    if (f.near) p.push(['near', f.near], ['radius', radiusOf(f)]);
    for (const key of FLAG_KEYS) if (f[key]) p.push([key, '1']);
    if (f.inactiveFilter) p.push(['inactiveFilter', f.inactiveFilter]);
    return p;
}

export function filtersFromParams(sp: URLSearchParams): FilterValues {
    const list = (key: MultiKey) => {
        const raw = sp.getAll(key);
        const values = key === 'status' ? raw : raw.flatMap((v) => v.split(','));
        return [...new Set(values.map((v) => v.trim()).filter(Boolean))];
    };
    const flag = (key: string) => ['1', 'true'].includes(sp.get(key) ?? '');
    const year = (key: string) => (/^\d{4}$/.test(sp.get(key) ?? '') ? sp.get(key)! : '');

    const f: FilterValues = {
        ...defaultFilters,
        contractMin: sp.get('contractMin') ?? '',
        contractMax: sp.get('contractMax') ?? '',
        activeFrom: year('activeFrom'),
        activeTo: year('activeTo'),
        near: normalizeNear(sp.get('near')),
        radius: (RADIUS_MILES as readonly string[]).includes(sp.get('radius') ?? '') ? sp.get('radius')! : '',
        inactiveFilter: sp.get('inactiveFilter') ?? '',
    };
    for (const { key } of MULTI_FILTERS) f[key] = list(key);
    f.organizationRole = list('organizationRole').filter((v) => ORGANIZATION_ROLES.some((r) => r.value === v));
    const oldLead = (sp.get('leadCompanyId') ?? '').split(',').map((v) => v.trim()).filter(Boolean);
    if (oldLead.length && !f.organizationId.length) {
        f.organizationId = [...new Set(oldLead)];
        f.organizationRole = ['lead'];
    }
    for (const key of FLAG_KEYS) f[key] = flag(key);
    return f;
}

type ActiveFilter = { key: keyof FilterValues; id?: string; label: string; value: string };

/** null = the location in the link wasn't recognized; undefined = still loading */
export type NearLabel = string | null | undefined;

export function getActiveFilterLabels(f: FilterValues, lookups: LookupData | null, nearLabel?: NearLabel): ActiveFilter[] {
    const items: ActiveFilter[] = [];
    if (f.near) {
        items.push({
            key: 'near',
            label: 'Location',
            value: nearLabel === null ? 'Not recognized' : `Within ${radiusOf(f)} mi of ${nearLabel ?? '…'}`,
        });
    }
    const roles = ORGANIZATION_ROLES.filter((r) => f.organizationRole.includes(r.value)).map((r) => r.label);
    for (const { key, label: baseLabel, options } of MULTI_FILTERS) {
        if (!f[key].length) continue;
        const label = key === 'organizationId' && roles.length ? `${baseLabel} (${roles.join(' or ')})` : baseLabel;
        const opts = lookups ? options(lookups) : [];
        for (const id of f[key]) {
            items.push({ key, id, label, value: opts.find((o) => o.value === id)?.label ?? id });
        }
    }
    if (f.contractMin) items.push({ key: 'contractMin', label: 'Committed from', value: f.contractMin });
    if (f.contractMax) items.push({ key: 'contractMax', label: 'Committed up to', value: f.contractMax });
    if (f.activeFrom) items.push({ key: 'activeFrom', label: 'Running from', value: f.activeFrom });
    if (f.activeTo) items.push({ key: 'activeTo', label: 'Running to', value: f.activeTo });
    for (const key of FLAG_KEYS) if (f[key]) items.push({ key, label: FLAG_LABELS[key], value: 'Yes' });
    return items;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600';

interface MultiProps {
    label: string;
    options: Option[];
    selected: string[];
    onChange: (next: string[]) => void;
    showCounts: boolean;
    bare?: boolean;
}

const toggleValue = (selected: string[], value: string) =>
    selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];

function Heading({ label, onClear }: { label: string; onClear?: () => void }) {
    return (
        <div className="mb-2.5 flex items-baseline justify-between gap-3">
            <h4 className="text-[15px] font-semibold text-slate-950">{label}</h4>
            {onClear && (
                <button type="button" onClick={onClear} aria-label={`Clear ${label}`} className={`text-[13px] text-slate-600 underline underline-offset-2 hover:text-slate-950 ${FOCUS}`}>
                    Clear
                </button>
            )}
        </div>
    );
}

function ShareRow({
                      label, count, max, checked, disabled = false, onToggle,
                  }: {
    label: string;
    count?: number;
    max: number;
    checked: boolean;
    disabled?: boolean;
    onToggle: () => void;
}) {
    const share = count !== undefined && max > 0 ? Math.min(100, (count / max) * 100) : 0;
    return (
        <label
            className={`relative flex min-h-9 items-center gap-3 overflow-hidden rounded px-3 py-1.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-sky-600 ${
                disabled ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-800 hover:bg-slate-50'
            }`}
        >
            <input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} className="sr-only" />
            <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 rounded transition-colors ${checked ? 'bg-sky-200' : 'bg-slate-200/70'}`}
                style={{ width: `${checked ? Math.max(share, 2) : share}%` }}
            />
            <span
                aria-hidden="true"
                className={`relative flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
                    checked ? 'border-sky-800 bg-sky-800 text-white' : disabled ? 'border-slate-300 bg-white' : 'border-slate-500 bg-white'
                }`}
            >
                {checked && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span className={`relative min-w-0 flex-1 break-words ${checked ? 'font-semibold text-slate-950' : ''}`}>{label}</span>
            {count !== undefined && (
                <span className={`relative shrink-0 text-[13px] tabular-nums ${disabled ? '' : 'text-slate-600'}`}>{count.toLocaleString()}</span>
            )}
        </label>
    );
}

function ShareList({ label, options: unsorted, selected, onChange, showCounts }: MultiProps) {
    const options = showCounts ? [...unsorted].sort((a, b) => (b.rank ?? b.count ?? 0) - (a.rank ?? a.count ?? 0)) : unsorted;
    const [showAll, setShowAll] = useState(false);
    const max = Math.max(0, ...options.map((o) => o.count ?? 0));
    const canCollapse = options.length > LIST_PREVIEW + 2;
    const visible = showAll || !canCollapse ? options : options.filter((o, i) => i < LIST_PREVIEW || selected.includes(o.value));

    return (
        <section>
            <Heading label={label} onClear={selected.length ? () => onChange([]) : undefined} />
            <div role="group" aria-label={label} className="space-y-0.5">
                {visible.map((o) => (
                    <ShareRow
                        key={o.value}
                        label={o.label}
                        count={showCounts ? o.count : undefined}
                        max={max}
                        checked={selected.includes(o.value)}
                        disabled={showCounts && o.count === 0 && !selected.includes(o.value)}
                        onToggle={() => onChange(toggleValue(selected, o.value))}
                    />
                ))}
            </div>
            {canCollapse && (
                <button type="button" onClick={() => setShowAll(!showAll)} className={`mt-1.5 px-3 text-[13px] text-slate-600 underline underline-offset-2 hover:text-slate-950 ${FOCUS}`}>
                    {showAll ? 'Show fewer' : `Show all ${options.length}`}
                </button>
            )}
        </section>
    );
}


function ChoiceChips({ label, options, selected, onChange, showCounts, bare }: MultiProps) {
    return (
        <section>
            {!bare && <Heading label={label} onClear={selected.length ? () => onChange([]) : undefined} />}
            <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
                {options.map((o) => {
                    const on = selected.includes(o.value);
                    const empty = showCounts && o.count === 0 && !on;
                    return (
                        <button
                            key={o.value}
                            type="button"
                            aria-pressed={on}
                            disabled={empty}
                            onClick={() => onChange(toggleValue(selected, o.value))}
                            className={`rounded px-3 py-1.5 text-left text-sm transition-colors ${FOCUS} ${
                                on
                                    ? 'bg-slate-950 font-medium text-white'
                                    : empty
                                        ? 'cursor-not-allowed bg-slate-50 text-slate-400'
                                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                            }`}
                        >
                            {o.label}
                        </button>
                    );
                })}
            </div>
        </section>
    );
}


function SearchPicker({ label, options, selected, onChange, showCounts, bare, noun }: MultiProps & { noun: string }) {
    const [term, setTerm] = useState('');
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = words.length
        ? options.filter((o) => words.every((w) => o.label.toLowerCase().includes(w)))
        : showCounts
            ? [...options].sort((a, b) => (b.rank ?? b.count ?? 0) - (a.rank ?? a.count ?? 0))
            : options;
    const visible = matches.slice(0, words.length ? SEARCH_MAX : SEARCH_PREVIEW);
    const max = Math.max(0, ...options.map((o) => o.count ?? 0));
    const chosen = selected.map((v) => ({ value: v, label: options.find((o) => o.value === v)?.label ?? v }));

    return (
        <section>
            {!bare && <Heading label={label} onClear={selected.length > 1 ? () => onChange([]) : undefined} />}

            {chosen.length > 0 && (
                <ul className="mb-2 space-y-1">
                    {chosen.map((c) => (
                        <li key={c.value} className="flex items-start gap-2 rounded bg-slate-950 py-1.5 pl-3 pr-1.5 text-sm text-white">
                            <span className="min-w-0 flex-1 break-words">{c.label}</span>
                            <button type="button" onClick={() => onChange(selected.filter((v) => v !== c.value))} aria-label={`Remove ${c.label} from ${label}`} className="rounded p-0.5 text-slate-300 hover:text-white focus-visible:outline-2 focus-visible:outline-white">
                                <X className="h-4 w-4" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div
                ref={rootRef}
                onBlur={(e) => { if (!rootRef.current?.contains(e.relatedTarget)) setOpen(false); }}
                onKeyDown={(e) => {
                    if (e.key !== 'Escape' || !open) return;
                    e.nativeEvent.stopImmediatePropagation();
                    e.stopPropagation();
                    setOpen(false);
                }}
            >
                <div className="flex items-center gap-2 border-b-2 border-slate-300 focus-within:border-sky-600">
                    <Search className="h-4 w-4 shrink-0 text-slate-500" />
                    <input
                        type="text"
                        value={term}
                        onFocus={() => setOpen(true)}
                        onChange={(e) => { setTerm(e.target.value); setOpen(true); }}
                        placeholder={`Search ${options.length.toLocaleString()} ${noun}`}
                        aria-label={`Search ${label}`}
                        aria-expanded={open}
                        className="w-full bg-transparent py-2 text-base text-slate-950 placeholder:text-slate-500 focus:outline-none md:text-sm"
                    />
                </div>

                {open && (
                    <div onMouseDown={(e) => e.preventDefault()} className="max-h-72 overflow-y-auto pt-2">
                        {!words.length && showCounts && options.length > SEARCH_PREVIEW && (
                            <p className="px-3 pb-1.5 text-[13px] text-slate-600">Most projects</p>
                        )}
                        <div role="group" aria-label={`${label} results`} className="space-y-0.5">
                            {visible.map((o) => (
                                <ShareRow
                                    key={o.value}
                                    label={o.label}
                                    count={showCounts ? o.count : undefined}
                                    max={max}
                                    checked={selected.includes(o.value)}
                                    disabled={showCounts && o.count === 0 && !selected.includes(o.value)}
                                    onToggle={() => onChange(toggleValue(selected, o.value))}
                                />
                            ))}
                        </div>
                        {matches.length === 0 && (
                            <p className="px-3 py-2 text-sm text-slate-600">No {noun} match &ldquo;{term.trim()}&rdquo;.</p>
                        )}
                        {words.length > 0 && matches.length > visible.length && (
                            <p className="px-3 py-2 text-[13px] text-slate-600">
                                First {visible.length} of {matches.length.toLocaleString()}. Keep typing to narrow it down.
                            </p>
                        )}
                    </div>
                )}
            </div>
        </section>
    );
}


// ─── City or ZIP code ────────────────────────────────────────────────
type LocationResult = { code: string; label: string; detail: string };
const LOCATION_DEBOUNCE_MS = 250;

function LocationPicker({
                            near, nearLabel, radius, onPick, onRadius, onClear,
                        }: {
    near: string;
    nearLabel: NearLabel;
    radius: string;
    onPick: (code: string, label: string) => void;
    onRadius: (radius: string) => void;
    onClear: () => void;
}) {
    const [term, setTerm] = useState('');
    const [open, setOpen] = useState(false);
    const [results, setResults] = useState<LocationResult[]>([]);
    const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
    const [active, setActive] = useState(-1);
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = 'near-location-options';

    const trimmed = term.trim();

    useEffect(() => {
        if (trimmed.length < 2) return;
        let cancelled = false;
        const timer = setTimeout(() => {
            setStatus('loading');
            fetch(`/api/projectsList/locations?q=${encodeURIComponent(trimmed)}`)
                .then((r) => r.json())
                .then((data) => {
                    if (cancelled) return;
                    if (data.error) throw new Error(data.error);
                    setResults(data.results ?? []);
                    setActive(-1);
                    setStatus('done');
                })
                .catch(() => { if (!cancelled) setStatus('error'); });
        }, LOCATION_DEBOUNCE_MS);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [trimmed]);

    const shown = trimmed.length >= 2 ? results : [];

    const pick = (r: LocationResult) => {
        onPick(r.code, r.label);
        setTerm('');
        setResults([]);
        setStatus('idle');
        setOpen(false);
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown' && shown.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => (i + 1) % shown.length);
        } else if (e.key === 'ArrowUp' && shown.length) {
            e.preventDefault();
            setActive((i) => (i <= 0 ? shown.length - 1 : i - 1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const choice = shown[active] ?? (shown.length === 1 || /^\d{5}/.test(trimmed) ? shown[0] : undefined);
            if (choice) pick(choice);
        } else if (e.key === 'Escape' && open) {
            e.nativeEvent.stopImmediatePropagation();
            e.stopPropagation();
            setOpen(false);
        }
    };

    const radiusChoices = (
        <div role="radiogroup" aria-label="Distance" className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm text-slate-700">Within</span>
            {RADIUS_MILES.map((r) => {
                const on = (radius || DEFAULT_RADIUS) === r;
                return (
                    <button
                        key={r}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => onRadius(r === DEFAULT_RADIUS ? '' : r)}
                        className={`rounded px-3 py-1.5 text-sm tabular-nums transition-colors ${FOCUS} ${
                            on ? 'bg-slate-950 font-medium text-white' : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                        }`}
                    >
                        {r} mi
                    </button>
                );
            })}
        </div>
    );

    if (near) {
        return (
            <section>
                <Heading label="City or ZIP code" />
                <div className={`flex items-start gap-2 rounded py-1.5 pl-3 pr-1.5 text-sm ${nearLabel === null ? 'bg-amber-50 text-amber-900' : 'bg-slate-950 text-white'}`}>
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words">
                        {nearLabel === null
                            ? 'The location in this link wasn\u2019t recognized.'
                            : nearLabel ?? 'Loading location'}
                    </span>
                    <button
                        type="button"
                        onClick={() => { onClear(); requestAnimationFrame(() => inputRef.current?.focus()); }}
                        aria-label="Clear location"
                        className="rounded p-0.5 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-current"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                {nearLabel !== null && (
                    <>
                        {radiusChoices}
                        <p className="mt-2 text-[13px] leading-snug text-slate-600">
                            Distances are approximate, measured in a straight line from the center of the city or ZIP code area. Projects without a recorded location aren&#39;t included.
                        </p>
                    </>
                )}
            </section>
        );
    }

    const expanded = open && trimmed.length >= 2;
    return (
        <section>
            <label htmlFor="near-location-input" className="mb-2.5 block text-[15px] font-semibold text-slate-950">
                City or ZIP code
            </label>
            <div onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
                <div className="flex items-center gap-2 border-b-2 border-slate-300 focus-within:border-sky-600">
                    <MapPin className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    <input
                        ref={inputRef}
                        id="near-location-input"
                        type="text"
                        inputMode="search"
                        autoComplete="off"
                        value={term}
                        onFocus={() => setOpen(true)}
                        onChange={(e) => { setTerm(e.target.value); setOpen(true); }}
                        onKeyDown={onKeyDown}
                        placeholder="Find projects near a California city or ZIP"
                        role="combobox"
                        aria-expanded={expanded}
                        aria-controls={listId}
                        aria-autocomplete="list"
                        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
                        className="w-full bg-transparent py-2 text-base text-slate-950 placeholder:text-slate-500 focus:outline-none md:text-sm"
                    />
                    {status === 'loading' && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" aria-hidden="true" />}
                </div>

                {expanded && (
                    <div onMouseDown={(e) => e.preventDefault()} className="pt-2" aria-live="polite">
                        {shown.length > 0 && (
                            <ul id={listId} role="listbox" aria-label="Matching places" className="space-y-0.5">
                                {shown.map((r, i) => (
                                    <li
                                        key={r.code}
                                        id={`${listId}-${i}`}
                                        role="option"
                                        aria-selected={i === active}
                                        onClick={() => pick(r)}
                                        onMouseEnter={() => setActive(i)}
                                        className={`flex cursor-pointer items-baseline justify-between gap-3 rounded px-3 py-2 text-sm ${
                                            i === active ? 'bg-slate-100 text-slate-950' : 'text-slate-800'
                                        }`}
                                    >
                                        <span className="min-w-0 break-words">{r.label}</span>
                                        <span className="shrink-0 text-[13px] text-slate-600">{r.detail}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {status === 'done' && shown.length === 0 && (
                            <p className="px-3 py-2 text-sm text-slate-700">
                                No California city or ZIP code matches &ldquo;{trimmed}&rdquo;. Check the spelling, or try a 5-digit ZIP code.
                            </p>
                        )}
                        {status === 'error' && (
                            <p className="px-3 py-2 text-sm text-slate-700">Locations couldn&apos;t be loaded. Try again in a moment.</p>
                        )}
                    </div>
                )}
            </div>
        </section>
    );
}

const SKY = [2, 132, 199];
const EMERALD = [5, 150, 105];
const yearColor = (t: number) => `rgb(${SKY.map((c, i) => Math.round(c + (EMERALD[i] - c) * t)).join(' ')})`;

function Timeline({
                      from, to, range, running, onChange,
                  }: {
    from: string;
    to: string;
    range?: { first: number; last: number } | null;
    running?: Record<string, number>;
    onChange: (from: string, to: string) => void;
}) {
    const thisYear = new Date().getFullYear();
    const first = range?.first ?? 2012;
    const last = Math.max(first, range?.last ?? thisYear);
    const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const peak = Math.max(1, ...years.map((y) => running?.[y] ?? 0));

    const trackRef = useRef<HTMLDivElement>(null);
    const [hover, setHover] = useState<number | null>(null);
    const [drag, setDrag] = useState<{ start: number; end: number } | null>(null);

    const yearAt = (clientX: number) => {
        const r = trackRef.current!.getBoundingClientRect();
        const i = Math.floor(((clientX - r.left) / r.width) * years.length);
        return years[Math.max(0, Math.min(years.length - 1, i))];
    };

    const lo = drag ? Math.min(drag.start, drag.end) : from ? Number(from) : null;
    const hi = drag ? Math.max(drag.start, drag.end) : to ? Number(to) : null;
    const isOn = (y: number) => (lo === null || y >= lo) && (hi === null || y <= hi);

    const finish = () => {
        if (!drag || lo === null || hi === null) return;
        const same = from === String(lo) && to === String(hi);
        setDrag(null);
        onChange(same ? '' : String(lo), same ? '' : String(hi));
    };

    const note =
        drag && lo !== hi
            ? `${lo} to ${hi}`
            : hover !== null
                ? `${(running?.[hover] ?? 0).toLocaleString()} running in ${hover}`
                : 'Click a year or drag across several';

    const choices = [...new Set([...years.map(String), from, to].filter(Boolean))].sort();
    const menu = (label: string, value: string, list: string[], set: (v: string) => void) => (
        <span className="relative inline-flex items-center">
            <select
                aria-label={label}
                value={value}
                onChange={(e) => set(e.target.value)}
                className={`cursor-pointer appearance-none border-b-2 border-slate-300 bg-transparent py-0.5 pr-5 font-semibold text-slate-950 hover:border-slate-500 ${FOCUS}`}
            >
                <option value="">any year</option>
                {list.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-slate-600" />
        </span>
    );

    return (
        <section>
            <Heading label={running ? 'Projects running each year' : 'Project years'} onClear={from || to ? () => onChange('', '') : undefined} />

            {running && (
                <div aria-hidden="true">
                    <div
                        ref={trackRef}
                        className="flex h-24 cursor-pointer touch-pan-y select-none items-end"
                        onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            const y = yearAt(e.clientX);
                            setDrag({ start: y, end: y });
                        }}
                        onPointerMove={(e) => {
                            const y = yearAt(e.clientX);
                            setHover(y);
                            if (drag && y !== drag.end) setDrag({ ...drag, end: y });
                        }}
                        onPointerUp={finish}
                        onPointerCancel={() => setDrag(null)}
                        onPointerLeave={() => setHover(null)}
                    >
                        {years.map((y, i) => (
                            <div key={y} className="flex h-full flex-1 items-end px-px">
                                <div
                                    className={`w-full rounded-t-sm transition-colors ${hover === y ? 'opacity-75' : ''}`}
                                    style={{
                                        height: `${Math.max(2, ((running[y] ?? 0) / peak) * 100)}%`,
                                        backgroundColor: isOn(y) ? yearColor(i / Math.max(1, years.length - 1)) : '#e2e8f0',
                                    }}
                                />
                            </div>
                        ))}
                    </div>
                    <div className="flex border-t border-slate-300 pt-1">
                        {years.map((y) => {
                            const isNow = y === thisYear;
                            const show = y === first || (isNow && y - first > 2) || (y === last && (last - thisYear > 2 || thisYear > last));
                            return (
                                <div key={y} className="flex flex-1 justify-center">
                                    <span className={`w-0 text-xs tabular-nums ${isNow ? 'font-semibold text-slate-950' : 'text-slate-600'}`}>
                                        {show && <span className={`block w-10 text-center ${y === first ? '-ml-2.5' : y === last ? '-ml-7' : '-ml-5'}`}>{y}</span>}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                    <p className="mt-1.5 text-[13px] tabular-nums text-slate-600">{note}</p>
                </div>
            )}

            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700">
                Running between
                {menu('Running from year', from, choices, (v) => onChange(v, v && to && v > to ? v : to))}
                and
                {menu('Running to year', to, choices.filter((y) => !from || y >= from || y === to), (v) => onChange(from, v))}
            </p>
        </section>
    );
}

function AmountInput({
                         label, placeholder, value, onCommit,
                     }: {
    label: string;
    placeholder: string;
    value: string;
    onCommit: (v: string) => void;
}) {
    return (
        <input
            key={value}
            type="text"
            inputMode="decimal"
            aria-label={label}
            placeholder={placeholder}
            defaultValue={value}
            onBlur={(e) => {
                const next = e.target.value.trim();
                if (next !== value) onCommit(next);
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            className="w-full min-w-0 flex-1 border-b-2 border-slate-300 bg-transparent py-1.5 text-base tabular-nums text-slate-950 placeholder:text-slate-500 focus:border-sky-600 focus:outline-none md:text-sm"
        />
    );
}

type GroupId = 'organization' | 'period' | 'funding' | 'community' | 'location' | 'details';
const GROUPS: { id: GroupId; label: string; keys: (keyof FilterValues)[] }[] = [
    { id: 'organization', label: 'Organization', keys: ['organizationId'] },
    { id: 'period', label: 'Investment period', keys: ['investmentPeriodId'] },
    { id: 'funding', label: 'Funding', keys: ['contractMin', 'contractMax', 'outsideFunding'] },
    { id: 'community', label: 'Community', keys: ['disadvantaged', 'lowIncome', 'communityBenefits'] },
    { id: 'location', label: 'Location', keys: ['utilityServiceId', 'assemblyDistrictId', 'senateDistrictId'] },
    {
        id: 'details',
        label: 'Project details',
        keys: ['projectTypeId', 'projectLength', 'cpucProceedingId', 'standards', 'cybersecurity', 'workpaper'],
    },
];

const VISIBILITY = [
    { value: '', label: 'Published' },
    { value: 'all', label: 'All' },
    { value: 'inactive_only', label: 'Unpublished' },
];

interface ProjectFiltersProps {
    filters: FilterValues;
    onFiltersChange: (filters: FilterValues) => void;
    lookups: LookupData | null;
    lookupsFailed?: boolean;
    resultCount: number;
    loadingResults: boolean;
    canViewInactive?: boolean;
    nearLabel?: NearLabel;
    countQuery?: string;
    onNearLabel?: (code: string, label: string) => void;
}

export function ProjectFilters({
                                   filters,
                                   onFiltersChange,
                                   lookups,
                                   lookupsFailed = false,
                                   resultCount,
                                   loadingResults,
                                   canViewInactive = false,
                                   nearLabel,
                                   countQuery = '',
                                   onNearLabel,
                               }: ProjectFiltersProps) {
    const [open, setOpen] = useState(false);

    const [openGroup, setOpenGroup] = useState<GroupId | null>(null);
    const countOn = (keys: (keyof FilterValues)[]) =>
        keys.reduce((n, k) => {
            const v = filters[k];
            return n + (Array.isArray(v) ? v.length : v ? 1 : 0);
        }, 0);

    const activeCount = countActiveFilters(filters);
    const showCounts = !filters.inactiveFilter;

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            (document.activeElement as HTMLElement | null)?.blur();
            setOpen(false);
        };
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = '';
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const update = <K extends keyof FilterValues>(key: K, value: FilterValues[K]) => {
        onFiltersChange({ ...filters, [key]: value });
    };


    const [live, setLive] = useState<{ query: string; data: LiveCounts } | null>(null);
    useEffect(() => {
        if (!open || !showCounts) return;
        let cancelled = false;
        const timer = setTimeout(() => {
            fetch(`/api/projectsList/counts?${countQuery}`)
                .then((r) => r.json())
                .then((data) => { if (!cancelled && !data.error) setLive({ query: countQuery, data }); })
                .catch(console.error);
        }, 200);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [open, showCounts, countQuery]);
    const liveData = showCounts ? live?.data : undefined;

    const optionsFor = (key: MultiKey, l: LookupData): Option[] => {
        const now = liveData?.counts[key];
        return multiFilter(key).options(l)
            .filter((o) => !showCounts || o.count !== 0 || filters[key].includes(o.value))
            .map((o) => (now ? { ...o, rank: o.count, count: now[o.value] ?? 0 } : o));
    };

    const propsFor = (key: MultiKey, l: LookupData): MultiProps => ({
        label: multiFilter(key).label,
        options: optionsFor(key, l),
        selected: filters[key],
        onChange: (next) => onFiltersChange({ ...filters, [key]: next }),
        showCounts,
    });

    const flags = (keys: FlagKey[]) => (
        <div className="space-y-0.5">
            {keys.map((key) => (
                <ShareRow
                    key={key}
                    label={FLAG_LABELS[key]}
                    count={showCounts ? liveData?.counts.flags?.[key] ?? lookups?.flagCounts?.[key] : undefined}
                    max={liveData?.total ?? lookups?.totalProjects ?? 0}
                    checked={filters[key]}
                    onToggle={() => update(key, !filters[key])}
                />
            ))}
        </div>
    );

    const groupContent = (id: GroupId, l: LookupData) => {
        switch (id) {
            case 'organization':
                return (
                    <div>
                        <SearchPicker {...propsFor('organizationId', l)} noun="organizations" bare />
                        {filters.organizationId.length > 0 && (
                            <RolePicker selected={filters.organizationRole} onChange={(v) => update('organizationRole', v)} />
                        )}
                    </div>
                );
            case 'period':
                return <ChoiceChips {...propsFor('investmentPeriodId', l)} bare />;
            case 'funding':
                return (
                    <div>
                        <p className="text-sm text-slate-700">Committed funding</p>
                        <div className="mb-3 flex items-center gap-3 text-sm text-slate-700">
                            <AmountInput label="Committed funding from" placeholder="$0" value={filters.contractMin} onCommit={(v) => update('contractMin', v)} />
                            to
                            <AmountInput label="Committed funding up to" placeholder="No limit" value={filters.contractMax} onCommit={(v) => update('contractMax', v)} />
                        </div>
                        {flags(['outsideFunding'])}
                    </div>
                );
            case 'community':
                return flags(['disadvantaged', 'lowIncome', 'communityBenefits']);
            case 'location':
                return (
                    <>
                        <ShareList {...propsFor('utilityServiceId', l)} />
                        <SearchPicker {...propsFor('assemblyDistrictId', l)} noun="districts" />
                        <SearchPicker {...propsFor('senateDistrictId', l)} noun="districts" />
                    </>
                );
            case 'details':
                return (
                    <>
                        <ShareList {...propsFor('projectTypeId', l)} />
                        <ChoiceChips {...propsFor('projectLength', l)} />
                        <SearchPicker {...propsFor('cpucProceedingId', l)} noun="proceedings" />
                        <section>
                            <Heading label="Project features" />
                            {flags(['standards', 'cybersecurity', 'workpaper'])}
                        </section>
                    </>
                );
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className={`relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-all ${
                    activeCount > 0
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-200'
                }`}
            >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="sr-only md:not-sr-only">Filters</span>
                {activeCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold tabular-nums text-slate-900">
                        {activeCount}
                    </span>
                )}
            </button>

            <AnimatePresence>
                {open && (
                    <>
                        {/* Light and unblurred, so the list can be seen updating */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            onClick={() => setOpen(false)}
                            className=" backdrop-blur-sm fixed inset-0 z-40 bg-slate-900/20"
                        />

                        <motion.div
                            role="dialog"
                            aria-modal="true"
                            aria-label="Filter projects"
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
                            className="fixed bottom-0 left-0 top-0 z-50 flex w-[92vw] max-w-md flex-col bg-white shadow-2xl"
                        >
                            <header className="border-b border-slate-200 px-6 pb-4 pt-5">
                                <div className="flex items-start justify-between gap-4">
                                    <h3 aria-live="polite" className={`text-2xl font-semibold tracking-tight text-slate-950 transition-opacity ${loadingResults ? 'opacity-40' : ''}`}>
                                        {resultCount === 0 && !loadingResults
                                            ? 'No projects match'
                                            : `${resultCount.toLocaleString()} ${resultCount === 1 ? 'project' : 'projects'}`}
                                    </h3>
                                    <button type="button" onClick={() => setOpen(false)} aria-label="Close filters" className={`-mr-1 rounded p-1 text-slate-600 hover:text-slate-950 ${FOCUS}`}>
                                        <X className="h-5 w-5" />
                                    </button>
                                </div>
                                <p className="mt-0.5 text-sm text-slate-600">
                                    {activeCount === 0 ? (
                                        'Choose below to narrow the list.'
                                    ) : (
                                        <>
                                            {activeCount === 1 ? '1 filter on.' : `${activeCount} filters on.`}{' '}
                                            <button type="button" onClick={() => onFiltersChange(defaultFilters)} className={`font-medium text-slate-950 underline underline-offset-2 ${FOCUS}`}>
                                                Clear all
                                            </button>
                                        </>
                                    )}
                                </p>

                                {canViewInactive && (
                                    <div role="group" aria-label="Visibility" className="mt-3 flex gap-4 text-sm">
                                        {VISIBILITY.map((v) => {
                                            const on = filters.inactiveFilter === v.value;
                                            return (
                                                <button
                                                    key={v.value}
                                                    type="button"
                                                    aria-pressed={on}
                                                    onClick={() => update('inactiveFilter', v.value)}
                                                    className={`border-b-2 pb-0.5 ${FOCUS} ${
                                                        on
                                                            ? v.value ? 'border-amber-500 font-semibold text-amber-900' : 'border-slate-950 font-semibold text-slate-950'
                                                            : 'border-transparent text-slate-600 hover:text-slate-950'
                                                    }`}
                                                >
                                                    {v.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </header>

                            <div className="flex-1 overflow-y-auto px-6 pb-10 pt-6">
                                {!lookups ? (
                                    lookupsFailed ? (
                                        <p className="py-16 text-center text-sm text-slate-600">
                                            Filters couldn&apos;t be loaded. Refresh the page to try again.
                                        </p>
                                    ) : (
                                        <p className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600">
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            Loading filters
                                        </p>
                                    )
                                ) : (
                                    <>
                                        <div className="space-y-8">

                                            <Timeline
                                                from={filters.activeFrom}
                                                to={filters.activeTo}
                                                range={lookups.yearRange}
                                                running={liveData?.runningByYear ?? lookups.runningByYear}
                                                onChange={(activeFrom, activeTo) => onFiltersChange({ ...filters, activeFrom, activeTo })}
                                            />
                                            <ShareList {...propsFor('investmentAreaId', lookups)} />
                                            <ChoiceChips {...propsFor('programAdminId', lookups)} />
                                            <ChoiceChips {...propsFor('status', lookups)} />
                                            <LocationPicker
                                                near={filters.near}
                                                nearLabel={nearLabel}
                                                radius={filters.radius}
                                                onPick={(code, label) => {
                                                    onNearLabel?.(code, label);
                                                    onFiltersChange({ ...filters, near: code });
                                                }}
                                                onRadius={(radius) => update('radius', radius)}
                                                onClear={() => onFiltersChange({ ...filters, near: '', radius: '' })}
                                            />
                                        </div>

                                        <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
                                            {GROUPS.map(({ id, label, keys }) => {
                                                const isOpen = openGroup === id;
                                                const on = countOn(keys);
                                                return (
                                                    <div key={id}>
                                                        <button
                                                            type="button"
                                                            onClick={() => setOpenGroup(isOpen ? null : id)}
                                                            aria-expanded={isOpen}
                                                            className={`flex w-full items-center gap-3 py-3.5 text-left ${FOCUS}`}
                                                        >
                                                            <span className="flex-1 text-[15px] font-semibold text-slate-950">{label}</span>
                                                            {on > 0 && <span className="text-sm font-medium text-sky-800">{on} on</span>}
                                                            {isOpen
                                                                ? <Minus className="h-4 w-4 shrink-0 text-slate-600" />
                                                                : <Plus className="h-4 w-4 shrink-0 text-slate-600" />}
                                                        </button>
                                                        {isOpen && <div className="space-y-7 pb-6 pt-1">{groupContent(id, lookups)}</div>}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}
                            </div>

                            <footer className="border-t border-slate-200 px-6 py-4">
                                <button
                                    type="button"
                                    onClick={() => setOpen(false)}
                                    className={`w-full rounded bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 ${FOCUS}`}
                                >
                                    View projects
                                </button>
                            </footer>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
        </>
    );
}

function RolePicker({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
    const choice = (label: string, active: boolean, onClick: () => void) => (
        <button
            key={label}
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={`border-b-2 pb-0.5 ${FOCUS} ${
                active ? 'border-slate-950 font-semibold text-slate-950' : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
        >
            {label}
        </button>
    );
    const toggle = (value: string) => {
        const next = toggleValue(selected, value);
        onChange(next.length === ORGANIZATION_ROLES.length ? [] : next);
    };
    return (
        <div role="group" aria-label="Organization role" className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {choice('Any role', selected.length === 0, () => onChange([]))}
            {ORGANIZATION_ROLES.map((r) => choice(r.label, selected.includes(r.value), () => toggle(r.value)))}
        </div>
    );
}


interface FilterPillsProps {
    filters: FilterValues;
    lookups: LookupData | null;
    nearLabel?: NearLabel;
    onRemove: (key: keyof FilterValues, value?: string) => void;
    onClearAll: () => void;
}

export function FilterPills({ filters, lookups, nearLabel, onRemove, onClearAll }: FilterPillsProps) {
    const [expanded, setExpanded] = useState(true);
    const items = getActiveFilterLabels(filters, lookups, nearLabel);

    if (items.length === 0) return null;

    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="border-b border-slate-200"
        >
            <div
                onClick={() => setExpanded(!expanded)}
                className="flex w-full cursor-pointer items-center justify-between px-4 py-2 transition-colors hover:bg-slate-50/50"
            >
                <div className="flex items-center gap-2">
                    <span className="flex items-center gap-2 rounded-full bg-slate-700 px-3 py-0.5 text-xs font-semibold text-white">
                        {items.length} {items.length === 1 ? 'Filter' : 'Filters'}
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onClearAll(); }}
                            aria-label="Clear all filters"
                            className="rounded-full p-0.5 transition-colors hover:bg-slate-600"
                        >
                            <X className="h-3 w-3" />
                        </button>
                    </span>
                </div>
                <motion.div animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                </motion.div>
            </div>

            <AnimatePresence>
                {expanded && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.15 }}
                        className="border-t border-slate-100"
                    >
                        <div className="flex flex-wrap gap-2 px-4 py-2.5">
                            {items.map((item, i) => (
                                <motion.span
                                    key={`${item.key}-${item.id ?? ''}`}
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    transition={{ delay: i * 0.02 }}
                                    className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs"
                                >
                                    <span className="font-medium text-slate-600">{item.label}:</span>
                                    <span className="max-w-[200px] truncate text-slate-500" title={item.value}>{item.value}</span>
                                    <button
                                        type="button"
                                        onClick={() => onRemove(item.key, item.id)}
                                        aria-label={`Remove ${item.label}: ${item.value}`}
                                        className="ml-0.5 text-slate-400 transition-colors hover:text-slate-700"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </motion.span>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}

export type { LookupData };