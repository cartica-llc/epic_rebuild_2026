'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';


export type PulseKind = 'area' | 'search';

export type Pulse = {
    id: number;
    kind: PulseKind;
};

type HeroPulseValue = {
    activeArea: number;
    pulse: Pulse | null;
    setActiveArea: (index: number) => void;
    firePulse: (kind: PulseKind) => void;
};

const HeroPulseContext = createContext<HeroPulseValue | null>(null);

export function HeroPulseProvider({ children }: { children: ReactNode }) {
    const [activeArea, setActive] = useState(0);
    const [pulse, setPulse] = useState<Pulse | null>(null);

    const firePulse = useCallback((kind: PulseKind) => {
        setPulse({ id: Date.now() + Math.random(), kind });
    }, []);

    const setActiveArea = useCallback(
        (index: number) => {
            setActive(index);
            firePulse('area');
        },
        [firePulse],
    );

    const value = useMemo(
        () => ({ activeArea, pulse, setActiveArea, firePulse }),
        [activeArea, pulse, setActiveArea, firePulse],
    );

    return <HeroPulseContext.Provider value={value}>{children}</HeroPulseContext.Provider>;
}

export function useHeroPulse() {
    return useContext(HeroPulseContext);
}