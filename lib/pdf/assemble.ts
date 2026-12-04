import {
    PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNull, PDFNumber,
    PDFRef, PDFString, StandardFonts, rgb,
} from "pdf-lib";
import type { PdfPlan } from "./plan";

const MM = 2.834645669;

export async function assemblePdf(plan: PdfPlan, partBytes: Uint8Array[]): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    doc.setTitle("EPIC Database Guides");

    // 1. Merge, remembering where each part starts.
    const partStart = new Map<string, number>();
    for (let i = 0; i < plan.parts.length; i++) {
        const src = await PDFDocument.load(partBytes[i]);
        partStart.set(plan.parts[i].id, doc.getPageCount());
        for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
    }
    const pages = doc.getPages();
    const total = pages.length;
    const coverRef = pages[0].ref;
    const firstGuidePage = partStart.get(plan.parts[1]?.id) ?? total;
    const guidePage = new Map<string, number>();
    for (const c of plan.outline) for (const g of c.guides) guidePage.set(g.id, partStart.get(g.partId)!);

    const fit = (i: number) => doc.context.obj([pages[i].ref, PDFName.of("Fit")]);
    const nameOf = (o: unknown) =>
        o instanceof PDFName ? o.decodeText()
            : o instanceof PDFString || o instanceof PDFHexString ? o.decodeText()
                : undefined;

    // 2. Re-point the cover's TOC links at the merged pages.
    for (let i = 0; i < firstGuidePage; i++) {
        const annots = pages[i].node.Annots();
        if (!annots) continue;
        for (let k = 0; k < annots.size(); k++) {
            const a = doc.context.lookup(annots.get(k), PDFDict);
            if (!a) continue;
            const action = a.get(PDFName.of("A"));
            const actionDict = action ? doc.context.lookup(action, PDFDict) : undefined;
            const name = nameOf(a.get(PDFName.of("Dest"))) ?? nameOf(actionDict?.get(PDFName.of("D")));
            const target = name?.startsWith("guide-") ? guidePage.get(name.slice(6)) : undefined;
            if (target === undefined) continue;
            a.set(PDFName.of("Dest"), fit(target));
            a.delete(PDFName.of("A"));
        }
    }

    // 3. Page numbers + "back to contents" links on every page after the cover.
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const addLink = (pageIdx: number, rect: number[]) => {
        const annot = doc.context.register(doc.context.obj({
            Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0],
            Dest: [coverRef, PDFName.of("Fit")],
        }));
        const existing = pages[pageIdx].node.Annots();
        if (existing) existing.push(annot);
        else pages[pageIdx].node.set(PDFName.of("Annots"), doc.context.obj([annot]));
    };
    for (let i = firstGuidePage; i < total; i++) {
        const p = pages[i];
        const { width } = p.getSize();
        const label = `Page ${i + 1} of ${total}`, size = 7.5;
        const tw = font.widthOfTextAtSize(label, size);
        const x = width - 13 * MM - tw, y = 4 * MM + 3;
        p.drawText(label, { x, y, size, font, color: rgb(0.58, 0.64, 0.7) });
        addLink(i, [x - 2, y - 2, x + tw + 2, y + size + 2]);
        addLink(i, [13 * MM, 3 * MM, 13 * MM + 90 * MM, 10 * MM]); // footer text
    }

    // 4. Bookmark sidebar: category -> guides.
    const ctx = doc.context;
    const rootRef = ctx.nextRef();
    const chain = (refs: PDFRef[]) => refs.forEach((r, i) => {
        const n = ctx.lookup(r, PDFDict);
        if (i > 0) n.set(PDFName.of("Prev"), refs[i - 1]);
        if (i < refs.length - 1) n.set(PDFName.of("Next"), refs[i + 1]);
    });
    const catRefs: PDFRef[] = [];
    for (const cat of plan.outline) {
        const catDict = ctx.obj({ Parent: rootRef });
        catDict.set(PDFName.of("Title"), PDFHexString.fromText(cat.title));
        const catRef = ctx.register(catDict);
        const kids = cat.guides.map((g) => {
            const d = ctx.obj({ Parent: catRef, Dest: fit(guidePage.get(g.id) ?? 1) });
            d.set(PDFName.of("Title"), PDFHexString.fromText(g.title));
            return ctx.register(d);
        });
        chain(kids);
        if (kids.length) {
            catDict.set(PDFName.of("First"), kids[0]);
            catDict.set(PDFName.of("Last"), kids[kids.length - 1]);
            catDict.set(PDFName.of("Count"), PDFNumber.of(kids.length));
            catDict.set(PDFName.of("Dest"), fit(guidePage.get(cat.guides[0].id) ?? 1));
        }
        catRefs.push(catRef);
    }
    chain(catRefs);
    const root = ctx.obj({ Type: "Outlines" });
    if (catRefs.length) {
        root.set(PDFName.of("First"), catRefs[0]);
        root.set(PDFName.of("Last"), catRefs[catRefs.length - 1]);
        root.set(PDFName.of("Count"), PDFNumber.of(catRefs.length + plan.outline.reduce((n, c) => n + c.guides.length, 0)));
    }
    ctx.assign(rootRef, root);
    doc.catalog.set(PDFName.of("Outlines"), rootRef);
    doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
    void PDFArray; void PDFNull;

    return doc.save();
}