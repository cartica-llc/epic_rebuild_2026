'use client';

import { useRef } from 'react';
import {
    AnimatePresence,
    motion,
    useReducedMotion,
    useScroll,
    useTransform,
} from 'motion/react';
import { useHeroPulse } from './HeroPulseContext';

type Tower = { x: number; y: number; k: number };

const TOWERS: Tower[] = [
    { x: -60, y: 228, k: 1.45 },
    { x: 210, y: 224, k: 1.3 },
    { x: 450, y: 219, k: 1.13 },
    { x: 660, y: 214, k: 0.96 },
    { x: 840, y: 209, k: 0.8 },
    { x: 990, y: 205, k: 0.66 },
    { x: 1112, y: 202, k: 0.54 },
    { x: 1212, y: 199, k: 0.44 },
    { x: 1295, y: 197, k: 0.36 },
    { x: 1365, y: 195, k: 0.29 },
    { x: 1425, y: 194, k: 0.23 },
    { x: 1475, y: 193, k: 0.18 },
];

const ARMS: [number, number][] = [
    [76, 26],
    [92, 21],
    [107, 16],
];

const AREA_TOWERS = [2, 3, 4, 5, 3, 4];
const BRAND = ['#0284c7', '#059669', '#e11d48'];

function towerPath({ x, y, k }: Tower): string {
    const p = (a: number, b: number) => `${(x + a * k).toFixed(1)} ${(y - b * k).toFixed(1)}`;
    let d =
        `M${p(-14, 0)}L${p(-4, 70)}L${p(-4, 112)}L${p(0, 122)}L${p(4, 112)}L${p(4, 70)}L${p(14, 0)}` +
        `M${p(-14, 0)}L${p(9, 36)}L${p(-4, 70)}M${p(14, 0)}L${p(-9, 36)}L${p(4, 70)}L${p(-4, 90)}L${p(4, 112)}` +
        `M${p(-9, 36)}L${p(9, 36)}M${p(-4, 70)}L${p(4, 70)}`;
    for (const [h, w] of ARMS) {
        d += `M${p(-4, h + 5)}L${p(-w, h)}L${p(w, h)}L${p(4, h + 5)}`;
    }
    return d;
}

function wirePath(level: number, side: -1 | 1): string {
    const [h, w] = ARMS[level];
    const pts = TOWERS.map((t) => [t.x + side * w * t.k, t.y - h * t.k] as const);
    let d = `M${pts[0][0].toFixed(0)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
        const [x1, y1] = pts[i - 1];
        const [x2, y2] = pts[i];
        const sag = (x2 - x1) * 0.11;
        d += `Q${((x1 + x2) / 2).toFixed(0)} ${((y1 + y2) / 2 + sag).toFixed(1)} ${x2.toFixed(0)} ${y2.toFixed(1)}`;
    }
    return d;
}

const TOWER_PATHS = TOWERS.map(towerPath);
const WIRE_PATHS = [0, 1, 2].flatMap((level) => [wirePath(level, -1), wirePath(level, 1)]);
const TOP_WIRES = [4, 5];

const FAR_HILLS =
    'M0 168C90 150 150 120 236 128S380 168 470 146S620 84 720 92S850 138 930 122S1070 52 1160 60S1300 112 1440 84V240H0Z';
const NEAR_HILLS =
    'M0 206C140 188 260 176 400 186S660 170 800 160S1060 148 1180 138S1360 150 1440 140V240H0Z';

const INLINE_HEIGHT = 'clamp(190px, 48vw, 300px)';

const BACKGROUND_MASK = 'linear-gradient(to bottom, transparent 0%, #000 32%, #000 62%, transparent 100%)';
const INLINE_MASK = 'linear-gradient(to bottom, transparent 0%, #000 14%, #000 72%, transparent 100%)';

export function HeroPowerLines({ inline = false }: { inline?: boolean }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const reduce = useReducedMotion();
    const hero = useHeroPulse();

    const { scrollYProgress } = useScroll({
        target: ref,
        offset: ['start start', 'end start'],
    });

    const farY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 70]);
    const towersY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 40]);
    const nearY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 18]);
    const sceneOpacity = useTransform(scrollYProgress, [0, 0.8], [1, reduce ? 1 : 0.55]);

    const activeArea = hero?.activeArea ?? 0;
    const towerIndex = AREA_TOWERS[activeArea % AREA_TOWERS.length];
    const activeTower = TOWERS[towerIndex];
    const topX = activeTower.x;
    const topY = activeTower.y - 122 * activeTower.k;
    const glowColor = BRAND[activeArea % BRAND.length];

    const pulse = hero?.pulse ?? null;
    const pulseWires = pulse?.kind === 'search' ? WIRE_PATHS.map((_, i) => i) : TOP_WIRES;

    return (
        <div
            ref={ref}
            className={inline ? 'pointer-events-none relative w-full' : 'pointer-events-none absolute inset-0'}
            style={inline ? { height: INLINE_HEIGHT } : undefined}
            aria-hidden="true"
        >
            {!inline && (
                <div className="absolute inset-0 bg-gradient-to-b from-slate-50 via-[#eef3f8] via-60% to-white" />
            )}

            <motion.svg
                viewBox={inline ? '140 40 1180 200' : '140 0 1180 240'}
                preserveAspectRatio="xMidYMax slice"
                className={inline ? 'absolute inset-0 h-full w-full' : 'absolute inset-x-0 bottom-0 w-full'}
                fill="none"
                style={{
                    opacity: sceneOpacity,
                    height: inline ? '100%' : 'clamp(360px, 40vw, 740px)',
                    WebkitMaskImage: inline ? INLINE_MASK : BACKGROUND_MASK,
                    maskImage: inline ? INLINE_MASK : BACKGROUND_MASK,
                }}
            >
                <defs>
                    <linearGradient id="epicPulse" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#0284c7" />
                        <stop offset="50%" stopColor="#059669" />
                        <stop offset="100%" stopColor="#e11d48" />
                    </linearGradient>
                </defs>

                <motion.path d={FAR_HILLS} fill="#e3eaf2" style={{ y: farY }} />

                <motion.g style={{ y: towersY }}>
                    <g stroke="#94a3b8" strokeWidth={1} opacity={0.6}>
                        {WIRE_PATHS.map((d, i) => (
                            <motion.path
                                key={d}
                                d={d}
                                initial={reduce ? false : { pathLength: 0 }}
                                animate={{ pathLength: 1 }}
                                transition={{ duration: 1.8, delay: 0.3 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                            />
                        ))}
                    </g>

                    <g stroke="#7b8ba1" strokeWidth={1.1} strokeLinejoin="round">
                        {TOWER_PATHS.map((d, i) => (
                            <motion.path
                                key={d}
                                d={d}
                                initial={reduce ? false : { opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.6, delay: 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                            />
                        ))}
                    </g>

                    {pulse && !reduce && (
                        <g key={pulse.id}>
                            {pulseWires.map((wireIndex, i) => (
                                <motion.path
                                    key={wireIndex}
                                    d={WIRE_PATHS[wireIndex]}
                                    pathLength={1}
                                    stroke="url(#epicPulse)"
                                    strokeWidth={pulse.kind === 'search' ? 2.5 : 2}
                                    strokeLinecap="round"
                                    strokeDasharray="0.12 1.2"
                                    initial={{ strokeDashoffset: 0.12, opacity: 1 }}
                                    animate={{ strokeDashoffset: -1.05, opacity: [1, 1, 0] }}
                                    transition={{
                                        duration: pulse.kind === 'search' ? 1.1 : 1.6,
                                        delay: i * 0.05,
                                        ease: 'easeInOut',
                                    }}
                                />
                            ))}
                        </g>
                    )}

                    <AnimatePresence mode="wait">
                        <motion.g
                            key={activeArea}
                            initial={reduce ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.4, delay: reduce ? 0 : 0.5 }}
                        >
                            <path
                                d={TOWER_PATHS[towerIndex]}
                                stroke={glowColor}
                                strokeWidth={1.4}
                                strokeLinejoin="round"
                            />
                            <motion.circle
                                cx={topX}
                                cy={topY}
                                fill={glowColor}
                                initial={reduce ? false : { r: 0, opacity: 0.5 }}
                                animate={{ r: 12, opacity: 0.16 }}
                                transition={{ duration: 0.8, delay: reduce ? 0 : 0.5, ease: 'easeOut' }}
                            />
                            <circle cx={topX} cy={topY} r={3.5} fill={glowColor} />
                        </motion.g>
                    </AnimatePresence>
                </motion.g>

                <motion.path d={NEAR_HILLS} fill="#d8e1ec" opacity={0.85} style={{ y: nearY }} />
            </motion.svg>
        </div>
    );
}