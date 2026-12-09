//lib/pdf/plan.ts
import fs from "node:fs/promises";
import path from "node:path";
import { getCategories, getGuidesByCategory } from "@/data/guides";

export interface PdfPart {
    id: string;
    guideId: string | null;
    from: number;
    to: number;
    continued: boolean;
}
export interface PlanGuide { id: string; title: string; partId: string }
export interface PdfPlan {
    version: string;
    parts: PdfPart[];
    outline: { title: string; guides: PlanGuide[] }[];
}


const PART_BUDGET = 4_200_000;
const PART_OVERHEAD = 150_000;
const STEP_TEXT = 4_000;

let planPromise: Promise<PdfPlan> | null = null;

export function getPlan(): Promise<PdfPlan> {
    return (planPromise ??= build().catch((e) => { planPromise = null; throw e; }));
}

async function build(): Promise<PdfPlan> {
    const categories = getCategories();
    const parts: PdfPart[] = [{ id: "cover", guideId: null, from: 0, to: 0, continued: false }];
    const outline: PdfPlan["outline"] = [];
    let total = 0;

    for (const cat of categories) {
        const guides: PlanGuide[] = [];
        for (const g of getGuidesByCategory(cat)) {

            const sizes = await Promise.all(
                g.steps.map((s) => (s.image ? fileSize(s.image) : Promise.resolve(0))),
            );
            let from = 0, acc = PART_OVERHEAD, chunk = 0, firstPartId = "";
            const push = (to: number) => {
                const id = chunk === 0 ? g.id : `${g.id}~${chunk}`;
                if (chunk === 0) firstPartId = id;
                parts.push({ id, guideId: g.id, from, to, continued: chunk > 0 });
                chunk++;
            };
            for (let i = 0; i < g.steps.length; i++) {
                const cost = sizes[i] + STEP_TEXT;
                total += cost;
                if (i > from && acc + cost > PART_BUDGET) { push(i); from = i; acc = PART_OVERHEAD; }
                acc += cost;
            }
            push(g.steps.length);
            guides.push({ id: g.id, title: g.title, partId: firstPartId });
        }
        outline.push({ title: cat, guides });
    }

    return { version: hash(JSON.stringify(parts) + total), parts, outline };
}

async function fileSize(src: string): Promise<number> {
    if (/^(?:https?:\/\/|data:)/i.test(src)) return 0;
    const file = path.resolve(
        process.cwd(),
        "public",
        decodeURIComponent(src.split(/[?#]/, 1)[0]).replace(/^\/+/, ""),
    );
    try {
        return Math.round((await fs.stat(file)).size * 1.5);
    } catch {
        return 0;
    }
}

function hash(s: string): string {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
}