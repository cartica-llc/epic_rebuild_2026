// app/api/projectsList/route.ts

import { NextResponse } from 'next/server';
import { query } from '@/lib/snowflake';
import {
    METERS_PER_MILE, RECENT_LIMIT, buildFilterWheres, chosenOrderClause, getSort, nearbyJoin, orderByClause,
} from './_filters';

const DB     = process.env.SNOWFLAKE_DATABASE;
const SCHEMA = process.env.SNOWFLAKE_SCHEMA;


const S_MAX_AGE           = 60;
const STALE_WHILE_REVALIDATE = 30;

interface ProjectRow {
    PROJECT_ID: number;
    PROJECT_NUMBER: string | null;
    PROJECT_NAME: string | null;
    PROJECT_STATUS: string | null;
    COMPANY_NAME: string | null;
    COMMITED_FUNDING_AMT: number | null;
    INVESTMENT_AREAS: string | null;
    PROGRAM_ADMIN_ID: number | null;
    PERSON_CONTACT_FIRST_NAME: string | null;
    PERSON_CONTACT_LAST_NAME: string | null;
    INVESTMENT_PROGRAM_PERIOD_PERIOD_ID: number | null;
    CREATE_DATE: string | null;
    START_DATE: string | null;
    END_DATE: string | null;
    DISTANCE_M: number | null;
}

interface CountRow {
    TOTAL: number;
}

const ADMIN_MAP: Record<number, string> = {
    0: 'EPC',
    1: 'SCE',
    2: 'SDGE',
    3: 'PGE',
};

function positiveInt(v: string | null, fallback: number) {
    const n = parseInt(v ?? '', 10);
    return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

// ─── Dynamic query builder ────────────────────────────────────────────

function buildQuery(sp: URLSearchParams) {
    const t      = `${DB}.${SCHEMA}`;
    const joins: string[]  = [];
    const wheres: string[] = [];
    const inactiveFilter = sp.get('inactiveFilter')?.trim() ?? '';
    const inactiveScope  = sp.get('inactiveScope')?.trim()  ?? null;

    const orgToAdminId: Record<string, number> = {
        epc: 0, cec: 0, sce: 1, sdge: 2, sdg: 2, pge: 3, 'pg&e': 3,
    };

    if (inactiveFilter === 'all') {
        if (inactiveScope) {
            const scopedId = orgToAdminId[inactiveScope.toLowerCase()];
            if (scopedId !== undefined) wheres.push(`p.PROGRAM_ADMIN_PROGRAM_ADMIN_ID = ${scopedId}`);
        }
    } else if (inactiveFilter === 'inactive_only') {
        wheres.push('COALESCE(p.IS_ACTIVE, 1) = 0');
        if (inactiveScope) {
            const scopedId = orgToAdminId[inactiveScope.toLowerCase()];
            if (scopedId !== undefined) wheres.push(`p.PROGRAM_ADMIN_PROGRAM_ADMIN_ID = ${scopedId}`);
        }
    } else {
        wheres.push('COALESCE(p.IS_ACTIVE, 1) = 1');
    }

    joins.push(`LEFT JOIN ${t}.COMPANY c ON p.PROJECT_LEAD_COMPANY_ID = c.COMPANY_ID`);
    joins.push(`LEFT JOIN ${t}.FINANCE_DETAIL fd ON p.FINANCE_DETAIL_FINANCE_DETAIL_ID = fd.FINANCE_DETAIL_ID`);

    wheres.push(...buildFilterWheres(sp, t, 'c'));

    // Projects near a city or ZIP code. A join, so the count and every page use it too.
    const near = nearbyJoin(sp, t);
    if (near) joins.push(near);

    return {
        nearActive:  !!near,
        joinClause:  joins.join('\n        '),
        whereClause: wheres.length > 0 ? wheres.join('\n            AND ') : '1=1',
    };
}

function mapRow(r: ProjectRow) {
    return {
        id:                r.PROJECT_ID,
        code:              r.PROJECT_NUMBER ?? '',
        name:              r.PROJECT_NAME   ?? '',
        location:          '',
        organizationShort: ADMIN_MAP[r.PROGRAM_ADMIN_ID ?? -1] ?? '',
        investmentArea:    r.INVESTMENT_AREAS ?? '',
        status:            r.PROJECT_STATUS  ?? '',
        committed:         r.COMMITED_FUNDING_AMT
            ? `$${r.COMMITED_FUNDING_AMT.toLocaleString()}`
            : '',
        projectLead:       r.COMPANY_NAME ?? '',
        imageKey:          r.PROJECT_NUMBER
            ? `${r.PROJECT_NUMBER.toLowerCase()}/${r.PROJECT_NUMBER.toLowerCase()}_main`
            : '',
        programAdminId:    r.PROGRAM_ADMIN_ID,
        startDate:         r.START_DATE,
        endDate:           r.END_DATE,
        // Straight-line miles to the project's nearest locations; only with ?near=
        distanceMiles:     r.DISTANCE_M == null ? null : Number(r.DISTANCE_M) / METERS_PER_MILE,
        INVESTMENT_PROGRAM_PERIOD_PERIOD_ID: r.INVESTMENT_PROGRAM_PERIOD_PERIOD_ID,
    };
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);


        const sort = getSort(searchParams);

        const page   = sort ? 1 : positiveInt(searchParams.get('page'), 1);
        const limit  = sort ? RECENT_LIMIT : Math.min(100, positiveInt(searchParams.get('limit'), 100));
        const offset = sort ? 0 : (page - 1) * limit;

        const t = `${DB}.${SCHEMA}`;
        const { joinClause, whereClause, nearActive } = buildQuery(searchParams);

        const listSql = `
                SELECT
                    p.PROJECT_ID,
                    p.PROJECT_NUMBER,
                    p.PROJECT_NAME,
                    p.PROJECT_STATUS,
                    p.PROGRAM_ADMIN_PROGRAM_ADMIN_ID AS PROGRAM_ADMIN_ID,
                    p.PERSON_CONTACT_FIRST_NAME,
                    p.PERSON_CONTACT_LAST_NAME,
                    p.INVESTMENT_PROGRAM_PERIOD_PERIOD_ID,
                    p.CREATE_DATE,
                    TO_CHAR(p.PROJECT_START_DATE, 'YYYY-MM-DD') AS START_DATE,
                    TO_CHAR(p.PROJECT_END_DATE, 'YYYY-MM-DD') AS END_DATE,
                    c.COMPANY_NAME,
                    fd.COMMITED_FUNDING_AMT,
                    ${nearActive ? 'near.DISTANCE_M' : 'NULL'} AS DISTANCE_M,
                    LISTAGG(DISTINCT ia.INVESTMENT_AREA_NAME, ', ')
                        WITHIN GROUP (ORDER BY ia.INVESTMENT_AREA_NAME) AS INVESTMENT_AREAS
                FROM ${t}.PROJECT p
                ${joinClause}
                LEFT JOIN ${t}.PROJECT_HAS_INVESTMENT_AREA pia ON p.PROJECT_ID = pia.PROJECT_PROJECT_ID
                LEFT JOIN ${t}.INVESTMENT_AREA ia ON pia.INVESTMENT_AREA_INVESTMENT_AREA_ID = ia.INVESTMENT_AREA_ID
                WHERE ${whereClause}
                GROUP BY
                    p.PROJECT_ID,
                    p.PROJECT_NUMBER,
                    p.PROJECT_NAME,
                    p.PROJECT_STATUS,
                    p.PROGRAM_ADMIN_PROGRAM_ADMIN_ID,
                    p.PERSON_CONTACT_FIRST_NAME,
                    p.PERSON_CONTACT_LAST_NAME,
                    p.INVESTMENT_PROGRAM_PERIOD_PERIOD_ID,
                    p.CREATE_DATE,
                    p.PROJECT_START_DATE,
                    p.PROJECT_END_DATE,
                    c.COMPANY_NAME,
                    fd.COMMITED_FUNDING_AMT${nearActive ? ',\n                    near.DISTANCE_M' : ''}`;

        const defaultOrder = `ORDER BY ${orderByClause(sort, nearActive)}`;
        const pageClause = `LIMIT ${limit} OFFSET ${offset}`;
        const chosenOrder = chosenOrderClause(searchParams);

        let pagedSql = `${listSql} ${defaultOrder} ${pageClause}`;
        if (chosenOrder) {

            pagedSql = sort
                ? `SELECT * FROM (${pagedSql}) r ORDER BY ${chosenOrder}`
                : `SELECT * FROM (${listSql}) r ORDER BY ${chosenOrder} ${pageClause}`;
        }

        const [rows, countRows] = (await Promise.all([
            query(pagedSql),
            query(`
                SELECT COUNT(DISTINCT p.PROJECT_ID) AS TOTAL
                FROM ${t}.PROJECT p
                ${joinClause}
                WHERE ${whereClause}
            `),
        ])) as [ProjectRow[], CountRow[]];

        const matched = countRows[0]?.TOTAL ?? 0;
        const total = sort ? Math.min(matched, RECENT_LIMIT) : matched;

        const res = NextResponse.json({
            projects:   rows.map(mapRow),
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        });

        const mayIncludeUnpublished = !!searchParams.get('inactiveFilter')?.trim();
        res.headers.set(
            'Cache-Control',
            mayIncludeUnpublished
                ? 'private, no-store'
                : `public, s-maxage=${S_MAX_AGE}, stale-while-revalidate=${STALE_WHILE_REVALIDATE}`,
        );

        return res;
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('Snowflake query error:', message);
        return NextResponse.json(
            { projects: [], total: 0, page: 1, limit: 100, totalPages: 0 },
            { status: 500 },
        );
    }
}