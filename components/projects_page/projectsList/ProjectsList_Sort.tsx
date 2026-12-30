// ─── components/projects_page/projectsList/ProjectsList_Sort.tsx ───────

'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpDown } from 'lucide-react';


const SORT_FIELDS = [
    {
        label: 'Start date',
        choices: [
            { value: 'start-desc', label: 'Newest' },
            { value: 'start-asc', label: 'Oldest' },
        ],
    },
    {
        label: 'End date',
        choices: [
            { value: 'end-desc', label: 'Newest' },
            { value: 'end-asc', label: 'Oldest' },
        ],
    },
    {
        label: 'Name',
        choices: [
            { value: 'name-asc', label: 'A–Z' },
            { value: 'name-desc', label: 'Z–A' },
        ],
    },
    {
        label: 'Amount',
        choices: [
            { value: 'amount-desc', label: 'Highest' },
            { value: 'amount-asc', label: 'Lowest' },
        ],
    },
    {

        label: 'Distance',
        choices: [{ value: 'distance-asc', label: 'Nearest' }],
    },
] as const;

export type OrderBy = (typeof SORT_FIELDS)[number]['choices'][number]['value'] | '';

export function parseOrderBy(raw: string | null): OrderBy {
    for (const field of SORT_FIELDS) {
        for (const choice of field.choices) if (choice.value === raw) return choice.value;
    }
    return '';
}

function orderLabel(value: OrderBy, nearActive = false) {
    // With a locations chosen, the default order is nearest first
    if (value === 'distance-asc' || (!value && nearActive)) return 'Nearest first';
    for (const field of SORT_FIELDS) {
        const choice = field.choices.find((c) => c.value === value);
        if (choice) return `${field.label}: ${choice.label}`;
    }
    return 'Sort';
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600';

interface ProjectSortProps {
    value: OrderBy;
    onChange: (value: OrderBy) => void;
    nearActive?: boolean;
}

export function ProjectSort({ value, onChange, nearActive = false }: ProjectSortProps) {
    const fields = SORT_FIELDS.filter((f) => nearActive || f.label !== 'Distance');
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            setOpen(false);
            buttonRef.current?.focus();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    const choose = (next: OrderBy) => {
        onChange(next);
        setOpen(false);
        buttonRef.current?.focus();
    };

    return (
        <div ref={rootRef} className="relative">
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                aria-label={value || nearActive ? `Sort projects, now by ${orderLabel(value, nearActive)}` : 'Sort projects'}
                className={`flex items-center gap-1.5 rounded-md px-2 py-1 font-medium transition-colors hover:bg-slate-200 ${FOCUS} ${
                    value || nearActive || open ? 'text-slate-900' : 'text-slate-600'
                }`}
            >
                <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                {orderLabel(value, nearActive)}
            </button>

            {open && (
                <div
                    role="group"
                    aria-label="Sort projects by"
                    className="absolute right-0 top-full z-40 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
                >
                    {fields.map((field) => (
                        <div key={field.label} className="flex items-center justify-between gap-3 py-1 pl-2">
                            <span className="text-sm text-slate-700">{field.label}</span>
                            <div className="flex gap-1">
                                {field.choices.map((choice) => {
                                    const on = value === choice.value;
                                    return (
                                        <button
                                            key={choice.value}
                                            type="button"
                                            aria-pressed={on}
                                            aria-label={field.label === 'Distance' ? 'Nearest first' : `${field.label}: ${choice.label}`}
                                            onClick={() => choose(choice.value)}
                                            className={`w-16 rounded py-1.5 text-center font-medium transition-colors ${FOCUS} ${
                                                on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                            }`}
                                        >
                                            {choice.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                    {value && (
                        <button
                            type="button"
                            onClick={() => choose('')}
                            className={`mt-1 w-full rounded px-2 py-1.5 text-left text-slate-600 hover:bg-slate-50 hover:text-slate-900 ${FOCUS}`}
                        >
                            Back to default order
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}