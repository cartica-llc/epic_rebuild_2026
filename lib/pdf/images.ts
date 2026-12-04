import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export interface PreparedImage { dataUri: string; bytes: number }

const JPEG_QUALITY = 82;
const MAX_WIDTH = 1600;
const cache = new Map<string, Promise<PreparedImage>>();

/** Public image -> JPEG data URI. Cached per process (guides are fixed per deploy). */
export function prepareImage(src: string): Promise<PreparedImage> {
    let p = cache.get(src);
    if (!p) {
        p = load(src).catch((e) => { cache.delete(src); throw e; });
        cache.set(src, p);
    }
    return p;
}

async function load(src: string): Promise<PreparedImage> {
    if (/^(?:https?:\/\/|data:)/i.test(src)) return { dataUri: src, bytes: 0 };

    const publicDir = path.resolve(process.cwd(), "public");
    const pathname = decodeURIComponent(src.split(/[?#]/, 1)[0]);
    const filePath = path.resolve(publicDir, pathname.replace(/^\/+/, ""));
    const rel = path.relative(publicDir, filePath);
    if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`PDF image must be inside public: ${src}`);

    const input = await fs.readFile(filePath);
    if (path.extname(filePath).toLowerCase() === ".svg") {
        return { dataUri: `data:image/svg+xml;base64,${input.toString("base64")}`, bytes: input.length };
    }
    const out = await sharp(input)
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
        .toBuffer();
    return { dataUri: `data:image/jpeg;base64,${out.toString("base64")}`, bytes: out.length };
}

export async function logoDataUri(): Promise<string> {
    try {
        const p = path.join(process.cwd(), "public", "logo", "cpuc-logo.png");
        return `data:image/png;base64,${(await fs.readFile(p)).toString("base64")}`;
    } catch {
        const svg =
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">` +
            `<rect x="4" y="4" width="56" height="56" rx="12" fill="#0f172a"/>` +
            `<text x="32" y="41" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#fff">EP</text></svg>`;
        return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    }
}