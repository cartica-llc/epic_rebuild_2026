// app/api/projectsList/lookups/route.ts

import { NextResponse } from 'next/server';
import { query } from '@/lib/snowflake';
import { FLAG_CONDITIONS, LENGTH_CONDITIONS, organizationRoleQueries } from '../_filters';

const DB = process.env.SNOWFLAKE_DATABASE;
const SCHEMA = process.env.SNOWFLAKE_SCHEMA;

interface LookupRow { ID: number; NAME: string; CNT: number; }
interface StatusRow { NAME: string; CNT: number; }
type SummaryRow = Record<string, number | null>;

const PUBLISHED = 'COALESCE(p.IS_ACTIVE, 1) = 1';

const countIf = (condition: string, alias: string) =>
    `COUNT(DISTINCT CASE WHEN ${condition} THEN p.PROJECT_ID END) AS ${alias}`;

export async function GET() {
    try {
        const t = `${DB}.${SCHEMA}`;


        const direct = (table: string, id: string, name: string, projectFk: string, orderBy = 'NAME') =>
            query(`
                SELECT l.${id} AS ID, l.${name} AS NAME, COUNT(DISTINCT p.PROJECT_ID) AS CNT
                FROM ${t}.${table} l
                LEFT JOIN ${t}.PROJECT p ON p.${projectFk} = l.${id} AND ${PUBLISHED}
                GROUP BY l.${id}, l.${name}
                ORDER BY ${orderBy}
            `);

        const viaJunction = (
            table: string, id: string, name: string,
            junction: string, junctionFk: string, junctionParent: string, projectKey: string,
        ) =>
            query(`
                SELECT l.${id} AS ID, l.${name} AS NAME, COUNT(DISTINCT p.PROJECT_ID) AS CNT
                FROM ${t}.${table} l
                LEFT JOIN ${t}.${junction} x ON x.${junctionFk} = l.${id}
                LEFT JOIN ${t}.PROJECT p ON p.${projectKey} = x.${junctionParent} AND ${PUBLISHED}
                GROUP BY l.${id}, l.${name}
                ORDER BY NAME
            `);

        const [
            investmentAreas,
            projectTypes,
            developmentStages,
            projectStatuses,
            programAdmins,
            businessClassifications,
            investmentProgramPeriods,
            cpucProceedings,
            utilityServiceAreas,
            assemblyDistricts,
            senateDistricts,
            leadCompanies,
            summaryRows,
            organizations,
            datePairs,
        ] = await Promise.all([
            viaJunction('INVESTMENT_AREA', 'INVESTMENT_AREA_ID', 'INVESTMENT_AREA_NAME',
                'PROJECT_HAS_INVESTMENT_AREA', 'INVESTMENT_AREA_INVESTMENT_AREA_ID',
                'PROJECT_PROJECT_ID', 'PROJECT_ID'),
            direct('PROJECT_TYPE', 'PROJECT_TYPE_ID', 'PROJECT_TYPE_NAME', 'PROJECT_TYPE_PROJECT_TYPE_ID'),
            viaJunction('DEVELOPMENT_STAGE', 'DEVELOPMENT_STAGE_ID', 'DEVELOPMENT_STAGE_NAME',
                'PROJECT_HAS_DEVELOPMENT_STAGE', 'DEVELOPMENT_STAGE_DEVELOPMENT_STAGE_ID',
                'PROJECT_PROJECT_ID', 'PROJECT_ID'),
            query(`
                SELECT p.PROJECT_STATUS AS NAME, COUNT_IF(${PUBLISHED}) AS CNT
                FROM ${t}.PROJECT p
                WHERE p.PROJECT_STATUS IS NOT NULL
                GROUP BY p.PROJECT_STATUS
                ORDER BY NAME
            `),
            direct('PROGRAM_ADMIN', 'PROGRAM_ADMIN_ID', 'PROGRAM_ADMIN_NAME', 'PROGRAM_ADMIN_PROGRAM_ADMIN_ID'),
            viaJunction('BUSINESS_CLASSIFICATION', 'BUSINESS_CLASSIFICATION_ID', 'BUSINESS_CLASSIFICATION_NAME',
                'PROJECT_DETAIL_HAS_BUSINESS_CLASSIFICATION', 'BUSINESS_CLASSIFICATION_BUSINESS_CLASSIFICATION_ID',
                'PROJECT_DETAIL_PROJECT_DETAIL_ID', 'PROJECT_DETAIL_PROJECT_DETAIL_ID'),
            direct('INVESTMENT_PROGRAM_PERIOD', 'PERIOD_ID', 'PERIOD_NAME', 'INVESTMENT_PROGRAM_PERIOD_PERIOD_ID'),
            query(`
                SELECT l.CPUC_PROCEEDING_ID AS ID,
                       CONCAT('[', l.CPUC_PROCEEDING_NUMBER, '] - ', l.CPUC_PROCEEDING_DESC) AS NAME,
                       COUNT(DISTINCT p.PROJECT_ID) AS CNT
                FROM ${t}.CPUC_PROCEEDING l
                LEFT JOIN ${t}.PROJECT_HAS_CPUC_PROCEEDING x
                    ON x.CPUC_PROCEEDING_CPUC_PROCEEDING_ID = l.CPUC_PROCEEDING_ID
                LEFT JOIN ${t}.PROJECT p ON p.PROJECT_ID = x.PROJECT_PROJECT_ID AND ${PUBLISHED}
                GROUP BY l.CPUC_PROCEEDING_ID, l.CPUC_PROCEEDING_NUMBER, l.CPUC_PROCEEDING_DESC
                ORDER BY l.CPUC_PROCEEDING_NUMBER
            `),
            viaJunction('UTILITY_SERVICE_AREA', 'UTILITY_SERVICE_AREA_ID', 'UTILITY_SERVICE_AREA_NAME',
                'PROJECT_DETAIL_HAS_UTILITY_SERVICE_AREA', 'UTILITY_SERVICE_AREA_UTILITY_SERVICE_AREA_ID',
                'PROJECT_DETAIL_PROJECT_DETAIL_ID', 'PROJECT_DETAIL_PROJECT_DETAIL_ID'),
            direct('ASSEMBLY_DISTRICT', 'ASSEMBLY_DISTRICT_ID', 'ASSEMBLY_DISTRICT_ID',
                'LEGISLATIVE_DISTRICT_ASSEMBLY_DISTRICT_AFTER_REDISTRICTED_ID', 'ID'),
            direct('SENATE_DISTRICT', 'SENATE_DISTRICT_ID', 'SENATE_DISTRICT_ID',
                'LEGISLATIVE_DISTRICT_SENATE_DISTRICT_AFTER_REDISTRICTED_ID', 'ID'),
            query(`
                SELECT c.COMPANY_ID AS ID, c.COMPANY_NAME AS NAME, COUNT(DISTINCT p.PROJECT_ID) AS CNT
                FROM ${t}.COMPANY c
                INNER JOIN ${t}.PROJECT p ON p.PROJECT_LEAD_COMPANY_ID = c.COMPANY_ID
                WHERE c.COMPANY_NAME IS NOT NULL
                  AND ${PUBLISHED}
                GROUP BY c.COMPANY_ID, c.COMPANY_NAME
                ORDER BY NAME
            `),
            // Year range plus counts for the checkbox and project length filters
            query(`
                SELECT
                    MIN(YEAR(p.PROJECT_START_DATE)) AS FIRST_YEAR,
                    MAX(YEAR(p.PROJECT_END_DATE)) AS LAST_YEAR,
                    ${[
                ...Object.entries(FLAG_CONDITIONS).map(([k, c]) => countIf(c, `FLAG_${k.toUpperCase()}`)),
                ...Object.entries(LENGTH_CONDITIONS).map(([k, c]) => countIf(c, `LENGTH_${k.toUpperCase()}`)),
            ].join(',\n                    ')}
                FROM ${t}.PROJECT p
                LEFT JOIN ${t}.FINANCE_DETAIL fd ON p.FINANCE_DETAIL_FINANCE_DETAIL_ID = fd.FINANCE_DETAIL_ID
                WHERE ${PUBLISHED}
            `),
            // Every organization that leads, partners on or helps fund a published project
            query(`
                SELECT c.COMPANY_ID AS ID, c.COMPANY_NAME AS NAME, COUNT(DISTINCT p.PROJECT_ID) AS CNT
                FROM (${Object.values(organizationRoleQueries(t)).join('\n                    UNION ALL')}
                ) r
                JOIN ${t}.PROJECT p ON p.PROJECT_ID = r.PROJECT_ID AND ${PUBLISHED}
                JOIN ${t}.COMPANY c ON c.COMPANY_ID = r.COMPANY_ID
                WHERE c.COMPANY_NAME IS NOT NULL
                GROUP BY c.COMPANY_ID, c.COMPANY_NAME
                ORDER BY NAME
            `),
            // Start/end year pairs, turned into "projects running per year" below
            query(`
                SELECT YEAR(p.PROJECT_START_DATE) AS START_YEAR, YEAR(p.PROJECT_END_DATE) AS END_YEAR, COUNT(*) AS CNT
                FROM ${t}.PROJECT p
                WHERE ${PUBLISHED}
                GROUP BY 1, 2
            `),
        ]) as [
            LookupRow[], LookupRow[], LookupRow[],
            StatusRow[],
            LookupRow[], LookupRow[], LookupRow[], LookupRow[],
            LookupRow[], LookupRow[], LookupRow[], LookupRow[],
            SummaryRow[],
            LookupRow[],
            SummaryRow[],
        ];

        const summary = summaryRows[0] ?? {};
        const countsFor = (conditions: Record<string, string>, prefix: string): Record<string, number> =>
            Object.fromEntries(
                Object.keys(conditions).map((k) => [k, Number(summary[`${prefix}_${k.toUpperCase()}`] ?? 0)]),
            );

        const yearRange = summary.FIRST_YEAR && summary.LAST_YEAR
            ? {
                first: Math.max(2000, Number(summary.FIRST_YEAR)),
                last: Math.min(2050, Number(summary.LAST_YEAR)),
            }
            : null;
        const runningByYear: Record<string, number> = {};
        if (yearRange) {
            for (const r of datePairs) {
                if (r.START_YEAR == null || r.END_YEAR == null) continue;
                const from = Math.max(yearRange.first, Number(r.START_YEAR));
                const to = Math.min(yearRange.last, Number(r.END_YEAR));
                for (let y = from; y <= to; y++) runningByYear[y] = (runningByYear[y] ?? 0) + Number(r.CNT);
            }
        }

        const mapOptions = (rows: LookupRow[]) =>
            rows.map((r) => ({ id: r.ID, name: r.NAME, count: Number(r.CNT ?? 0) }));

        const mapDistricts = (rows: LookupRow[]) =>
            mapOptions(rows).map((o) => (Number(o.id) === 0 ? { ...o, name: 'Not specified' } : o));

        const body = {
            investmentAreas: mapOptions(investmentAreas),
            projectTypes: mapOptions(projectTypes),
            developmentStages: mapOptions(developmentStages),
            projectStatuses: projectStatuses.map((r) => r.NAME),
            projectStatusCounts: Object.fromEntries(
                projectStatuses.map((r) => [r.NAME, Number(r.CNT ?? 0)]),
            ) as Record<string, number>,
            programAdmins: mapOptions(programAdmins),
            businessClassifications: mapOptions(businessClassifications),
            investmentProgramPeriods: mapOptions(investmentProgramPeriods),
            cpucProceedings: mapOptions(cpucProceedings),
            utilityServiceAreas: mapOptions(utilityServiceAreas),
            assemblyDistricts: mapDistricts(assemblyDistricts),
            senateDistricts: mapDistricts(senateDistricts),
            leadCompanies: mapOptions(leadCompanies),
            organizations: mapOptions(organizations),
            flagCounts: countsFor(FLAG_CONDITIONS, 'FLAG'),
            projectLengthCounts: countsFor(LENGTH_CONDITIONS, 'LENGTH'),
            yearRange,
            runningByYear,
            totalProjects: datePairs.reduce((n, r) => n + Number(r.CNT ?? 0), 0),
        };

        const res = NextResponse.json(body);

        // Cache for 5 minutes on CDN, serve stale while revalidating
        res.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

        return res;
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('Lookups query error:', message);
        return NextResponse.json({ error: 'Failed to load filter options' }, { status: 500 });
    }
}