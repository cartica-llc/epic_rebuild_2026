// ─── components/projects_page/projectsList/ProjectsListContainer.tsx ───

'use client';

import { useEffect, useCallback, useMemo, useState, useRef } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Search, EyeOff } from 'lucide-react';
import { ProjectsList } from './ProjectsList';
import {
    ProjectFilters,
    FilterPills,
    countActiveFilters,
    defaultFilters,
    filtersFromParams,
    filtersToParams,
} from './ProjectsList_Filters';
import { parseOrderBy } from './ProjectsList_Sort';
import type { OrderBy } from './ProjectsList_Sort';
import { ProjectExport } from './ProjectsList_Export';
import { ShareResultsButton } from './ShareLinkButton';
import type { FilterValues, LookupData, NearLabel } from './ProjectsList_Filters';
import type { CardDate, Project } from './ProjectsList';

const ITEMS_PER_PAGE = 100;
const SORT_VIEW_LIMIT = 25;
const SORTABLE_PREFILTERS = new Set(['recently-added', 'recently-completed']);
// The date each view is sorted by, shown on its cards
const CARD_DATES: Record<string, CardDate> = {
    'recently-added': 'start',
    'recently-completed': 'end',
};
const FILTER_PARAM_KEYS = [...Object.keys(defaultFilters), 'leadCompanyId', 'orderBy'];

function buildApiParams(
    page: number,
    search: string,
    filters: FilterValues,
    sort: string | undefined,
    limit: number,
    orderBy: OrderBy,
    inactiveScopeAdminId?: string | null,
): URLSearchParams {
    const params = new URLSearchParams({
        page:  String(page),
        limit: String(limit),
    });

    if (search.trim()) params.set('search', search.trim());
    if (sort) params.set('sort', sort);
    if (orderBy) params.set('orderBy', orderBy);

    for (const [key, value] of filtersToParams(filters)) params.append(key, value);

    if (filters.inactiveFilter && inactiveScopeAdminId) {
        params.set('inactiveScope', inactiveScopeAdminId);
    }

    return params;
}

interface ProjectsListContainerProps {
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
    const userGroups: string[] = (session?.user as { groups?: string[] })?.groups ?? [];
    const userOrg: string | null = (session?.user as { organization?: string | null })?.organization ?? null;
    const isMasterAdmin   = userGroups.includes('MasterAdmin');
    const isProgramAdmin  = userGroups.includes('ProgramAdmin');
    const canViewInactive = isMasterAdmin || isProgramAdmin;

    const inactiveScopeAdminId: string | null =
        isProgramAdmin && !isMasterAdmin ? userOrg ?? null : null;
    const sortParam = SORTABLE_PREFILTERS.has(activePrefilter) ? activePrefilter : undefined;
    const activeLimit = sortParam ? SORT_VIEW_LIMIT : ITEMS_PER_PAGE;

    const [rawFilters,     setFilters]       = useState<FilterValues>(() => filtersFromParams(searchParams));

    const filters = useMemo<FilterValues>(
        () => (rawFilters.inactiveFilter && !canViewInactive ? { ...rawFilters, inactiveFilter: '' } : rawFilters),
        [rawFilters, canViewInactive],
    );

    const [chosenOrder, setChosenOrder] = useState(() => ({
        view: activePrefilter,
        value: parseOrderBy(searchParams.get('orderBy')),
    }));
    const chosenOrderBy: OrderBy = chosenOrder.view === activePrefilter ? chosenOrder.value : '';

    const [lookups, setLookups] = useState<LookupData | null>(null);
    const [lookupsFailed, setLookupsFailed] = useState(false);

    // Names of chosen locations by code; null = not recognized (from a shared link)
    const [nearLabels, setNearLabels] = useState<Record<string, string | null>>({});
    const nearLabel: NearLabel = filters.near ? nearLabels[filters.near] : undefined;

    // "Nearest first" only makes sense while a location is chosen
    const orderBy: OrderBy = chosenOrderBy === 'distance-asc' && !filters.near ? '' : chosenOrderBy;

    const cardDate: CardDate | undefined = orderBy.startsWith('start')
        ? 'start'
        : orderBy.startsWith('end')
            ? 'end'
            : CARD_DATES[activePrefilter];

    const [inputValue,     setInputValue]    = useState(searchParams.get('search') ?? searchTerm);
    const [searchKeyword,  setSearchKeyword] = useState(searchParams.get('search') ?? searchTerm);

    const [projects,    setProjects]    = useState<Project[]>([]);
    const [loading,     setLoading]     = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages,  setTotalPages]  = useState(1);
    const [totalCount,  setTotalCount]  = useState(0);

    const isInitialMount        = useRef(true);
    const prevSearchTerm        = useRef(searchTerm);
    const onSearchTermChangeRef = useRef(onSearchTermChange);

    useEffect(() => {
        onSearchTermChangeRef.current = onSearchTermChange;
    }, [onSearchTermChange]);

    useEffect(() => {
        let cancelled = false;

        fetch('/api/projectsList/lookups')
            .then((r) => r.json())
            .then((data) => {
                if (cancelled) return;
                if (data.error) setLookupsFailed(true);
                else setLookups(data);
            })
            .catch((err) => {
                console.error(err);
                if (!cancelled) setLookupsFailed(true);
            });

        return () => { cancelled = true; };
    }, []);

    // Look up the name of a location that came from a shared link
    const near = filters.near;
    useEffect(() => {
        if (!near || near in nearLabels) return;
        let cancelled = false;
        fetch(`/api/projectsList/locations?code=${encodeURIComponent(near)}`)
            .then((r) => (r.status === 404 ? { notFound: true } : r.json()))
            .then((data) => {
                if (cancelled) return;
                if (data.notFound) setNearLabels((prev) => ({ ...prev, [near]: null }));
                else if (data.location) setNearLabels((prev) => ({ ...prev, [near]: data.location.label }));
            })
            .catch(console.error);
        return () => { cancelled = true; };
    }, [near, nearLabels]);

    const clearNear = () => setFilters((prev) => ({ ...prev, near: '', radius: '' }));

    useEffect(() => {
        if (searchTerm === prevSearchTerm.current) return;
        prevSearchTerm.current = searchTerm;

        const frame = window.requestAnimationFrame(() => setInputValue(searchTerm));
        return () => window.cancelAnimationFrame(frame);
    }, [searchTerm]);


    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchKeyword(inputValue);
            onSearchTermChangeRef.current?.(inputValue);
        }, 300);

        return () => clearTimeout(timer);
    }, [inputValue]);

    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }

        const params = new URLSearchParams(window.location.search);
        params.delete('search');
        for (const key of FILTER_PARAM_KEYS) params.delete(key);

        if (searchKeyword.trim()) params.set('search', searchKeyword.trim());

        for (const [key, value] of filtersToParams(filters)) params.append(key, value);
        if (orderBy) params.set('orderBy', orderBy);

        const queryString = params.toString();
        const nextUrl    = queryString ? `${pathname}?${queryString}` : pathname;
        const currentUrl = `${window.location.pathname}${window.location.search}`;

        if (nextUrl !== currentUrl) {
            router.replace(nextUrl, { scroll: false });
        }
    }, [searchKeyword, filters, orderBy, pathname, router]);

    const fetchProjects = useCallback(
        async (page: number, search: string, f: FilterValues) => {
            const res = await fetch(
                `/api/projectsList?${buildApiParams(page, search, f, sortParam, activeLimit, orderBy, inactiveScopeAdminId)}`,
            );
            return res.json();
        },
        [inactiveScopeAdminId, sortParam, activeLimit, orderBy],
    );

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

    useEffect(() => {
        const frame = window.requestAnimationFrame(() => setCurrentPage(1));
        return () => window.cancelAnimationFrame(frame);
    }, [searchKeyword, categoryFilter, filters, sortParam, orderBy]);

    const buildFilterParams = useCallback(
        () => buildApiParams(1, searchKeyword, filters, sortParam, activeLimit, orderBy, inactiveScopeAdminId),
        [searchKeyword, filters, sortParam, activeLimit, orderBy, inactiveScopeAdminId],
    );

    const handleRemoveFilter = (key: keyof FilterValues, value?: string) => {
        if (key === 'near') {
            clearNear();
            return;
        }
        setFilters((prev) => {
            const current = prev[key];
            return {
                ...prev,
                [key]: Array.isArray(current)
                    ? current.filter((v) => v !== value)
                    : typeof current === 'boolean' ? false : '',
            };
        });
    };

    // What the drawer's live counts are based on: the search and filters
    const countQuery = useMemo(() => {
        const params = new URLSearchParams();
        if (searchKeyword.trim()) params.set('search', searchKeyword.trim());
        for (const [key, value] of filtersToParams(filters)) params.append(key, value);
        return params.toString();
    }, [searchKeyword, filters]);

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
                lookups={lookups}
                lookupsFailed={lookupsFailed}
                resultCount={totalCount}
                loadingResults={loading}
                canViewInactive={canViewInactive}
                nearLabel={nearLabel}
                countQuery={countQuery}
                onNearLabel={(code, label) => setNearLabels((prev) => ({ ...prev, [code]: label }))}
            />

            {/* Only once there's something to share beyond the full list */}
            {(countActiveFilters(filters) > 0 || searchKeyword.trim() !== '') && <ShareResultsButton />}

            <ProjectExport buildFilterParams={buildFilterParams} />
        </>
    );

    const filterPills = (
        <FilterPills
            filters={filters}
            lookups={lookups}
            nearLabel={nearLabel}
            onRemove={handleRemoveFilter}
            onClearAll={() => setFilters(defaultFilters)}
        />
    );

    // Shown in place of "No projects found." while a location is chosen
    const radius = filters.radius || '25';
    const nearEmptyState = filters.near ? (
        <div className="px-6 py-16 text-center text-sm text-slate-600">
            <p>
                {nearLabel === null
                    ? 'The location in this link wasn\u2019t recognized, so no projects can be matched to it.'
                    : `No projects within ${radius} miles of ${nearLabel ?? 'this location'}${countActiveFilters(filters) > 1 ? ' match your other filters' : ''}.`}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
                {nearLabel !== null && radius !== '100' && (
                    <button
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, radius: '100' }))}
                        className="font-medium text-slate-950 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                    >
                        Search within 100 miles
                    </button>
                )}
                <button
                    type="button"
                    onClick={clearNear}
                    className="font-medium text-slate-950 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                >
                    Clear location
                </button>
            </div>
        </div>
    ) : undefined;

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
                cardDate={cardDate}
                orderBy={orderBy}
                onOrderByChange={(value) => setChosenOrder({ view: activePrefilter, value })}
                nearActive={!!filters.near}
                emptyState={nearEmptyState}
            />
        </>
    );
}