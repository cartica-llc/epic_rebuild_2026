'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
    TrendingUp,
    Lightbulb,
    MapPin,
    Rocket,
    ChevronRight,
} from 'lucide-react';

const GRADIENT_BORDER_STYLE: CSSProperties = {
    background: 'linear-gradient(to right, #0284c7, #059669, #e11d48)',
    padding: '2px',
    WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
    WebkitMaskComposite: 'xor',
    maskComposite: 'exclude',
};

const BRAND_GRADIENT = 'linear-gradient(to right, #0284c7, #059669, #e11d48)';

const ROW_STOPS = ['#e6ecf3', '#edf1f6', '#f4f7fa', '#fafbfd', '#ffffff'];

function rowBackground(index: number, count: number): string {
    const at = (i: number) => {
        const t = (i / count) * (ROW_STOPS.length - 1);
        return ROW_STOPS[Math.min(ROW_STOPS.length - 1, Math.round(t))];
    };
    return `linear-gradient(to bottom, ${at(index)}, ${at(index + 1)})`;
}

type Action = {
    label: string;
    description: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
};

const actions: Action[] = [
    {
        label: 'How is funding being spent?',
        description: 'Committed vs. expended over time',
        href: '/projects?view=spending',
        icon: TrendingUp,
    },
    {
        label: 'What have projects learned?',
        description: 'Search outcomes and findings',
        href: '/projects?view=technology',
        icon: Lightbulb,
    },
    {
        label: 'What projects are near me?',
        description: 'Filter by district or service area',
        href: '/projects?view=map',
        icon: MapPin,
    },
    {
        label: 'What is close to market?',
        description: 'Maturity & commercialization signals',
        href: '/projects?view=market',
        icon: Rocket,
    },
];

export function HeroQuickActions({ variant = 'grid' }: { variant?: 'grid' | 'list' }) {
    return (
        <div>
            <div className="mb-4 flex select-none items-baseline justify-between gap-4">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Start exploring
                </p>
            </div>

            {variant === 'list' ? <ActionList /> : <ActionGrid />}
        </div>
    );
}

function ActionList() {
    return (
        <motion.ul
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '-40px' }}
            variants={{ visible: { transition: { staggerChildren: 0.06 } } }}
            className="relative select-none divide-y divide-slate-200/70 overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm"
        >
            <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] opacity-60"
                style={{ background: BRAND_GRADIENT }}
            />

            {actions.map((action, index) => {
                const Icon = action.icon;

                return (
                    <motion.li
                        key={action.label}
                        style={{ background: rowBackground(index, actions.length) }}
                        variants={{
                            hidden: { opacity: 0, x: -8 },
                            visible: { opacity: 1, x: 0 },
                        }}
                    >
                        <motion.div whileTap={{ scale: 0.98 }}>
                            <Link
                                href={action.href}
                                className="flex min-h-[64px] items-center gap-3.5 px-4 py-3.5 transition-colors active:bg-white/70"
                            >
                                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 ring-1 ring-slate-200/80">
                                    <Icon className="h-4 w-4" />
                                </span>

                                <span className="min-w-0 flex-1">
                                    <span className="block text-[15px] font-semibold leading-snug text-slate-900">
                                        {action.label}
                                    </span>
                                    <span className="mt-0.5 block text-[13px] leading-snug text-slate-500">
                                        {action.description}
                                    </span>
                                </span>

                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                            </Link>
                        </motion.div>
                    </motion.li>
                );
            })}
        </motion.ul>
    );
}

function ActionGrid() {
    return (
        <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '-50px' }}
            variants={{
                visible: { transition: { staggerChildren: 0.06 } },
            }}
            className="grid select-none grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
        >
            {actions.map((action) => {
                const Icon = action.icon;

                return (
                    <motion.div
                        key={action.label}
                        variants={{
                            hidden: { opacity: 0, y: 12 },
                            visible: { opacity: 1, y: 0 },
                        }}
                    >
                        <motion.div
                            initial="rest"
                            animate="rest"
                            whileHover="hover"
                            className="h-full"
                        >
                            <Link
                                href={action.href}
                                className="group relative flex h-full items-start gap-3 overflow-hidden rounded-lg bg-white/80 px-4 py-3.5 backdrop-blur-sm transition-all hover:bg-white hover:shadow-sm"
                            >
                                <span className="absolute inset-0 rounded-lg border border-slate-200 transition-opacity duration-200 group-hover:opacity-0" />

                                <motion.span
                                    className="pointer-events-none absolute inset-0 rounded-lg"
                                    style={GRADIENT_BORDER_STYLE}
                                    variants={{
                                        rest: {
                                            opacity: 0,
                                            clipPath: 'polygon(0 0, 0 0, 0 0, 0 0, 0 0)',
                                            transition: { duration: 0.2 },
                                        },
                                        hover: {
                                            opacity: 1,
                                            clipPath: [
                                                'polygon(0 0, 0 0, 0 0, 0 0, 0 0)',
                                                'polygon(0 0, 100% 0, 100% 0, 100% 0, 100% 0)',
                                                'polygon(0 0, 100% 0, 100% 100%, 100% 100%, 100% 100%)',
                                                'polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 100%)',
                                                'polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0)',
                                            ],
                                            transition: {
                                                duration: 0.5,
                                                ease: 'linear',
                                            },
                                        },
                                    }}
                                />

                                <span className="relative z-10 mt-0.5 inline-flex h-7 w-7 items-center justify-center bg-slate-100 text-slate-600">
                                    <Icon className="h-3.5 w-3.5" />
                                </span>

                                <span className="relative z-10 min-w-0 flex-1">
                                    <span className="block text-sm font-semibold leading-snug text-slate-900">
                                        {action.label}
                                    </span>
                                    <span className="mt-0.5 block text-xs leading-snug text-slate-500">
                                        {action.description}
                                    </span>
                                </span>
                            </Link>
                        </motion.div>
                    </motion.div>
                );
            })}
        </motion.div>
    );
}