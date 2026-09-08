import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { AudioSession } from "../../core/audio/audio-session.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { MusicDiagnostics } from "./music-diagnostics.ts";
import { MusicContext } from "./music-context.ts";
import { MusicController } from "./music-controller.ts";

export interface MusicProviderProps {
    session: DiscSession;
    audio: AudioSession;
    active: boolean;
    lifetime: ResourceLifetime;
    children: ReactNode;
    onDiagnostics?: (read: () => MusicDiagnostics) => () => void;
}

export function MusicProvider({
    session,
    audio,
    active,
    lifetime,
    children,
    onDiagnostics,
}: MusicProviderProps) {
    const [controller] = useState(() => new MusicController(session, audio, lifetime));

    useEffect(() => {
        controller.attach();
        const unregister = lifetime.register(() => controller.disposeOwned());
        return () => {
            unregister();
            controller.disposeOwned();
        };
    }, [controller, lifetime]);

    useEffect(() => {
        controller.setActive(active);
    }, [active, controller]);

    useEffect(() => {
        if (!onDiagnostics) return;
        return onDiagnostics(() => controller.readDiagnostics());
    }, [controller, onDiagnostics]);

    const value = useMemo(() => ({
        controller,
        session,
        audio,
        active,
        lifetime,
        structural: controller.structural,
        readout: controller.readout,
    }), [active, audio, controller, lifetime, session]);

    return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
}
