// app/api/projectsList/_filters.ts

const SORT_OPTIONS = new Set(['recently-added', 'recently-completed']);


/** The "recent" views are quick-glance lists, capped at this many projects. */
export const RECENT_LIMIT = 25;

export function getSort(sp: URLSearchParams): string {
    const raw = sp.get('sort')?.trim() ?? '';
    return SORT_OPTIONS.has(raw) ? raw : '';
}

export function orderByClause(sort: string, nearActive = false): string {
    // With a location chosen and no other order, nearest projects come first
    if (!sort && nearActive) return 'near.DISTANCE_M ASC, p.PROJECT_ID DESC';
    if (sort === 'recently-added') return 'p.PROJECT_START_DATE DESC, p.PROJECT_ID DESC';
    if (sort === 'recently-completed') return 'p.PROJECT_END_DATE DESC, p.PROJECT_ID DESC';
    return 'p.PROJECT_ID DESC';
}

// Visitor-chosen order, sent as ?orderBy=. Matches SORT_FIELDS in
// ProjectsList_Sort.tsx. `r` is the finished list query, so these are its output
// columns. Blank dates and amounts always go last; $0 counts as blank because
// the cards show it as a dash.
const ORDER_CLAUSES: Record<string, string> = {
    'start-desc':  'r.START_DATE DESC NULLS LAST',
    'start-asc':   'r.START_DATE ASC NULLS LAST',
    'end-desc':    'r.END_DATE DESC NULLS LAST',
    'end-asc':     'r.END_DATE ASC NULLS LAST',
    'name-asc':    'LOWER(TRIM(r.PROJECT_NAME)) ASC NULLS LAST',
    'name-desc':   'LOWER(TRIM(r.PROJECT_NAME)) DESC NULLS LAST',
    'amount-desc': 'NULLIF(r.COMMITED_FUNDING_AMT, 0) DESC NULLS LAST',
    'amount-asc':  'NULLIF(r.COMMITED_FUNDING_AMT, 0) ASC NULLS LAST',
    // Only offered while a location is chosen
    'distance-asc': 'r.DISTANCE_M ASC NULLS LAST',
};

/** Empty when the visitor hasn't chosen an order. */
export function chosenOrderClause(sp: URLSearchParams): string {
    const raw = sp.get('orderBy')?.trim() ?? '';
    if (raw === 'distance-asc' && !parseNear(sp)) return '';
    return Object.hasOwn(ORDER_CLAUSES, raw) ? `${ORDER_CLAUSES[raw]}, r.PROJECT_ID DESC` : '';
}

// Escapes a value for a single-quoted Snowflake string. Backslash is an escape
// character there, so it must be escaped as well as the quote.
export function safeStr(v: string) {
    return v.replace(/\\/g, '\\\\').replace(/'/g, "''");
}
function safeFloat(v: string) {
    const n = parseFloat(v.replace(/[$,]/g, ''));
    return Number.isFinite(n) ? n : null;
}

// Multi-select ID filters. Accepts ?key=1, ?key=1,2,3 and ?key=1&key=2.
// Anything that isn't a whole number is ignored.
function idList(sp: URLSearchParams, key: string): number[] {
    const ids = sp
        .getAll(key)
        .flatMap((v) => v.split(','))
        .map((v) => v.trim())
        .filter((v) => /^\d{1,15}$/.test(v))
        .map(Number);
    return [...new Set(ids)].slice(0, 200);
}

/** Checkbox filters, sent as ?key=1. The lookups route counts with these too. */
export const FLAG_CONDITIONS: Record<string, string> = {
    disadvantaged:     'p.CPUC_DAC = 1',
    lowIncome:         'p.CPUC_LI = 1',
    communityBenefits: 'p.COMMUNITY_BENEFITS = 1',
    outsideFunding:    '(fd.MATCH_FUNDING > 0 OR fd.LEVERAGED_FUNDS > 0)',
    standards:         'p.STANDARDS = 1',
    cybersecurity:     'p.CYBER_SECURITY_CONSIDERATIONS = 1',
    workpaper:         'p.IS_ENERGY_EFFICIENCY_WORKPAPER_PRODUCED = 1',
};

/** Start date to end date (the planned end, if unfinished). Every valid pair fits exactly one. */
export const LENGTH_CONDITIONS: Record<string, string> = {
    short:  '(p.PROJECT_END_DATE >= p.PROJECT_START_DATE AND p.PROJECT_END_DATE < DATEADD(year, 2, p.PROJECT_START_DATE))',
    medium: '(p.PROJECT_END_DATE >= DATEADD(year, 2, p.PROJECT_START_DATE) AND p.PROJECT_END_DATE <= DATEADD(year, 4, p.PROJECT_START_DATE))',
    long:   '(p.PROJECT_END_DATE > DATEADD(year, 4, p.PROJECT_START_DATE))',
};

/** Each role an organization can have, as (COMPANY_ID, PROJECT_ID) pairs. */
export function organizationRoleQueries(t: string): Record<string, string> {
    return {
        lead: `
            SELECT q.PROJECT_LEAD_COMPANY_ID AS COMPANY_ID, q.PROJECT_ID
            FROM ${t}.PROJECT q
            WHERE q.PROJECT_LEAD_COMPANY_ID IS NOT NULL`,
        partner: `
            SELECT x.COMPANY_COMPANY_ID AS COMPANY_ID, q.PROJECT_ID
            FROM ${t}.PROJECT_DETAIL_HAS_PARTNER x
            JOIN ${t}.PROJECT q ON q.PROJECT_DETAIL_PROJECT_DETAIL_ID = x.PROJECT_DETAIL_PROJECT_DETAIL_ID`,
        funder: `
            SELECT x.COMPANY_COMPANY_ID AS COMPANY_ID, q.PROJECT_ID
            FROM ${t}.FINANCE_DETAIL_HAS_MATCH_FUNDING_PARTNER x
            JOIN ${t}.PROJECT q ON q.FINANCE_DETAIL_FINANCE_DETAIL_ID = x.FINANCE_DETAIL_FINANCE_DETAIL_ID`,
    };
}

// ── Projects near a city or ZIP code ──────────────────────────────────
// ?near=zip:95811 or ?near=place:0664000 (a Census place GEOID), with
// ?radius= in miles. The point comes from GAZETTEER_LOCATION, loaded from the
// Census Gazetteer files (see sql/gazetteer_setup.sql).

export const RADIUS_MILES = [10, 25, 50, 100] as const;
export const DEFAULT_RADIUS_MILES = 25;
export const METERS_PER_MILE = 1609.344;

// Same California bounds as the Project Map. They also rule out 0,0 placeholders.
const CA_BOUNDS = { latMin: 32.0, latMax: 42.5, lngMin: -125.0, lngMax: -114.0 };

export type NearLocation = { kind: 'zip' | 'place'; code: string };

/** Accepts zip:95811, zip:95811-5226 and zip:958115226 (all mean 95811). */
export function parseNearValue(raw: string | null | undefined): NearLocation | null {
    const m = /^(zip|place):([\d-]{5,10})$/.exec(raw?.trim() ?? '');
    if (!m) return null;
    const digits = m[2].replace(/-/g, '');
    if (m[1] === 'zip') return /^\d{5}(\d{4})?$/.test(digits) ? { kind: 'zip', code: digits.slice(0, 5) } : null;
    return /^\d{7}$/.test(digits) ? { kind: 'place', code: digits } : null;
}

export function parseNear(sp: URLSearchParams): NearLocation | null {
    return parseNearValue(sp.get('near'));
}

export function parseRadius(sp: URLSearchParams): number {
    const n = Number(sp.get('radius'));
    return (RADIUS_MILES as readonly number[]).includes(n) ? n : DEFAULT_RADIUS_MILES;
}

/**
 * INNER JOIN that keeps projects with any eligible location inside the radius,
 * one row per project, with DISTANCE_M = meters to its nearest location.
 * Needs `p` = PROJECT. kind and code are validated above, so they are safe to inline.
 */
export function nearbyJoin(sp: URLSearchParams, t: string): string | null {
    const near = parseNear(sp);
    if (!near) return null;
    const meters = parseRadius(sp) * METERS_PER_MILE;
    const site = 'ST_MAKEPOINT(a.LONGITUDE_X, a.LATITUDE_Y)';
    return `INNER JOIN (
            SELECT pha.PROJECT_PROJECT_ID AS PROJECT_ID,
                   MIN(ST_DISTANCE(${site}, o.POINT)) AS DISTANCE_M
            FROM ${t}.PROJECT_HAS_ADDRESS pha
            INNER JOIN ${t}.ADDRESS a ON a.ADDRESS_ID = pha.ADDRESS_ADDRESS_ID
            CROSS JOIN (
                SELECT ST_MAKEPOINT(g.LONGITUDE, g.LATITUDE) AS POINT
                FROM ${t}.GAZETTEER_LOCATION g
                WHERE g.KIND = '${near.kind}' AND g.CODE = '${near.code}'
                LIMIT 1
            ) o
            WHERE COALESCE(pha.IS_ACTIVE, 1) = 1
              AND COALESCE(a.IS_ACTIVE, 1) = 1
              AND a.LATITUDE_Y IS NOT NULL
              AND a.LONGITUDE_X IS NOT NULL
              AND NOT (a.LATITUDE_Y = 0 AND a.LONGITUDE_X = 0)
              AND a.LATITUDE_Y BETWEEN ${CA_BOUNDS.latMin} AND ${CA_BOUNDS.latMax}
              AND a.LONGITUDE_X BETWEEN ${CA_BOUNDS.lngMin} AND ${CA_BOUNDS.lngMax}
              AND ST_DWITHIN(${site}, o.POINT, ${meters})
            GROUP BY pha.PROJECT_PROJECT_ID
        ) near ON near.PROJECT_ID = p.PROJECT_ID`;
}

function yearParam(sp: URLSearchParams, key: string): number | null {
    const v = sp.get(key)?.trim() ?? '';
    return /^\d{4}$/.test(v) ? Number(v) : null;
}

/** WHERE conditions for the current search, filters and sort. Combine with AND. */
export function buildFilterWheres(sp: URLSearchParams, t: string, leadAlias: string): string[] {
    const wheres: string[] = [];
    const sort = getSort(sp);

    // ── "Recently started" scope (id is still 'recently-added') ──
    // Active projects that have already begun. Blank start dates drop out too.
    if (sort === 'recently-added') {
        wheres.push("LOWER(TRIM(p.PROJECT_STATUS)) = 'active'");
        wheres.push('p.PROJECT_START_DATE <= CURRENT_TIMESTAMP()');
    }

    // ── "Recently completed" scope ──
    // Closed or Ended, with an end date that has passed. Cancelled projects are
    // left out because they stopped without finishing.
    if (sort === 'recently-completed') {
        wheres.push("LOWER(TRIM(p.PROJECT_STATUS)) IN ('closed', 'ended')");
        wheres.push('p.PROJECT_END_DATE <= CURRENT_TIMESTAMP()');
    }

    // ── Text search ──
    const search = sp.get('search')?.trim();
    if (search) {
        // CONTAINS rather than LIKE, so % and _ are matched literally
        const s = safeStr(search.toLowerCase());
        const cols = [
            'p.PROJECT_NAME',
            'p.PROJECT_NUMBER',
            `${leadAlias}.COMPANY_NAME`,
            'p.PERSON_CONTACT_FIRST_NAME',
            'p.PERSON_CONTACT_LAST_NAME',
        ];
        wheres.push(`(${cols.map((col) => `CONTAINS(LOWER(${col}), '${s}')`).join(' OR ')})`);
    }

    // ── Direct filters on PROJECT (multi-select) ──
    // Options within one filter are OR'd; separate filters are AND'd.

    const directFilters: [param: string, column: string][] = [
        ['projectTypeId',      'p.PROJECT_TYPE_PROJECT_TYPE_ID'],
        ['programAdminId',     'p.PROGRAM_ADMIN_PROGRAM_ADMIN_ID'],
        ['investmentPeriodId', 'p.INVESTMENT_PROGRAM_PERIOD_PERIOD_ID'],
        ['leadCompanyId',      'p.PROJECT_LEAD_COMPANY_ID'],
        ['assemblyDistrictId', 'p.LEGISLATIVE_DISTRICT_ASSEMBLY_DISTRICT_AFTER_REDISTRICTED_ID'],
        ['senateDistrictId',   'p.LEGISLATIVE_DISTRICT_SENATE_DISTRICT_AFTER_REDISTRICTED_ID'],
    ];
    for (const [param, column] of directFilters) {
        const ids = idList(sp, param);
        if (ids.length) wheres.push(`${column} IN (${ids.join(', ')})`);
    }

    // Status is text, so multiple values are repeated: ?status=Active&status=Closed
    const statuses = sp.getAll('status').map((v) => v.trim().toLowerCase()).filter(Boolean);
    if (statuses.length) {
        wheres.push(`LOWER(TRIM(p.PROJECT_STATUS)) IN (${statuses.map((v) => `'${safeStr(v)}'`).join(', ')})`);
    }

    // ── Checkboxes ──

    for (const [key, condition] of Object.entries(FLAG_CONDITIONS)) {
        if (sp.get(key) === '1') wheres.push(condition);
    }

    // ── Timeline ──


    let from = yearParam(sp, 'activeFrom');
    let to = yearParam(sp, 'activeTo');
    if (from !== null && to !== null && from > to) [from, to] = [to, from];
    if (from !== null) wheres.push(`YEAR(p.PROJECT_END_DATE) >= ${from}`);
    if (to !== null) wheres.push(`YEAR(p.PROJECT_START_DATE) <= ${to}`);

    const lengths = [...new Set(sp.getAll('projectLength').flatMap((v) => v.split(',')))]
        .filter((v) => Object.hasOwn(LENGTH_CONDITIONS, v))
        .map((v) => LENGTH_CONDITIONS[v]);
    if (lengths.length) wheres.push(`(${lengths.join(' OR ')})`);


    const organizationIds = idList(sp, 'organizationId');
    if (organizationIds.length) {
        const roleQueries = organizationRoleQueries(t);
        const chosen = sp
            .getAll('organizationRole')
            .flatMap((v) => v.split(','))
            .filter((v) => Object.hasOwn(roleQueries, v));
        const roles = chosen.length ? [...new Set(chosen)] : Object.keys(roleQueries);
        wheres.push(`p.PROJECT_ID IN (
            SELECT r.PROJECT_ID FROM (${roles.map((r) => roleQueries[r]).join('\n            UNION ALL')}
            ) r
            WHERE r.COMPANY_ID IN (${organizationIds.join(', ')})
        )`);
    }


    const contractMin = safeFloat(sp.get('contractMin') ?? '');
    if (contractMin !== null) wheres.push(`fd.COMMITED_FUNDING_AMT >= ${contractMin}`);

    const contractMax = safeFloat(sp.get('contractMax') ?? '');
    if (contractMax !== null) wheres.push(`fd.COMMITED_FUNDING_AMT <= ${contractMax}`);



    const junctionFilters: [param: string, table: string, fk: string, parent: string, column: string][] = [
        ['investmentAreaId', 'PROJECT_HAS_INVESTMENT_AREA',
            'PROJECT_PROJECT_ID', 'p.PROJECT_ID', 'INVESTMENT_AREA_INVESTMENT_AREA_ID'],
        ['developmentStageId', 'PROJECT_HAS_DEVELOPMENT_STAGE',
            'PROJECT_PROJECT_ID', 'p.PROJECT_ID', 'DEVELOPMENT_STAGE_DEVELOPMENT_STAGE_ID'],
        ['cpucProceedingId', 'PROJECT_HAS_CPUC_PROCEEDING',
            'PROJECT_PROJECT_ID', 'p.PROJECT_ID', 'CPUC_PROCEEDING_CPUC_PROCEEDING_ID'],
        ['businessClassId', 'PROJECT_DETAIL_HAS_BUSINESS_CLASSIFICATION',
            'PROJECT_DETAIL_PROJECT_DETAIL_ID', 'p.PROJECT_DETAIL_PROJECT_DETAIL_ID',
            'BUSINESS_CLASSIFICATION_BUSINESS_CLASSIFICATION_ID'],
        ['utilityServiceId', 'PROJECT_DETAIL_HAS_UTILITY_SERVICE_AREA',
            'PROJECT_DETAIL_PROJECT_DETAIL_ID', 'p.PROJECT_DETAIL_PROJECT_DETAIL_ID',
            'UTILITY_SERVICE_AREA_UTILITY_SERVICE_AREA_ID'],
    ];
    for (const [param, table, fk, parent, column] of junctionFilters) {
        const ids = idList(sp, param);
        if (ids.length) {
            wheres.push(`EXISTS (
            SELECT 1 FROM ${t}.${table} x
            WHERE x.${fk} = ${parent}
              AND x.${column} IN (${ids.join(', ')})
        )`);
        }
    }

    return wheres;
}