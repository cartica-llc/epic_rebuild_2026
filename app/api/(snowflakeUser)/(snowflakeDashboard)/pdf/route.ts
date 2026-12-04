import type { NextRequest } from "next/server";
import { getPlan } from "@/lib/pdf/plan";
import { renderPart } from "@/lib/pdf/render";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
    const partId = req.nextUrl.searchParams.get("part");
    try {
        if (!partId) {
            return Response.json(await getPlan(), { headers: { "Cache-Control": "no-store" } });
        }
        const pdf = await renderPart(partId);
        return new Response(Buffer.from(pdf), {
            headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" },
        });
    } catch (err) {
        const status = (err as { status?: number }).status ?? 500;
        console.error("PDF part failed:", partId, err);
        return Response.json({ error: "Could not generate the PDF." }, { status });
    }
}