// ─── components/projects_page/projectsList/ProjectsListContainer.tsx ───

'use client';

import { useEffect, useCallback, useState, useRef } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Search, EyeOff } from 'lucide-react';
import { ProjectsList } from './ProjectsList';
import {
    ProjectFilters,
    FilterPills,
    defaultFilters,
    filtersToParams,
} from './ProjectsList_Filters';
import { ProjectExport } from './ProjectsList_Export';
import type { FilterValues, LookupData } from './ProjectsList_Filters';
import type { Project } from './ProjectsList';

const ITEMS_PER_PAGE = 100;

// "Recently added" / "Recently completed" are quick-glance lists, not
// something you page through — cap them to the first 25 and skip pagination.
const SORT_VIEW_LIMIT = 25;

// Prefilters that change the *sort/scope* of the list rather than being a
// user-picked filter. 'all-projects' means "no special sort" (default).
const SORTABLE_PREFILTERS = new Set(['recently-added', 'recently-completed']);

// ── Filter keys for URL sync ─────────────────────────────────────────
const FILTER_PARAM_KEYS: (keyof FilterValues)[] = [
    'investmentAreaId',
    'projectTypeId',
    'developmentStageId',
    'status',
    'programAdminId',
    'investmentPeriodId',
    'cpucProceedingId',
    'businessClassId',
    'utilityServiceId',
    'assemblyDistrictId',
    'senateDistrictId',
    'leadCompanyId',
    'contractMin',
    'contractMax',
    'disadvantaged',
    'lowIncome',
    'communityBenefits',
    'inactiveFilter',
];

function filtersFromUrl(sp: URLSearchParams): FilterValues {
    const f = { ...defaultFilters };

    for (const key of FILTER_PARAM_KEYS) {
        const val = sp.get(key);
        if (val !== null) {
            if (typeof f[key] === 'boolean') {
                (f as Record<string, unknown>)[key] = val === '1' || val === 'true';
            } else {
                (f as Record<string, unknown>)[key] = val;
            }
        }
    }

    return f;
}

function buildApiParams(
    page: number,
    search: string,
    filters: FilterValues,
    sort: string | undefined,
    limit: number,
    inactiveScopeAdminId?: string | null,
): URLSearchParams {
    const params = new URLSearchParams({
        page:  String(page),
        limit: String(limit),
    });

    if (search.trim()) params.set('search', search.trim());
    if (sort) params.set('sort', sort);

    const fp = filtersToParams(filters);
    for (const [key, value] of Object.entries(fp)) params.set(key, value);

    if (filters.inactiveFilter && inactiveScopeAdminId) {
        params.set('inactiveScope', inactiveScopeAdminId);
    }

    return params;
}

// ─── Props ───────────────────────────────────────────────────────────
interface ProjectsListContainerProps {
    /** Sidebar prefilter id ('all-projects' | 'recently-added' | 'recently-completed').
     *  Anything not in SORTABLE_PREFILTERS is treated as the default (no sort param). */
    activePrefilter?: string;
    categoryFilter?: string | null;
    onClearFilter?: () => void;
    searchTerm?: string;
    onSearchTermChange?: (term: string) => void;
}

export function ProjectsListContainer({
                                          activePrefilter = 'all-projects',
                                          categoryFilter,
                                          onClearFilter,
                                          searchTerm = '',
                                          onSearchTermChange,
                                      }: ProjectsListContainerProps) {
    const router        = useRouter();
    const pathname      = usePathname();
    const searchParams  = useSearchParams();
    const { data: session } = useSession();

    // ── Admin visibility ─────────────────────────────────────────────
    const userGroups: string[] = (session?.user as { groups?: string[] })?.groups ?? [];
    const userOrg: string | null = (session?.user as { organization?: string | null })?.organization ?? null;
    const isMasterAdmin   = userGroups.includes('MasterAdmin');
    const isProgramAdmin  = userGroups.includes('ProgramAdmin');
    const canViewInactive = isMasterAdmin || isProgramAdmin;

    const inactiveScopeAdminId: string | null =
        isProgramAdmin && !isMasterAdmin ? userOrg ?? null : null;

    // Sort key derived from the sidebar prefilter — undefined means "default order".
    const sortParam = SORTABLE_PREFILTERS.has(activePrefilter) ? activePrefilter : undefined;
    const activeLimit = sortParam ? SORT_VIEW_LIMIT : ITEMS_PER_PAGE;

    // ── Local state ──────────────────────────────────────────────────
    const [filters,        setFilters]       = useState<FilterValues>(() => filtersFromUrl(searchParams));
    const [inputValue,     setInputValue]    = useState(searchParams.get('search') ?? searchTerm);
    const [searchKeyword,  setSearchKeyword] = useState(searchParams.get('search') ?? searchTerm);

    const [projects,    setProjects]    = useState<Project[]>([]);
    const [loading,     setLoading]     = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages,  setTotalPages]  = useState(1);
    const [totalCount,  setTotalCount]  = useState(0);

    const [lookups, setLookups] = useState<LookupData | null>(null);

    const isInitialMount        = useRef(true);
    const prevSearchTerm        = useRef(searchTerm);
    const onSearchTermChangeRef = useRef(onSearchTermChange);

    useEffect(() => {
        onSearchTermChangeRef.current = onSearchTermChange;
    }, [onSearchTermChange]);

    // ── Fetch lookups once ───────────────────────────────────────────
    useEffect(() => {
        let cancelled = false;

        fetch('/api/projectsList/lookups')
            .then((r) => r.json())
            .then((data) => {
                if (!cancelled && !data.error) setLookups(data);
            })
            .catch(console.error);

        return () => { cancelled = true; };
    }, []);

    // ── Sync external searchTerm prop → local input ──────────────────
    useEffect(() => {
        if (searchTerm === prevSearchTerm.current) return;
        prevSearchTerm.current = searchTerm;

        const frame = window.requestAnimationFrame(() => setInputValue(searchTerm));
        return () => window.cancelAnimationFrame(frame);
    }, [searchTerm]);

    // ── Debounced search ─────────────────────────────────────────────
    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchKeyword(inputValue);
            onSearchTermChangeRef.current?.(inputValue);
        }, 300);

        return () => clearTimeout(timer);
    }, [inputValue]);

    // ── Sync state → URL (skip first render) ────────────────────────
    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }

        const params = new URLSearchParams(window.location.search);
        params.delete('search');
        for (const key of FILTER_PARAM_KEYS) params.delete(key);

        if (searchKeyword.trim()) params.set('search', searchKeyword.trim());

        const fp = filtersToParams(filters);
        for (const [key, value] of Object.entries(fp)) params.set(key, value);

        const queryString = params.toString();
        const nextUrl    = queryString ? `${pathname}?${queryString}` : pathname;
        const currentUrl = `${window.location.pathname}${window.location.search}`;

        if (nextUrl !== currentUrl) {
            router.replace(nextUrl, { scroll: false });
        }
    }, [searchKeyword, filters, pathname, router]);

    // ── Fetch helper ─────────────────────────────────────────────────
    const fetchProjects = useCallback(
        async (page: number, search: string, f: FilterValues) => {
            const res = await fetch(
                `/api/projectsList?${buildApiParams(page, search, f, sortParam, activeLimit, inactiveScopeAdminId)}`,
            );
            return res.json();
        },
        [inactiveScopeAdminId, sortParam, activeLimit],
    );

    // ── Fetch projects ───────────────────────────────────────────────
    useEffect(() => {
        let cancelled = false;

        const frame = window.requestAnimationFrame(() => {
            setLoading(true);

            void fetchProjects(currentPage, searchKeyword, filters)
                .then((data) => {
                    if (cancelled) return;

                    if (data.projects && Array.isArray(data.projects)) {
                        setProjects(data.projects);

                        if (sortParam) {
                            // Quick-glance views: show exactly what came back
                            // (≤ 25), no further pagination.
                            setTotalPages(1);
                            setTotalCount(data.projects.length);
                        } else {
                            setTotalPages(data.totalPages ?? 1);
                            setTotalCount(data.total ?? 0);
                        }
                    }
                })
                .catch(console.error)
                .finally(() => {
                    if (!cancelled) setLoading(false);
                });
        });

        return () => {
            cancelled = true;
            window.cancelAnimationFrame(frame);
        };
    }, [currentPage, searchKeyword, filters, fetchProjects, sortParam]);

    // ── Reset to page 1 on filter/search/category/view change ───────
    useEffect(() => {
        const frame = window.requestAnimationFrame(() => setCurrentPage(1));
        return () => window.cancelAnimationFrame(frame);
    }, [searchKeyword, categoryFilter, filters, sortParam]);

    const buildFilterParams = useCallback(
        () => buildApiParams(1, searchKeyword, filters, sortParam, activeLimit, inactiveScopeAdminId),
        [searchKeyword, filters, sortParam, activeLimit, inactiveScopeAdminId],
    );

    const handleRemoveFilter = (key: keyof FilterValues) => {
        setFilters((prev) => ({
            ...prev,
            [key]: typeof prev[key] === 'boolean' ? false : '',
        }));
    };

    // ── Toolbar ──────────────────────────────────────────────────────
    const toolbar = (
        <>
            <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                    type="text"
                    placeholder="Search all projects..."
                    className="w-full border-0 bg-transparent py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                />
            </div>

            <ProjectFilters
                filters={filters}
                onFiltersChange={setFilters}
                canViewInactive={canViewInactive}
            />

            <ProjectExport buildFilterParams={buildFilterParams} />
        </>
    );

    // ── Filter pills ─────────────────────────────────────────────────
    const filterPills = (
        <FilterPills
            filters={filters}
            lookups={lookups}
            onRemove={handleRemoveFilter}
            onClearAll={() => setFilters(defaultFilters)}
        />
    );

    // ── Inactive banner ──────────────────────────────────────────────
    const inactiveBanner = filters.inactiveFilter ? (
        <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <EyeOff className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
                {filters.inactiveFilter === 'all' ? (
                    <>
                        <strong>All projects</strong> — including unpublished.{' '}
                        {inactiveScopeAdminId ? 'Scoped to your organization.' : ''}
                    </>
                ) : (
                    <>
                        <strong>Unpublished projects only</strong> — hidden from the public.{' '}
                        {inactiveScopeAdminId ? '' : ''}
                    </>
                )}
            </span>
        </div>
    ) : null;

    return (
        <>
            {inactiveBanner}

            <ProjectsList
                projects={projects}
                loading={loading}
                totalCount={totalCount}
                currentPage={currentPage}
                totalPages={totalPages}
                itemsPerPage={activeLimit}
                onPageChange={setCurrentPage}
                categoryFilter={categoryFilter}
                onClearFilter={onClearFilter}
                toolbar={toolbar}
                filterPills={filterPills}
                userOrganization={session?.user?.organization ?? null}
            />
        </>
    );
}