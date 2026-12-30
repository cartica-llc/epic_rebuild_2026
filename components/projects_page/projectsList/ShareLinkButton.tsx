// ─── components/projects_page/projectsList/ShareLinkButton.tsx ─────────

'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Share2 } from 'lucide-react';

type ShareStatus = 'idle' | 'copied' | 'failed';

const FEEDBACK_MS = 2000;

async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // Older browsers, or a page not served over https
        const box = document.createElement('textarea');
        box.value = text;
        box.setAttribute('readonly', '');
        box.style.position = 'fixed';
        box.style.opacity = '0';
        document.body.appendChild(box);
        box.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        box.remove();
        return ok;
    }
}

export function useShareLink() {
    const [status, setStatus] = useState<ShareStatus>('idle');
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => () => clearTimeout(timer.current), []);

    const share = async (url: string, title: string) => {
        const touch = window.matchMedia('(pointer: coarse)').matches;
        if (touch && typeof navigator.share === 'function') {
            try {
                await navigator.share({ title, url });
                return;
            } catch (err) {
                // Closing the share sheet isn't an error; anything else falls back to copying
                if (err instanceof Error && err.name === 'AbortError') return;
            }
        }
        const ok = await copyText(url);
        setStatus(ok ? 'copied' : 'failed');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setStatus('idle'), FEEDBACK_MS);
    };

    return { status, share };
}


function ShareAnnouncement({ status }: { status: ShareStatus }) {
    return (
        <span className="sr-only" aria-live="polite">
            {status === 'copied' ? 'Link copied' : status === 'failed' ? 'The link couldn\u2019t be copied' : ''}
        </span>
    );
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600';

export function ShareProjectButton({ projectId, projectName }: { projectId: string | number; projectName: string }) {
    const { status, share } = useShareLink();
    const copied = status === 'copied';

    return (
        <span className="relative">
            <button
                type="button"
                onClick={(e) => {
                    // The card opens the project when clicked
                    e.stopPropagation();
                    void share(`${window.location.origin}/projects/${projectId}`, projectName);
                }}
                aria-label={`Share project: ${projectName}`}
                title="Share project"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full border bg-white shadow-sm transition ${FOCUS} ${
                    copied
                        ? 'border-emerald-200 text-emerald-700'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100'
                }`}
            >
                {copied
                    ? <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
            {copied && (
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-full mt-1.5 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow-lg"
                >
                    Link copied
                </span>
            )}
            <ShareAnnouncement status={status} />
        </span>
    );
}


export function ShareResultsButton() {
    const { status, share } = useShareLink();

    const handleClick = () => {
        const url = new URL(window.location.href);
        url.searchParams.delete('inactiveFilter');
        url.searchParams.delete('inactiveScope');
        void share(url.toString(), 'EPIC projects');
    };

    return (
        <>
            <button
                type="button"
                onClick={handleClick}
                aria-label={status === 'copied' ? 'Link copied' : 'Share these results'}
                title="Share these results"
                className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${FOCUS} ${
                    status === 'copied' ? 'text-emerald-700' : 'text-slate-700 hover:bg-slate-200'
                }`}
            >
                {status === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
                <span className="sr-only md:not-sr-only">{status === 'copied' ? 'Link copied' : 'Share'}</span>
            </button>
            <ShareAnnouncement status={status} />
        </>
    );
}