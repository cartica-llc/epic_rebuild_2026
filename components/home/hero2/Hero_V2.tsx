//components/home/hero2/Hero_V2.tsx

'use client';

import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import {
    motion,
    useMotionValue,
    useReducedMotion,
    useScroll,
    useSpring,
    useTransform,
} from 'motion/react';
import { useAnimate } from 'motion/react-mini';
import { HeroPowerLines } from './HeroPowerLines';
import { HeroPulseProvider } from './HeroPulseContext';
import { RotatingHeadline } from './RotatingHeadline';
import { PortfolioSearchCard } from './PortfolioSearchCard';
import { HeroQuickActions } from './HeroQuickActions';

const SCENE_HEIGHT = 'clamp(360px, 40vw, 740px)';
const POP_AT = 0.3;
const RETURN_AT = 0.25;
const PHONE_MAX_WIDTH = 767;
const PHONE_POP_AT = 0.4;
const PHONE_RETURN_AT = 0.5;
const RISE_SECONDS = 0.8;
const DIM = 0.45;
const CARD_RADIUS = 28;
const OVERLAP = 48;
const CARD_PADDING = 40;

type Metrics = { top: number; height: number; vh: number; phone: boolean };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

const slideTo = (y: number) => `translateY(${y}px)`;

const readShift = (el: Element) => {
    const { transform } = getComputedStyle(el);
    return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
};

function findNextSection(hero: HTMLElement): HTMLElement | null {
    let el: HTMLElement | null = hero;
    while (el && el !== document.body && el.tagName !== 'MAIN') {
        const next = el.nextElementSibling;
        if (next instanceof HTMLElement) return next.tagName === 'FOOTER' ? null : next;
        el = el.parentElement;
    }
    return null;
}

export function Hero_V2() {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const sectionRef = useRef<HTMLElement | null>(null);
    const runwayRef = useRef<HTMLDivElement | null>(null);
    const dimRef = useRef<HTMLDivElement | null>(null);
    const capRef = useRef<HTMLDivElement | null>(null);
    const metrics = useMotionValue<Metrics>({ top: 0, height: 0, vh: 0, phone: false });
    const reduce = useReducedMotion();
    const [, animate] = useAnimate();

    useEffect(() => {
        const section = sectionRef.current;
        const wrapper = wrapperRef.current;
        if (!section || !wrapper) return;

        const measure = () => {
            const height = section.offsetHeight;
            const vh = window.innerHeight;
            const phone = window.innerWidth <= PHONE_MAX_WIDTH && height > vh;
            wrapper.style.setProperty(
                '--hero-pin',
                phone ? '-9999px' : `min(0px, calc(100svh - ${height}px))`,
            );
            metrics.set({
                top: wrapper.getBoundingClientRect().top + window.scrollY,
                height,
                vh,
                phone,
            });
        };

        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(section);
        window.addEventListener('resize', measure);
        return () => {
            ro.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [metrics]);

    useEffect(() => {
        const wrapper = wrapperRef.current;
        const hero = sectionRef.current;
        const runway = runwayRef.current;
        const dim = dimRef.current;
        const cap = capRef.current;
        const card = wrapper && findNextSection(wrapper);
        if (reduce || !wrapper || !hero || !runway || !dim || !cap || !card) return;

        const root = document.documentElement;

        const previousStyle = card.getAttribute('style');
        const cardCss = getComputedStyle(card);

        const gap = card.getBoundingClientRect().top - wrapper.getBoundingClientRect().bottom;
        const margin = (parseFloat(cardCss.marginTop) || 0) - gap - OVERLAP;
        Object.assign(card.style, {
            position: 'relative',
            zIndex: '1',
            marginTop: `calc(${margin}px - 100vh)`,
            paddingTop: `${(parseFloat(cardCss.paddingTop) || 0) + CARD_PADDING}px`,
            backgroundColor: '#ffffff',
            border: 'none',
            boxShadow: 'none',
            willChange: 'transform',
        });
        runway.style.height = '100vh';
        cap.style.display = 'block';

        const above: HTMLElement[] = [];
        for (let el: Element | null = wrapper; el && el !== document.body; el = el.parentElement) {
            for (let s = el.previousElementSibling; s; s = s.previousElementSibling) {
                if (s instanceof HTMLElement && s.offsetHeight && getComputedStyle(s).position !== 'fixed') above.push(s);
            }
        }

        const getMarks = () => {
            const { top, height, vh, phone } = metrics.get();
            const cardTop = Math.ceil(top + height - OVERLAP);
            const hidden = Math.max(0, height - vh);
            return {
                vh,
                cardTop,
                heroEnd: top + hidden,
                popAt: phone
                    ? top + hidden + vh * PHONE_POP_AT
                    : top + Math.max(height * POP_AT, hidden, height - OVERLAP - vh * 0.85),
                returnAt: phone ? top + hidden * PHONE_RETURN_AT : cardTop - vh * RETURN_AT,
            };
        };

        const movers = [card, cap, hero, ...above];
        let raised = false;
        let running: { cancel: () => void }[] = [];
        let finish: (() => void) | null = null;
        let unlock: (() => void) | null = null;
        let settleTimer: number | undefined;
        let holdTimer: number | undefined;

        let direction: 1 | -1 | 0 = 0;
        let lastTurn = -Infinity;
        let lastY = window.scrollY;
        let lastScroll = 0;
        let speed = 0;

        let lastWheel = -Infinity;
        let lastDelta = 0;
        let lastTab = -Infinity;
        let touching = false;
        let usingTouch = false;

        const jumpTo = (y: number) => {
            window.scrollTo({ top: y, behavior: 'instant' });
            lastY = window.scrollY;
        };

        const clearShifts = () => movers.forEach((el) => (el.style.transform = ''));

        const rest = (next: boolean) => {
            raised = next;
            finish = null;
            running.forEach((a) => a.cancel());
            running = [];
            clearShifts();
            dim.style.opacity = String(next ? DIM : 0);
        };

        const lock = () => {
            if (unlock) return;
            const { overflow, paddingRight } = root.style;
            const scrollbar = window.innerWidth - root.clientWidth;
            if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
            root.style.overflow = 'hidden';
            unlock = () => {
                root.style.overflow = overflow;
                root.style.paddingRight = paddingRight;
                unlock = null;
            };
        };
        const release = () => {
            window.clearInterval(holdTimer);
            unlock?.();
        };

        const releaseWhenQuiet = () => {
            const since = performance.now();
            window.clearInterval(holdTimer);
            holdTimer = window.setInterval(() => {
                const now = performance.now();
                if (now - lastWheel > 100 || now - since > 900) release();
            }, 30);
        };

        const move = (next: boolean) => {
            window.clearTimeout(settleTimer);
            window.clearInterval(holdTimer);

            const from = movers.map(readShift);
            const to = movers.map(() => 0);
            const dimFrom = Number(getComputedStyle(dim).opacity);
            const startSpeed = performance.now() - lastScroll < 60 ? Math.abs(speed) : 0;
            running.forEach((a) => a.cancel());
            clearShifts();
            lock();

            const y = window.scrollY;
            const { cardTop, heroEnd, vh } = getMarks();
            const target = next ? Math.min(cardTop, root.scrollHeight - window.innerHeight) : 0;

            const catchUpAtEnd = next && y >= heroEnd;
            if (catchUpAtEnd) {
                to[0] = to[1] = y - target;
            } else {
                const tops = () => movers.map((el) => el.getBoundingClientRect().top);
                const before = tops();
                jumpTo(target);
                tops().forEach((top, i) => (from[i] += before[i] - top));

                if (!next) for (let i = 3; i < movers.length; i++) from[i] = from[2];
            }

            const distance = Math.max(1, Math.abs(to[0] - from[0]));
            const duration = RISE_SECONDS * Math.min(1, 0.55 + distance / vh);
            const push = Math.min(3, (startSpeed * duration) / distance);
            const ease: [number, number, number, number] = [0.3, 0.3 * push, 0.1, 1];

            const done = () => {
                if (finish !== done) return;
                if (catchUpAtEnd) jumpTo(target);
                rest(next);
                releaseWhenQuiet();
            };
            raised = next;
            finish = done;

            running = movers.flatMap((el, i) =>
                from[i] === to[i] && i > 0
                    ? []
                    : animate(
                        el,
                        { transform: [slideTo(from[i]), slideTo(to[i])] },
                        { duration, ease, onComplete: i === 0 ? done : undefined },
                    ),
            );
            running.push(animate(dim, { opacity: [dimFrom, next ? DIM : 0] }, { duration, ease }));
        };

        const turn = (next: 1 | -1) => {
            if (next === direction) return;
            direction = next;
            lastTurn = performance.now();
            speed = 0;
            if (finish) move(next === 1);
            else release();
        };

        const nextMove = (): boolean | null => {
            if (finish || unlock || touching || !metrics.get().height) return null;

            if (performance.now() - lastTab < 1000) return null;
            const focused = document.activeElement;
            if (usingTouch && focused?.matches('input, textarea') && hero.contains(focused)) return null;

            const { cardTop, popAt, returnAt } = getMarks();
            const y = window.scrollY;
            if (direction === 1 && y >= popAt && y < cardTop - 1) {
                return y < root.scrollHeight - window.innerHeight - 1 ? true : null;
            }
            if (direction === -1 && y <= returnAt && y > 1) return false;
            return null;
        };
        const moveIfNeeded = () => {
            const next = nextMove();
            if (next !== null) move(next);
        };

        const sync = () => {
            if (finish || !metrics.get().height) return;
            const { cardTop, popAt } = getMarks();
            const y = window.scrollY;
            if (!raised && y >= cardTop - 1) rest(true);
            else if (raised && y < popAt - 40) {
                const shade = Number(getComputedStyle(dim).opacity);
                rest(false);
                running = [animate(dim, { opacity: [shade, 0] }, { duration: 0.3 })];
            }
        };

        const onScroll = () => {
            const y = window.scrollY;
            const now = performance.now();
            const moved = Math.sign(y - lastY) as 1 | -1 | 0;
            const leftover = moved !== direction && now - lastTurn < 250;
            if (finish || !moved) {
                lastY = y;
                return;
            }
            if (!leftover) direction = moved;

            const elapsed = now - lastScroll;
            if (elapsed > 100 || leftover) speed = 0;
            else if (elapsed > 0) speed += (((y - lastY) / elapsed) * 1000 - speed) * 0.35;
            lastScroll = now;
            lastY = y;

            sync();
            window.clearTimeout(settleTimer);

            if (nextMove() === null) return;
            if (now - lastWheel < 200) moveIfNeeded();
            else settleTimer = window.setTimeout(moveIfNeeded, 120);
        };

        const onWheel = (e: WheelEvent) => {
            if (e.ctrlKey || !e.deltaY) return;
            lastWheel = performance.now();
            usingTouch = false;
            const way = e.deltaY > 0 ? 1 : -1;
            const push = Math.abs(e.deltaY);

            if (way !== direction) {
                if (!finish || push >= 4 || e.deltaMode !== 0) turn(way);
            } else if (!finish && unlock && push > lastDelta * 1.25 + 2) {
                release();
            }
            lastDelta = push;
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Tab') {
                lastTab = performance.now();
                finish?.();
                release();
            } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') {
                turn(-1);
            } else if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'End') {
                turn(1);
            }
        };

        const onFocusIn = (e: FocusEvent) => {
            const { heroEnd } = getMarks();
            if (performance.now() - lastTab > 1000 || window.scrollY <= heroEnd) return;
            if (!(e.target instanceof Node) || !hero.contains(e.target)) return;
            direction = -1;
            jumpTo(heroEnd);
            rest(false);
        };
        const onTouchStart = () => {
            touching = true;
            usingTouch = true;
        };
        const onTouchEnd = (e: TouchEvent) => {
            touching = e.touches.length > 0;
            window.clearTimeout(settleTimer);
            settleTimer = window.setTimeout(moveIfNeeded, 120);
        };
        let width = window.innerWidth;
        const onResize = () => {
            if (window.innerWidth === width) return;
            width = window.innerWidth;
            finish?.();
        };

        rest(window.scrollY >= getMarks().popAt);
        const stopMeasuring = metrics.on('change', sync);
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('wheel', onWheel, { passive: true });
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('focusin', onFocusIn);
        window.addEventListener('resize', onResize);
        window.addEventListener('touchstart', onTouchStart, { passive: true });
        window.addEventListener('touchend', onTouchEnd, { passive: true });
        window.addEventListener('touchcancel', onTouchEnd, { passive: true });
        return () => {
            rest(false);
            release();
            stopMeasuring();
            window.clearTimeout(settleTimer);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('wheel', onWheel);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('focusin', onFocusIn);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('touchstart', onTouchStart);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchEnd);
            runway.style.height = '';
            cap.style.display = 'none';
            if (previousStyle === null) card.removeAttribute('style');
            else card.setAttribute('style', previousStyle);
        };
    }, [animate, metrics, reduce]);

    const { scrollY } = useScroll();

    const throughHero = useTransform(() => {
        const y = scrollY.get();
        const { top, height } = metrics.get();

        return height ? Math.min(POP_AT, clamp01((y - top) / height)) : 0;
    });

    const spring = { stiffness: 140, damping: 30, mass: 0.4 };
    const heroProgress = useSpring(throughHero, spring);

    const headlineY = useTransform(heroProgress, [0, 0.5], [0, reduce ? 0 : -64]);
    const headlineOpacity = useTransform(heroProgress, [0, 0.4], [1, reduce ? 1 : 0.15]);
    const introY = useTransform(heroProgress, [0, 0.5], [0, reduce ? 0 : -40]);
    const introOpacity = useTransform(heroProgress, [0.05, 0.45], [1, reduce ? 1 : 0.2]);

    return (
        <HeroPulseProvider>
            <div ref={wrapperRef} className="relative z-0">
                <section
                    ref={sectionRef}
                    className="sticky w-full overflow-hidden bg-white pt-2 lg:h-dvh"
                    style={{
                        top: 'var(--hero-pin, 0px)',
                    }}
                >
                    <div className="pointer-events-none absolute inset-0 z-0 hidden md:block">
                        <HeroPowerLines />
                    </div>
                    <div
                        className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-b from-slate-50 via-[#eef3f8] via-75% to-white md:hidden"
                        aria-hidden="true"
                    />
                    <div
                        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[3px] bg-gradient-to-r from-sky-600 via-emerald-600 to-rose-600 opacity-70"
                        aria-hidden="true"
                    />
                    <div
                        className="relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 pb-28 sm:px-6 md:pb-[calc(var(--scene)*0.45)] lg:px-8 lg:pt-16"
                        style={{ '--scene': SCENE_HEIGHT } as CSSProperties}
                    >
                        <motion.div style={{ y: headlineY, opacity: headlineOpacity }}>
                            <motion.div
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.6, delay: 0.2 }}
                            >
                                <RotatingHeadline />
                            </motion.div>
                        </motion.div>
                        <motion.div style={{ y: introY, opacity: introOpacity }}>
                            <motion.p
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.6, delay: 0.35 }}
                                className="max-w-2xl pb-6 text-sm leading-relaxed text-slate-600 sm:text-lg"
                            >
                                The Electric Program Investment Charge (EPIC) is a ratepayer-funded initiative driving breakthrough research, development, and deployment of clean energy solutions across California.
                            </motion.p>
                        </motion.div>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.6, delay: 0.5 }}
                            className="md:pb-6"
                        >
                            <PortfolioSearchCard />
                        </motion.div>
                        <div className="-mx-4 -mb-2 -mt-4 sm:-mx-6 md:hidden">
                            <HeroPowerLines inline />
                        </div>
                        <div className="md:hidden">
                            <HeroQuickActions variant="list" />
                        </div>
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.6, delay: 0.65 }}
                            className="hidden md:block"
                        >
                            <HeroQuickActions />
                        </motion.div>
                    </div>
                    <div ref={dimRef} className="pointer-events-none absolute inset-0 z-20 bg-white opacity-0" aria-hidden="true" />
                </section>
                <div ref={runwayRef} aria-hidden="true" />
                <div
                    ref={capRef}
                    className="pointer-events-none absolute inset-x-0 hidden bg-white will-change-transform"
                    style={{
                        bottom: `calc(100vh + ${OVERLAP - 1}px)`,
                        height: CARD_RADIUS + 1,
                        borderRadius: `${CARD_RADIUS}px ${CARD_RADIUS}px 0 0`,
                    }}
                    aria-hidden="true"
                />
            </div>
        </HeroPulseProvider>
    );
}