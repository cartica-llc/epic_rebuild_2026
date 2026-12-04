import type { Browser } from "puppeteer-core";
import { launchBrowser } from "./launch";
import { chunkHtml, coverHtml } from "./html";
import { getPlan, type PdfPart } from "./plan";
import { guides } from "@/data/guides";

const MAX_CONCURRENT_RENDERS = 2;
const HARD_LIMIT = 5_000_000; // Amplify cuts responses at 5.72 MB

let browserPromise: Promise<Browser> | null = null;
function getBrowser(): Promise<Browser> {
    if (!browserPromise) {
        browserPromise = launchBrowser().then((b) => {
            b.once("disconnected", () => { browserPromise = null; });
            return b;
        });
        browserPromise.catch(() => { browserPromise = null; });
    }
    return browserPromise;
}

let active = 0;
const waiters: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= MAX_CONCURRENT_RENDERS) await new Promise<void>((r) => waiters.push(r));
    active++;
    try { return await fn(); } finally { active--; waiters.shift()?.(); }
}

const partCache = new Map<string, Promise<Uint8Array>>();

export async function renderPart(partId: string): Promise<Uint8Array> {
    const plan = await getPlan();
    const part = plan.parts.find((p) => p.id === partId);
    if (!part) throw Object.assign(new Error(`Unknown part: ${partId}`), { status: 404 });

    let p = partCache.get(partId);
    if (!p) {
        p = withSlot(() => render(part)).catch((e) => { partCache.delete(partId); throw e; });
        partCache.set(partId, p);
    }
    return p;
}

async function render(part: PdfPart): Promise<Uint8Array> {
    const html = part.guideId === null
        ? await coverHtml()
        : await chunkHtml(guides.find((g) => g.id === part.guideId)!, part.from, part.to, part.continued);

    const page = await (await getBrowser()).newPage();
    try {
        await page.setContent(html, { waitUntil: "load", timeout: 45_000 });
        await page.evaluate(() => Promise.all(Array.from(document.images).map((img) =>
            img.complete ? undefined : new Promise<void>((res) => {
                img.addEventListener("load", () => res()); img.addEventListener("error", () => res());
            }))));
        const pdf = await page.pdf({
            format: "A4", printBackground: true, displayHeaderFooter: false,
            margin: { top: "0", bottom: "0", left: "0", right: "0" },
        });
        if (pdf.length > HARD_LIMIT) {
            console.warn(`[pdf] part ${part.id} is ${pdf.length} bytes; lower PART_BUDGET in lib/pdf/plan.ts`);
        }
        return pdf;
    } finally {
        await page.close().catch(() => {});
    }
}