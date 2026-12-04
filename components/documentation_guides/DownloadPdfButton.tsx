"use client";

import { useState } from "react";
import type { PdfPlan } from "@/lib/pdf/plan";

const PARALLEL = 2;

async function fetchPart(id: string, attempt = 0): Promise<Uint8Array> {
  const res = await fetch(`/api/pdf?part=${encodeURIComponent(id)}`);
  if (!res.ok) {
    if (attempt < 1) return fetchPart(id, attempt + 1);
    throw new Error(`Part ${id} failed: ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export default function DownloadPdfButton({ label = "Download PDF" }: { label?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [progress, setProgress] = useState("");

  async function handleDownload() {
    setState("loading");
    setProgress("Preparing…");
    try {
      const plan: PdfPlan = await (await fetch("/api/pdf")).json();
      const parts = new Array<Uint8Array>(plan.parts.length);
      let next = 0, done = 0;
      const worker = async () => {
        while (next < plan.parts.length) {
          const i = next++;
          parts[i] = await fetchPart(plan.parts[i].id);
          setProgress(`Generating ${++done}/${plan.parts.length}…`);
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, plan.parts.length) }, worker));

      setProgress("Assembling…");
      const { assemblePdf } = await import("@/lib/pdf/assemble");
      const pdf = await assemblePdf(plan, parts);

      const url = URL.createObjectURL(
          new Blob([new Uint8Array(pdf)], { type: "application/pdf" }),
      );
      const a = Object.assign(document.createElement("a"), { href: url, download: "EPIC-Database-Guides.pdf" });
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      setState("idle");
    } catch (err) {
      console.error(err);
      setState("error");
    } finally {
      setProgress("");
    }
  }

  return (
      <div className="flex flex-col items-end gap-1">
        <button
            type="button"
            onClick={handleDownload}
            disabled={state === "loading"}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {state === "loading" ? (
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
              </svg>
          ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
          )}
          {state === "loading" ? progress || "Generating…" : label}
        </button>
        {state === "error" && (
            <span className="text-xs text-rose-600">Couldn&rsquo;t generate the PDF. Try again.</span>
        )}
      </div>
  );
}