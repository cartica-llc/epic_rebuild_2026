// app/api/(snowflakePublic)/projectsList/counts/route.ts

import { NextResponse } from 'next/server';
import { query } from '@/lib/snowflake';
import {
    FLAG_CONDITIONS, LENGTH_CONDITIONS, buildFilterWheres, nearbyJoin, organizationRoleQueries,
} from '../_filters';

const DB = process.env.SNOWFLAKE_DATABASE;
const SCHEMA = process.env.SNOWFLAKE_SCHEMA;

interface CountRow { FACET: string; ID: string | null; CNT: number }

type Facet = {
    key: string;
    params: string[];
    select: (m: string, t: string, sp: URLSearchParams) => string;
};

const DIRECT: [string, string][] = [
    ['programAdminId',     'p.PROGRAM_ADMIN_PROGRAM_ADMIN_ID'],
    ['investmentPeriodId', 'p.INVESTMENT_PROGRAM_PERIOD_PERIOD_ID'],
    ['projectTypeId',      'p.PROJECT_TYPE_PROJECT_TYPE_ID'],
    ['assemblyDistrictId', 'p.LEGISLATIVE_DISTRICT_ASSEMBLY_DISTRICT_AFTER_REDISTRICTED_ID'],
    ['senateDistrictId',   'p.LEGISLATIVE_DISTRICT_SENATE_DISTRICT_AFTER_REDISTRICTED_ID'],
];

const JUNCTION: [string, string, string, string, string][] = [
    ['investmentAreaId', 'PROJECT_HAS_INVESTMENT_AREA', 'PROJECT_PROJECT_ID', 'p.PROJECT_ID', 'INVESTMENT_AREA_INVESTMENT_AREA_ID'],
    ['cpucProceedingId', 'PROJECT_HAS_CPUC_PROCEEDING', 'PROJECT_PROJECT_ID', 'p.PROJECT_ID', 'CPUC_PROCEEDING_CPUC_PROCEEDING_ID'],
    ['utilityServiceId', 'PROJECT_DETAIL_HAS_UTILITY_SERVICE_AREA', 'PROJECT_DETAIL_PROJECT_DETAIL_ID',
        'p.PROJECT_DETAIL_PROJECT_DETAIL_ID', 'UTILITY_SERVICE_AREA_UTILITY_SERVICE_AREA_ID'],
];

const FLAG_KEYS = Object.keys(FLAG_CONDITIONS);
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

const FACETS: Facet[] = [
    ...DIRECT.map(([key, column]): Facet => ({
        key,
        params: [key],
        select: (m, t) => `
            SELECT ${lit(key)} AS FACET, TO_VARCHAR(${column}) AS ID, COUNT(*) AS CNT
            FROM ${t}.PROJECT p JOIN ${m} ON ${m}.PROJECT_ID = p.PROJECT_ID
            GROUP BY 2`,
    })),
    ...JUNCTION.map(([key, table, fk, parent, column]): Facet => ({
        key,
        params: [key],
        select: (m, t) => `
            SELECT ${lit(key)} AS FACET, TO_VARCHAR(x.${column}) AS ID, COUNT(DISTINCT p.PROJECT_ID) AS CNT
            FROM ${t}.PROJECT p JOIN ${m} ON ${m}.PROJECT_ID = p.PROJECT_ID
            JOIN ${t}.${table} x ON x.${fk} = ${parent}
            GROUP BY 2`,
    })),
    {
        key: 'status',
        params: ['status'],
        select: (m, t) => `
            SELECT 'status' AS FACET, TRIM(p.PROJECT_STATUS) AS ID, COUNT(*) AS CNT
            FROM ${t}.PROJECT p JOIN ${m} ON ${m}.PROJECT_ID = p.PROJECT_ID
            WHERE TRIM(p.PROJECT_STATUS) <> ''
            GROUP BY 2`,
    },
    {
        key: 'organizationId',
        params: ['organizationId', 'leadCompanyId'],
        select: (m, t, sp) => {

            const all = organizationRoleQueries(t);
            const chosen = sp.getAll('organizationRole').flatMap((v) => v.split(',')).filter((v) => Object.hasOwn(all, v));
            const roles = chosen.length ? [...new Set(chosen)] : Object.keys(all);
            return `
            SELECT 'organizationId' AS FACET, TO_VARCHAR(r.COMPANY_ID) AS ID, COUNT(DISTINCT r.PROJECT_ID) AS CNT
            FROM (${roles.map((r) => all[r]).join('\n                UNION ALL')}
            ) r JOIN ${m} ON ${m}.PROJECT_ID = r.PROJECT_ID
            GROUP BY 2`;
        },
    },
    {
        key: 'projectLength',
        params: ['projectLength'],
        select: (m, t) => Object.entries(LENGTH_CONDITIONS).map(([k, condition]) => `
            SELECT 'projectLength' AS FACET, ${lit(k)} AS ID, COUNT_IF(${condition}) AS CNT
            FROM ${t}.PROJECT p JOIN ${m} ON ${m}.PROJECT_ID = p.PROJECT_ID`).join('\n        UNION ALL'),
    },
    {

        key: 'flags',
        params: FLAG_KEYS,
        select: (m, t, sp) => {
            const on = FLAG_KEYS.filter((k) => sp.get(k) === '1');
            return FLAG_KEYS.map((k) => {
                const conditions = [k, ...on.filter((o) => o !== k)].map((c) => FLAG_CONDITIONS[c]);
                return `
            SELECT 'flags' AS FACET, ${lit(k)} AS ID, COUNT_IF(${conditions.join(' AND ')}) AS CNT
            FROM ${t}.PROJECT p JOIN ${m} ON ${m}.PROJECT_ID = p.PROJECT_ID
            LEFT JOIN ${t}.FINANCE_DETAIL fd ON p.FINANCE_DETAIL_FINANCE_DETAIL_ID = fd.FINANCE_DETAIL_ID`;
            }).join('\n        UNION ALL');
        },
    },
    {

        key: 'years',
        params: ['activeFrom', 'activeTo'],
        select: (m, t) => `
            SELECT 'years' AS FACET,
                   YEAR(p.PROJECT_START_DATE) || '-' || YEAR(p.PROJECT_END_DATE) AS ID, COUNT(*) AS CNT
            FROM ${t}.PROJECT p JOIN ${m} ON ${m}.PROJECT_ID = p.PROJECT_ID
            WHERE p.PROJECT_START_DATE IS NOT NULL AND p.PROJECT_END_DATE IS NOT NULL
            GROUP BY 2`,
    },
];

function matchingProjects(sp: URLSearchParams, t: string) {
    const near = nearbyJoin(sp, t);
    const wheres = ['COALESCE(p.IS_ACTIVE, 1) = 1', ...buildFilterWheres(sp, t, 'c')];
    return `
        SELECT DISTINCT p.PROJECT_ID
        FROM ${t}.PROJECT p
        LEFT JOIN ${t}.COMPANY c ON p.PROJECT_LEAD_COMPANY_ID = c.COMPANY_ID
        LEFT JOIN ${t}.FINANCE_DETAIL fd ON p.FINANCE_DETAIL_FINANCE_DETAIL_ID = fd.FINANCE_DETAIL_ID
        ${near ?? ''}
        WHERE ${wheres.join('\n          AND ')}`;
}

export async function GET(request: Request) {
    try {
        const t = `${DB}.${SCHEMA}`;
        const sp = new URL(request.url).searchParams;
        for (const k of ['page', 'limit', 'orderBy', 'sort', 'inactiveFilter', 'inactiveScope']) sp.delete(k);

        const ctes: string[] = [`m_all AS (${matchingProjects(sp, t)})`];
        const selects: string[] = [`SELECT 'total' AS FACET, NULL AS ID, COUNT(*) AS CNT FROM m_all`];
        FACETS.forEach((facet, i) => {
            const inUse = facet.params.some((k) => sp.has(k));
            let base = 'm_all';
            if (inUse) {
                const without = new URLSearchParams(sp);
                facet.params.forEach((k) => without.delete(k));
                base = `m_${i}`;
                ctes.push(`${base} AS (${matchingProjects(without, t)})`);
            }
            selects.push(facet.select(base, t, sp));
        });

        const rows = (await query(`WITH ${ctes.join(',\n')}\n${selects.join('\n        UNION ALL')}`)) as CountRow[];

        const counts: Record<string, Record<string, number>> = {};
        let total = 0;
        for (const r of rows) {
            if (r.FACET === 'total') { total = Number(r.CNT); continue; }
            if (r.ID == null) continue;
            (counts[r.FACET] ??= {})[String(r.ID)] = Number(r.CNT);
        }

        const runningByYear: Record<string, number> = {};
        for (const [pair, n] of Object.entries(counts.years ?? {})) {
            const [from, to] = pair.split('-').map(Number);
            if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
            for (let y = Math.max(2000, from); y <= Math.min(2050, to); y++) runningByYear[y] = (runningByYear[y] ?? 0) + n;
        }
        delete counts.years;

        const res = NextResponse.json({ total, counts, runningByYear });
        res.headers.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=30');
        return res;
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('Filter counts error:', message);
        return NextResponse.json({ error: 'Failed to load counts' }, { status: 500 });
    }
}