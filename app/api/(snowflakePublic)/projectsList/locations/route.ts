// app/api/(snowflakePublic)/projectsList/locations/route.ts
//
// City and ZIP code lookups for the "Projects near" filter, from the Census


import { NextResponse } from 'next/server';
import { query } from '@/lib/snowflake';
import { parseNearValue, safeStr } from '../_filters';

const DB = process.env.SNOWFLAKE_DATABASE;
const SCHEMA = process.env.SNOWFLAKE_SCHEMA;

const LIMIT = 8;

interface LocationRow {
    KIND: 'zip' | 'place';
    CODE: string;
    NAME: string;
    PLACE_TYPE: string | null;
}

function toLocation(r: LocationRow) {
    return r.KIND === 'zip'
        ? { code: `zip:${r.CODE}`, label: `ZIP code ${r.CODE}`, detail: 'ZIP code' }
        : { code: `place:${r.CODE}`, label: r.NAME, detail: r.PLACE_TYPE ?? 'Place' };
}

function cached(body: unknown, status = 200) {
    const res = NextResponse.json(body, { status });
    res.headers.set('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res;
}

export async function GET(request: Request) {
    const t = `${DB}.${SCHEMA}.GAZETTEER_LOCATION`;
    const sp = new URL(request.url).searchParams;

    try {
        // ── One locations, by code ──
        const codeParam = sp.get('code');
        if (codeParam !== null) {
            const near = parseNearValue(codeParam);
            if (!near) return cached({ error: 'not_found' }, 404);
            const rows = (await query(`
                SELECT KIND, CODE, NAME, PLACE_TYPE FROM ${t}
                WHERE KIND = '${near.kind}' AND CODE = '${near.code}'
                LIMIT 1
            `)) as LocationRow[];
            return rows[0] ? cached({ location: toLocation(rows[0]) }) : cached({ error: 'not_found' }, 404);
        }

        // ── Suggestions ──
        const q = (sp.get('q') ?? '').trim().replace(/\s+/g, ' ');
        if (q.length < 2 || q.length > 40 || !/^[\p{L}\d .'-]+$/u.test(q)) return cached({ results: [] });

        const digits = q.replace(/[\s-]/g, '');
        let rows: LocationRow[];

        if (/^\d+$/.test(digits)) {
            // ZIP+4 (958115226 or 95811-5226) is matched on its first five digits
            if (digits.length > 9) return cached({ results: [] });
            const zip = digits.slice(0, 5);
            rows = (await query(`
                SELECT KIND, CODE, NAME, PLACE_TYPE FROM ${t}
                WHERE KIND = 'zip' AND ${zip.length === 5 ? `CODE = '${zip}'` : `STARTSWITH(CODE, '${zip}')`}
                ORDER BY CODE
                LIMIT ${LIMIT}
            `)) as LocationRow[];
        } else {
            // STARTSWITH, not LIKE, so % and _ are matched literally
            const name = safeStr(q.toLowerCase());
            rows = (await query(`
                SELECT KIND, CODE, NAME, PLACE_TYPE FROM ${t}
                WHERE KIND = 'place' AND STARTSWITH(NAME_LOWER, '${name}')
                ORDER BY NAME_LOWER = '${name}' DESC, LAND_SQMI DESC NULLS LAST, NAME
                LIMIT ${LIMIT}
            `)) as LocationRow[];
        }

        return cached({ results: rows.map(toLocation) });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('Location lookup error:', message);
        return NextResponse.json({ error: 'Location lookup failed' }, { status: 500 });
    }
}