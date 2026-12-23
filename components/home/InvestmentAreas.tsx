'use client';

import {
    motion,
    AnimatePresence,
    animate,
    useDragControls,
    useInView,
    useMotionValue,
    useMotionValueEvent,
    useReducedMotion,
    useScroll,
    useTransform,
    type MotionValue,
    type PanInfo,
    type Variants,
} from 'motion/react';
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, X } from 'lucide-react';
import Link from 'next/link';
import {
    useInvestmentAreas,
    type InvestmentArea,
} from '@/hooks/useInvestmentAreas';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type Project = InvestmentArea['projects'][number] & {
    number?: string;
    status?: string;
    funding?: number;
};

type Area = Omit<InvestmentArea, 'projects'> & {
    projectCount?: number;
    projects: Project[];
};

interface Row {
    area: Area;
    index: number;
    share: number;
    lines: number;
    top: number;
    height: number;
    center: number;
}

interface Wire {
    i: number; // index across all wires
    g: number; // row index
    k: number; // index within its row
    n: number; // wires in its row
    delay: number;
}

interface Geometry {
    rows: Row[];
    wires: Wire[];
    width: number;
    height: number;
    contentHeight: number;
    compact: boolean;
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const ACCENT = '#F08A00';
const ACCENT_SOFT = '#FFE3BD';
const WIRE = '#b6c0cc';
const WIRE_DIM = '#e8ecf1';
const EASE = [0.22, 1, 0.36, 1] as const;
const TOTAL_WIRES = 100;


const LIST_WIDTH = 'min(700px, 56vw)';
const RIGHT_GUTTER = 'max(24px, calc((100% - 80rem) / 2 + 24px))';
const LEFT_WASH =
    'linear-gradient(90deg, #fff 0%, rgba(255,255,255,0.97) 12%, rgba(255,255,255,0.88) 26%, rgba(255,255,255,0.7) 40%, rgba(255,255,255,0.48) 54%, rgba(255,255,255,0.27) 68%, rgba(255,255,255,0.11) 82%, rgba(255,255,255,0.03) 92%, rgba(255,255,255,0) 100%)';
const LEFT_FADE =
    'linear-gradient(90deg, black 0%, rgba(0,0,0,0.9) 30%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.2) 78%, transparent 100%)';

const money = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 1,
});

const useIsoLayoutEffect =
    typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

function shortenAreaName(name: string): string {
    return name.replace(/\band\b/gi, '&');
}

/** Split 100 wires across areas by funding (largest remainder), at least 1 each. */
function allocateWires(fundings: number[]): number[] {
    const total = fundings.reduce((s, f) => s + f, 0);
    if (total <= 0) return fundings.map(() => 1);

    const raw = fundings.map(f => (f / total) * TOTAL_WIRES);
    const counts = raw.map(Math.floor);
    let left = TOTAL_WIRES - counts.reduce((s, c) => s + c, 0);

    raw.map((r, i) => ({ i, rem: r - Math.floor(r) }))
        .sort((a, b) => b.rem - a.rem)
        .forEach(({ i }) => {
            if (left > 0) {
                counts[i] += 1;
                left -= 1;
            }
        });

    counts.forEach((c, i) => {
        if (c === 0) {
            const biggest = counts.indexOf(Math.max(...counts));
            if (counts[biggest] > 1) counts[biggest] -= 1;
            counts[i] = 1;
        }
    });

    return counts;
}

function buildRows(areas: Area[], compact: boolean): { rows: Row[]; contentHeight: number; pad: number } {
    const pad = compact ? 56 : 72;
    const total = areas.reduce((s, a) => s + (Number(a.funding) || 0), 0);
    const wires = allocateWires(areas.map(a => Number(a.funding) || 0));

    let top = pad;
    const rows = areas.map((area, index) => {
        const lines = wires[index];
        const height = compact
            ? Math.max(120, lines * 3 + 70)
            : Math.max(118, lines * 4 + 56);
        const row: Row = {
            area,
            index,
            share: total > 0 ? (Number(area.funding) || 0) / total : 0,
            lines,
            top,
            height,
            center: top + height / 2,
        };
        top += height;
        return row;
    });

    return { rows, contentHeight: top + pad, pad };
}

function focusLine(
    scroll: number,
    firstCenter: number,
    lastCenter: number,
    viewportHeight: number,
    contentHeight: number
): number {
    const mid = viewportHeight / 2;
    const maxScroll = Math.max(contentHeight - viewportHeight, 0);
    if (maxScroll === 0) return mid;
    const ramp = Math.min(180, maxScroll / 2);
    const ease = (t: number) => t * t * (3 - 2 * t);
    if (scroll < ramp) {
        const t = ease(Math.max(scroll, 0) / ramp);
        return firstCenter + (mid - firstCenter) * t;
    }
    const lastAtEnd = lastCenter - maxScroll;
    if (scroll > maxScroll - ramp) {
        const t = ease(Math.min((scroll - (maxScroll - ramp)) / ramp, 1));
        return mid + (lastAtEnd - mid) * t;
    }
    return mid;
}

function softClamp(y: number, h: number): number {
    const edge = 10;
    if (y < edge) return edge - 48 * Math.tanh((edge - y) / 140);
    if (y > h - edge) return h - edge + 48 * Math.tanh((y - (h - edge)) / 140);
    return y;
}

function wirePath(i: number, scroll: number, g: Geometry): string {
    const wire = g.wires[i];
    const row = g.rows[wire.g];
    if (!wire || !row) return '';

    const gap = g.compact ? 2.2 : 3;
    const maxScroll = Math.max(g.contentHeight - g.height, 0);
    const progress = maxScroll > 0 ? scroll / maxScroll : 0.5;
    // the trunk drifts against the scroll a little, like a drum turning
    const drift = (0.5 - progress) * (g.compact ? 28 : 48);

    const y0 = g.height / 2 - ((g.wires.length - 1) * gap) / 2 + i * gap + drift;
    const spacing = Math.min(
        g.compact ? 2.6 : 3.4,
        (row.height - 22) / Math.max(wire.n - 1, 1)
    );
    const y1 = softClamp(
        row.center - scroll + (wire.k - (wire.n - 1) / 2) * spacing,
        g.height
    );

    const x1 = g.width * 0.2;
    const x2 = g.width * 0.9;
    const cx = (x1 + x2) / 2;
    const f = (n: number) => n.toFixed(1);

    return `M0 ${f(y0)}H${f(x1)}C${f(cx)} ${f(y0)} ${f(cx)} ${f(y1)} ${f(x2)} ${f(y1)}H${f(g.width)}`;
}

/* ------------------------------------------------------------------ */
/* Small hooks                                                         */
/* ------------------------------------------------------------------ */

function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = useState(false);
    useEffect(() => {
        const mql = window.matchMedia(query);
        const update = () => setMatches(mql.matches);
        update();
        mql.addEventListener('change', update);
        return () => mql.removeEventListener('change', update);
    }, [query]);
    return matches;
}

function useElementSize<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            setSize(s =>
                s.width === width && s.height === height ? s : { width, height }
            );
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, size] as const;
}

function useDerived(source: MotionValue<number>, fn: (v: number) => number) {
    const fnRef = useRef(fn);
    const out = useMotionValue(fn(source.get()));
    useMotionValueEvent(source, 'change', v => out.set(fnRef.current(v)));
    useIsoLayoutEffect(() => {
        fnRef.current = fn;
        out.set(fn(source.get()));
    });
    return out;
}

/* ------------------------------------------------------------------ */
/* Count-up number                                                     */
/* ------------------------------------------------------------------ */

function CountUp({
                     value,
                     start,
                     delay = 0,
                     format = v => String(Math.round(v)),
                 }: {
    value: number;
    start: boolean;
    delay?: number;
    format?: (v: number) => string;
}) {
    const reduce = useReducedMotion();
    const mv = useMotionValue(reduce ? value : 0);
    const text = useTransform(mv, v => format(v));

    useEffect(() => {
        if (!start) return;
        if (reduce) {
            mv.set(value);
            return;
        }
        const controls = animate(mv, value, { duration: 1.4, delay, ease: EASE });
        return () => controls.stop();
    }, [start, value, delay, reduce, mv]);

    return <motion.span>{text}</motion.span>;
}

/* ------------------------------------------------------------------ */
/* One category row                                                    */
/* ------------------------------------------------------------------ */

interface AreaRowProps {
    row: Row;
    scrollY: MotionValue<number>;
    viewportHeight: number;
    focusAt: (scroll: number) => number;
    isActive: boolean;
    isDim: boolean;
    revealed: boolean;
    compact: boolean;
    onActivate: (index: number | null, e?: ReactPointerEvent) => void;
    onSelect: (index: number, trigger: HTMLElement) => void;
}

function AreaRow({
                     row,
                     scrollY,
                     viewportHeight,
                     focusAt,
                     isActive,
                     isDim,
                     revealed,
                     compact,
                     onActivate,
                     onSelect,
                 }: AreaRowProps) {
    const reduce = useReducedMotion();
    const half = Math.max(viewportHeight / 2, 1);

    const offset = useDerived(scrollY, s =>
        Math.max(-1.4, Math.min(1.4, (row.center - s - focusAt(s)) / half))
    );
    const rotateX = useTransform(offset, v =>
        reduce ? 0 : -Math.sign(v) * Math.min(Math.abs(v), 1.2) ** 1.3 * 52
    );
    const opacity = useTransform(offset, v => 1 - Math.min(Math.abs(v), 1) * 0.6);
    const scale = useTransform(offset, v => 1 - Math.min(Math.abs(v), 1) * 0.08);

    const count = row.area.projectCount ?? row.area.projects.length;

    return (
        <motion.div
            style={{
                height: row.height,
                rotateX,
                opacity,
                scale,
                transformPerspective: 900,
            }}
        >
            <motion.button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${row.area.name}. Show largest projects`}
                initial={reduce ? false : { opacity: 0, x: 40, filter: 'blur(6px)' }}
                animate={
                    revealed
                        ? { opacity: isDim ? 0.42 : 1, x: 0, filter: 'blur(0px)' }
                        : undefined
                }
                transition={{
                    opacity: { duration: 0.25 },
                    x: { duration: 0.7, delay: 0.15 + row.index * 0.07, ease: EASE },
                    filter: { duration: 0.7, delay: 0.15 + row.index * 0.07 },
                }}
                whileTap={{ scale: 0.985 }}
                onPointerEnter={e => onActivate(row.index, e)}
                onFocus={() => onActivate(row.index)}
                onBlur={() => onActivate(null)}
                onClick={e => onSelect(row.index, e.currentTarget)}
                className="group relative flex h-full w-full items-center justify-between gap-4 pl-3  text-left outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 md:pl-4 "
            >

                <motion.span
                    aria-hidden
                    className="absolute left-0 top-1/2 h-0.5 w-3 origin-left -translate-y-1/2 md:w-4"
                    style={{ backgroundColor: ACCENT }}
                    initial={false}
                    animate={{ scaleX: isActive ? 1 : 0 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />

                <motion.span
                    className="select-none relative flex min-w-0 flex-col gap-1 cursor-pointer"
                    animate={{ x: isActive ? 8 : 0 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                >
                    <span
                        className="text-xl font-semibold leading-[1.12] tracking-[-0.025em] text-slate-900 md:text-[34px]"
                    >
                        {shortenAreaName(row.area.name)}
                    </span>
                    <span className="text-[15px] leading-snug text-slate-500 md:text-lg">
                        {count} {count === 1 ? 'project' : 'projects'},{' '}
                        {money.format(Number(row.area.funding) || 0)}
                        {compact ? '' : ' committed'}
                    </span>
                </motion.span>

                <motion.span
                    aria-hidden
                    initial={false}
                    animate={{
                        opacity: isActive ? 1 : 0,
                        x: isActive ? 0 : -6,
                        rotate: isActive ? 0 : -45,
                    }}
                    transition={{ duration: 0.25, ease: EASE }}
                    className={compact ? 'hidden' : 'shrink-0'}
                    style={{ color: ACCENT }}
                >
                    <ArrowUpRight className="h-5 w-5" strokeWidth={1.75} />
                </motion.span>
            </motion.button>
        </motion.div>
    );
}

/* ------------------------------------------------------------------ */
/* Detail dialog                                                       */
/* ------------------------------------------------------------------ */

const listVariants: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.07, delayChildren: 0.25 } },
};

const itemVariants: Variants = {
    hidden: { opacity: 0, y: 14 },
    show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

function AreaDialog({ row, onClose }: { row: Row; onClose: () => void }) {
    const reduce = useReducedMotion();
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const dragControls = useDragControls();
    const isPhone = useMediaQuery('(max-width: 767px)');

    const { area } = row;
    const count = area.projectCount ?? area.projects.length;
    const areaFunding = Number(area.funding) || 0;

    useEffect(() => {
        closeRef.current?.focus();
    }, []);

    const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
            return;
        }
        if (e.key !== 'Tab' || !dialogRef.current) return;
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled])'
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    };

    const handleDragEnd = (_: unknown, info: PanInfo) => {
        if (info.offset.y > 110 || info.velocity.y > 600) onClose();
    };

    const n = Math.min(row.lines, 24);
    const strands = Array.from({ length: n }, (_, j) => {
        const from = n === 1 ? 40 : 8 + (j * 64) / (n - 1);
        const to = 40 + (j - (n - 1) / 2) * 1.6;
        return `M0 ${from}C150 ${from} 170 ${to} 320 ${to}H400`;
    });

    return (
        <div className="fixed inset-0 z-60 flex items-end justify-center md:items-center md:p-6">
            <motion.div
                key="backdrop"
                className="absolute inset-0 bg-slate-950/40 backdrop-blur-[3px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                onClick={onClose}
                aria-hidden="true"
            />

            <motion.div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="investment-detail-title"
                onKeyDown={handleKeyDown}
                drag={isPhone ? 'y' : false}
                dragListener={false}
                dragControls={dragControls}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.7 }}
                onDragEnd={handleDragEnd}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 48, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 32, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 320, damping: 32, mass: 0.9 }}
                className="relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)] md:max-w-140 md:rounded-2xl"
            >
                {/* drag handle, phones only */}
                <div
                    className="flex justify-center pt-3 md:hidden"
                    onPointerDown={e => dragControls.start(e)}
                    style={{ touchAction: 'none' }}
                >
                    <span className="h-1.5 w-10 rounded-full bg-slate-300" />
                </div>

                <div className="relative px-6 pb-6 pt-5 md:px-8 md:pt-7">
                    <svg
                        aria-hidden
                        viewBox="0 0 400 80"
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute inset-x-0 top-0 h-20 w-full"
                        fill="none"
                        style={{
                            maskImage: 'linear-gradient(90deg, transparent, black 30%, black 70%, transparent)',
                            WebkitMaskImage:
                                'linear-gradient(90deg, transparent, black 30%, black 70%, transparent)',
                        }}
                    >
                        {strands.map((d, j) => (
                            <motion.path
                                key={j}
                                d={d}
                                stroke={ACCENT}
                                strokeWidth={1.25}
                                vectorEffect="non-scaling-stroke"
                                initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                                animate={{ pathLength: 1, opacity: 0.55 }}
                                transition={{ duration: 0.9, delay: 0.1 + j * 0.025, ease: EASE }}
                            />
                        ))}
                    </svg>

                    <div className="relative flex items-start justify-between gap-6 pt-12">
                        <div className="min-w-0">
                            <motion.p
                                className="w-fit text-5xl font-semibold tabular-nums tracking-[-0.04em] md:text-6xl"
                                style={{ color: ACCENT }}
                                initial={reduce ? false : { opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5, delay: 0.1, ease: EASE }}
                            >
                                <CountUp value={areaFunding} start delay={0.15} format={v => money.format(v)} />
                            </motion.p>
                            <motion.h3
                                id="investment-detail-title"
                                className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-slate-900 md:text-[28px]"
                                initial={reduce ? false : { opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5, delay: 0.16, ease: EASE }}
                            >
                                {area.name}
                            </motion.h3>
                            <motion.p
                                className="mt-2 text-[15px] text-slate-600"
                                initial={reduce ? false : { opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.4, delay: 0.24 }}
                            >
                                committed across {count} {count === 1 ? 'project' : 'projects'}
                            </motion.p>
                        </div>

                        <motion.button
                            ref={closeRef}
                            type="button"
                            onClick={onClose}
                            aria-label="Close investment details"
                            whileHover={{ rotate: 90, scale: 1.05 }}
                            whileTap={{ scale: 0.92 }}
                            transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
                        >
                            <X className="h-4 w-4" />
                        </motion.button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto border-t border-slate-100 px-6 py-5 md:px-8">
                    <h4 className="text-sm font-semibold text-slate-900">Largest projects</h4>

                    {area.projects.length === 0 ? (
                        <p className="py-8 text-sm text-slate-600">
                            No projects are listed for this area yet.
                        </p>
                    ) : (
                        <motion.ul
                            className="mt-2 divide-y divide-slate-100"
                            variants={listVariants}
                            initial={reduce ? false : 'hidden'}
                            animate="show"
                        >
                            {area.projects.map(project => {
                                const funding = Number(project.funding) || 0;
                                const ofArea = areaFunding > 0 ? Math.min(funding / areaFunding, 1) : 0;
                                return (
                                    <motion.li key={project.id} variants={itemVariants}>
                                        <Link
                                            href={`/projects/${project.id}`}
                                            onClick={onClose}
                                            className="group block py-4 outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                                        >
                                            <span className="flex items-start justify-between gap-4">
                                                <span className="min-w-0">
                                                    {project.number ? (
                                                        <span className="block text-xs font-medium tabular-nums text-slate-500">
                                                            {project.number}
                                                            {project.status ? `, ${project.status}` : ''}
                                                        </span>
                                                    ) : null}
                                                    <span className="mt-0.5 block text-[15px] font-medium leading-snug text-slate-800 group-hover:text-slate-950">
                                                        {project.name}
                                                    </span>
                                                </span>
                                                <span className="flex shrink-0 items-center gap-2 pt-0.5">
                                                    {funding > 0 && (
                                                        <span className="text-sm font-semibold tabular-nums text-slate-900">
                                                            {money.format(funding)}
                                                        </span>
                                                    )}
                                                    <ArrowUpRight
                                                        className="h-4 w-4 text-slate-400 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-900"
                                                        strokeWidth={1.75}
                                                    />
                                                </span>
                                            </span>
                                            {funding > 0 && (
                                                <span className="mt-3 block h-1 w-full overflow-hidden rounded-full bg-slate-100">
                                                    <motion.span
                                                        className="block h-full w-full origin-left rounded-full"
                                                        style={{ backgroundColor: ACCENT }}
                                                        initial={reduce ? false : { scaleX: 0 }}
                                                        animate={{ scaleX: ofArea }}
                                                        transition={{ duration: 0.9, delay: 0.45, ease: EASE }}
                                                    />
                                                </span>
                                            )}
                                        </Link>
                                    </motion.li>
                                );
                            })}
                        </motion.ul>
                    )}

                    <p className="mt-4 text-xs leading-relaxed text-slate-500 select-none">
                        * Some projects may be associated with multiple investment areas.
                    </p>
                </div>

                <div className="border-t border-slate-100 bg-slate-50/80 px-6 py-5 md:px-8">
                    <motion.div whileHover="hover" whileTap={{ scale: 0.985 }} initial="rest" animate="rest">
                        <Link
                            href={`/projects?investmentAreaId=${area.id}`}
                            onClick={onClose}
                            className="flex min-h-13 w-full items-center justify-between rounded-lg bg-slate-900 px-5 text-sm font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                            View all {count} projects
                            <motion.span variants={{ rest: { x: 0, y: 0 }, hover: { x: 3, y: -3 } }}>
                                <ArrowUpRight className="h-4 w-4" />
                            </motion.span>
                        </Link>
                    </motion.div>

                    <motion.div whileHover="hover" initial="rest" animate="rest" className="mt-2 flex justify-center">
                        <Link
                            href={`/projects?view=spending&investmentAreaId=${area.id}`}
                            onClick={onClose}
                            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                        >
                            Compare in Spending Insights
                            <motion.span variants={{ rest: { x: 0 }, hover: { x: 4 } }}>
                                <ArrowRight className="h-3.5 w-3.5" />
                            </motion.span>
                        </Link>
                    </motion.div>
                </div>
            </motion.div>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Loading state                                                       */
/* ------------------------------------------------------------------ */

function LoadingState() {
    const reduce = useReducedMotion();
    return (
        <section className="relative bg-white py-8 md:py-12" aria-busy="true">
            <div className="mx-auto mb-10 w-full max-w-7xl px-6"><div className="h-12 w-72 rounded bg-slate-100" /></div>
            <svg viewBox="0 0 600 300" className="h-75 w-full" fill="none" aria-hidden>
                {Array.from({ length: 9 }, (_, j) => (
                    <motion.path
                        key={j}
                        d={`M0 ${110 + j * 9}H120C300 ${110 + j * 9} 300 ${20 + j * 32} 480 ${20 + j * 32}H600`}
                        stroke="#e2e8f0"
                        strokeWidth={2}
                        animate={reduce ? undefined : { opacity: [0.35, 1, 0.35] }}
                        transition={{ duration: 1.6, repeat: Infinity, delay: j * 0.1 }}
                    />
                ))}
            </svg>
        </section>
    );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

const headerVariants: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.09 } },
};

const riseVariants: Variants = {
    hidden: { y: '110%' },
    show: { y: '0%', transition: { duration: 0.8, ease: EASE } },
};

const fadeVariants: Variants = {
    hidden: { opacity: 0, y: 10 },
    show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
};

export function InvestmentAreas() {
    const { data, loading } = useInvestmentAreas();

    const areas = useMemo(
        () => ((data?.areas ?? []) as unknown as Area[]),
        [data?.areas]
    );

    if (loading) return <LoadingState />;
    if (!areas.length) return null;


    return <InvestmentAreasChart areas={areas} />;
}

function InvestmentAreasChart({ areas }: { areas: Area[] }) {
    const reduce = useReducedMotion();

    const compact = useMediaQuery('(max-width: 767px)');
    const touch = useMediaQuery('(hover: none)');

    const { rows, contentHeight } = useMemo(
        () => buildRows(areas, compact),
        [areas, compact]
    );

    const wires = useMemo<Wire[]>(() => {
        const out: Wire[] = [];
        rows.forEach(row => {
            for (let k = 0; k < row.lines; k++) {
                out.push({
                    i: out.length,
                    g: row.index,
                    k,
                    n: row.lines,
                    delay: 0.2 + row.index * 0.09 + k * 0.016,
                });
            }
        });
        return out;
    }, [rows]);

    /* ---- refs, sizes, scroll ---- */
    const wrapperRef = useRef<HTMLDivElement>(null);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const [fanRef, fan] = useElementSize<HTMLDivElement>();
    const inView = useInView(wrapperRef, { once: true, amount: 0.25 });

    const { scrollY, scrollYProgress } = useScroll({ container: scrollerRef });

    const geomRef = useRef<Geometry>({
        rows,
        wires,
        width: fan.width,
        height: fan.height,
        contentHeight,
        compact,
    });

    const wireRefs = useRef<(SVGPathElement | null)[]>([]);
    const pulseRefs = useRef(new Map<number, SVGPathElement>());

    /* ---- which area is lit ---- */
    const [hovered, setHovered] = useState<number | null>(null);
    const [centered, setCentered] = useState<number | null>(null);
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
    const centeredRef = useRef<number | null>(null);
    const triggerRef = useRef<HTMLElement | null>(null);

    const active = selectedIndex ?? hovered ?? (touch ? centered : null);
    const selectedRow = selectedIndex !== null ? rows[selectedIndex] ?? null : null;

    const registerPulse = useCallback(
        (i: number) => (el: SVGPathElement | null) => {
            if (el) pulseRefs.current.set(i, el);
            else pulseRefs.current.delete(i);
        },
        []
    );

    /* ---- the roller: re-draw every wire as the list scrolls ---- */
    const redraw = useCallback((s: number) => {
        const g = geomRef.current;
        if (!g.width || !g.height) return;
        for (let i = 0; i < g.wires.length; i++) {
            wireRefs.current[i]?.setAttribute('d', wirePath(i, s, g));
        }
        pulseRefs.current.forEach((el, i) => el.setAttribute('d', wirePath(i, s, g)));

        // on touch screens the row on the focus line lights up
        const focus = focusLine(
            s,
            g.rows[0]?.center ?? 0,
            g.rows[g.rows.length - 1]?.center ?? 0,
            g.height,
            g.contentHeight
        );
        let nearest: number | null = null;
        let best = Infinity;
        for (const row of g.rows) {
            const dist = Math.abs(row.center - s - focus);
            if (dist < best) {
                best = dist;
                nearest = row.index;
            }
        }
        if (nearest !== centeredRef.current) {
            centeredRef.current = nearest;
            setCentered(nearest);
        }
    }, []);

    useMotionValueEvent(scrollY, 'change', redraw);
    useIsoLayoutEffect(() => {
        geomRef.current = { rows, wires, width: fan.width, height: fan.height, contentHeight, compact };
        redraw(scrollY.get());
    });

    const firstCenter = rows[0]?.center ?? 0;
    const lastCenter = rows[rows.length - 1]?.center ?? 0;
    const focusAt = useCallback(
        (scroll: number) => focusLine(scroll, firstCenter, lastCenter, fan.height, contentHeight),
        [firstCenter, lastCenter, fan.height, contentHeight]
    );

    /* ---- masks and scroll cues ---- */
    const scrollable = fan.height > 0 && contentHeight > fan.height + 1;
    const topMask = useTransform(scrollY, [0, 48], [0, 1]);
    const bottomMask = useTransform(scrollYProgress, [0.9, 1], [1, 0]);
    const hintOpacity = useTransform(scrollY, [0, 64], [1, 0]);

    /* ---- interactions ---- */
    const activate = useCallback((index: number | null, e?: ReactPointerEvent) => {
        if (e && e.pointerType !== 'mouse') return;
        setHovered(index);
    }, []);

    const open = useCallback((index: number, trigger?: HTMLElement | null) => {
        triggerRef.current =
            trigger ??
            (document.activeElement instanceof HTMLElement ? document.activeElement : null);
        setSelectedIndex(index);
    }, []);

    const close = useCallback(() => {
        setSelectedIndex(null);
        requestAnimationFrame(() => triggerRef.current?.focus());
    }, []);

    useEffect(() => {
        if (selectedIndex === null) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
        };
    }, [selectedIndex]);

    const drawn = inView && fan.width > 0;
    const activeWires = active !== null ? wires.filter(w => w.g === active) : [];

    return (
        <section className="relative bg-white py-8 md:py-12">
            <style>{`
                @keyframes ia-pulse { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
                .ia-pulse { animation: ia-pulse 1.5s linear infinite; }
                @media (prefers-reduced-motion: reduce) { .ia-pulse { animation: none; opacity: 0; } }
            `}</style>

            {/* ---- header ---- */}
            <motion.div
                variants={headerVariants}
                initial={reduce ? false : 'hidden'}
                whileInView="show"
                viewport={{ once: true, amount: 0.6 }}
                className="mx-auto mb-8 flex w-full max-w-7xl flex-col gap-6 px-6 md:mb-10 lg:flex-row lg:items-end lg:justify-between"
            >
                <div className="max-w-3xl">
                    <h2 className="overflow-hidden pb-1 text-4xl font-semibold leading-none tracking-[-0.045em] text-slate-900 sm:text-5xl md:text-6xl">
                        <motion.span className="block" variants={riseVariants}>
                            Investment Areas
                        </motion.span>
                    </h2>
                    <motion.p
                        variants={fadeVariants}
                        className="mt-5 max-w-2xl text-lg font-light leading-relaxed text-slate-500 pb-4"
                    >
                        Explore the investment areas shaping our portfolio, from grid modernization and resilient infrastructure to transportation, buildings, and industry. The more lines an area has, the more committed
                        funding it holds.
                    </motion.p>
                    <motion.p variants={fadeVariants} className="mt-2 text-sm text-slate-500">
                        *Some projects may be associated with multiple investment areas.
                    </motion.p>
                </div>

                <motion.div variants={fadeVariants} className="shrink-0">
                    <motion.div whileHover="hover" initial="rest" animate="rest">
                        <Link
                            href="/projects?view=spending"
                            className="relative inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-slate-900"
                        >
                            See all investment areas
                            <motion.span variants={{ rest: { x: 0, y: 0 }, hover: { x: 3, y: -3 } }}>
                                <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
                            </motion.span>
                            <motion.span
                                aria-hidden
                                className="absolute bottom-1.5 left-0 h-0.5 w-full origin-left"
                                style={{ backgroundColor: ACCENT }}
                                variants={{ rest: { scaleX: 0.3 }, hover: { scaleX: 1 } }}
                                transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                            />
                        </Link>
                    </motion.div>
                </motion.div>
            </motion.div>
            <div ref={wrapperRef} className="relative">
                <div
                    ref={scrollerRef}
                    onPointerLeave={() => setHovered(null)}
                    className="relative h-130 overflow-y-auto [scrollbar-width:none] md:h-150 [&::-webkit-scrollbar]:hidden"
                >
                    <div className="grid grid-cols-[minmax(92px,30%)_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_min(700px,56vw)_max(24px,calc((100%_-_80rem)/2_+_24px))]">
                        <div
                            ref={fanRef}
                            className="sticky top-0 h-130 overflow-hidden md:h-150"
                        >
                            {fan.width > 0 && (
                                <svg
                                    width={fan.width}
                                    height={fan.height}
                                    className="absolute inset-0"
                                    fill="none"
                                    aria-hidden
                                >
                                    {wires.map(w => {
                                        const isActive = active === w.g;
                                        const isDim = active !== null && !isActive;
                                        return (
                                            <motion.path
                                                key={`${w.g}-${w.k}`}
                                                ref={el => {
                                                    wireRefs.current[w.i] = el;
                                                }}
                                                strokeLinecap="round"
                                                initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                                                animate={{
                                                    pathLength: drawn || reduce ? 1 : 0,
                                                    opacity: drawn || reduce ? 1 : 0,
                                                    stroke: isActive ? ACCENT : isDim ? WIRE_DIM : WIRE,
                                                    strokeWidth: isActive ? 1.9 : 1,
                                                }}
                                                transition={{
                                                    pathLength: { duration: 1.25, delay: w.delay, ease: EASE },
                                                    opacity: { duration: 0.2, delay: w.delay },
                                                    stroke: { duration: 0.3 },
                                                    strokeWidth: { duration: 0.3 },
                                                }}
                                                style={{ pointerEvents: 'visibleStroke', cursor: 'pointer' }}
                                                onPointerEnter={e => activate(w.g, e)}
                                                onClick={() => open(w.g)}
                                            />
                                        );
                                    })}

                                    {drawn &&
                                        !reduce &&
                                        activeWires.map(w => (
                                            <path
                                                key={`pulse-${w.i}`}
                                                ref={registerPulse(w.i)}
                                                className="ia-pulse"
                                                pathLength={1}
                                                stroke={ACCENT_SOFT}
                                                strokeWidth={1.6}
                                                strokeLinecap="round"
                                                strokeDasharray="0.07 0.93"
                                                style={{
                                                    animationDelay: `${-w.k * 0.09}s`,
                                                    pointerEvents: 'none',
                                                }}
                                            />
                                        ))}
                                </svg>
                            )}
                        </div>

                        <div className="relative">
                            {rows.map(row => (
                                <div
                                    key={row.area.id}
                                    style={{ position: 'absolute', top: row.top, left: 0, right: 0 }}
                                >
                                    <AreaRow
                                        row={row}
                                        scrollY={scrollY}
                                        viewportHeight={fan.height}
                                        focusAt={focusAt}
                                        isActive={active === row.index}
                                        isDim={active !== null && active !== row.index}
                                        revealed={drawn || !!reduce}
                                        compact={compact}
                                        onActivate={activate}
                                        onSelect={open}
                                    />
                                </div>
                            ))}
                            <div style={{ height: contentHeight }} />
                        </div>
                    </div>
                </div>

                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 left-0"
                    style={{ width: Math.round(fan.width * (compact ? 0.6 : 0.5)) }}
                >
                    <div
                        className="absolute inset-0 backdrop-blur-[4px]"
                        style={{
                            maskImage: LEFT_FADE,
                            WebkitMaskImage: LEFT_FADE,
                        }}
                    />
                    <div className="absolute inset-0" style={{ background: LEFT_WASH }} />
                </div>

                <motion.div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 top-0 h-24 backdrop-blur-[2px]"
                    style={{
                        opacity: topMask,
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.92), rgba(255,255,255,0.55) 45%, rgba(255,255,255,0))',
                        maskImage: 'linear-gradient(180deg, black 30%, transparent)',
                        WebkitMaskImage: 'linear-gradient(180deg, black 30%, transparent)',
                    }}
                />
                <motion.div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-40 backdrop-blur-[4px]"
                    style={{
                        opacity: scrollable ? bottomMask : 0,
                        background:
                            'linear-gradient(0deg, #fff 0%, rgba(255,255,255,0.96) 22%, rgba(255,255,255,0.78) 45%, rgba(255,255,255,0.4) 70%, rgba(255,255,255,0))',
                        maskImage: 'linear-gradient(0deg, black 45%, transparent)',
                        WebkitMaskImage: 'linear-gradient(0deg, black 45%, transparent)',
                    }}
                />

                {scrollable && (
                    <div
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 right-0 left-0 md:left-auto"
                        style={compact ? undefined : { width: LIST_WIDTH, right: RIGHT_GUTTER }}
                    >
                        <motion.div
                            className="absolute bottom-3 right-6 flex items-center gap-1.5 text-[13px] font-medium text-slate-600 md:right-8"
                            style={{ opacity: hintOpacity }}
                        >
                            Scroll for all {rows.length} areas
                            <motion.span
                                animate={reduce ? undefined : { y: [0, 4, 0] }}
                                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                            >
                                <ChevronDown className="h-4 w-4" />
                            </motion.span>
                        </motion.div>
                    </div>
                )}
            </div>

            <motion.p
                className="mt-5 px-6 text-sm text-slate-600 md:ml-auto md:px-4"
                style={compact ? undefined : { width: LIST_WIDTH, marginRight: RIGHT_GUTTER }}
                initial={reduce ? false : { opacity: 0 }}
                animate={drawn ? { opacity: 1 } : undefined}
                transition={{ duration: 0.6, delay: 1.6 }}
            >
                {touch ? 'Tap' : 'Select'} an area to see its largest projects.
            </motion.p>

            <AnimatePresence>
                {selectedRow && (
                    <AreaDialog key={selectedRow.area.id} row={selectedRow} onClose={close} />
                )}
            </AnimatePresence>
        </section>
    );
}