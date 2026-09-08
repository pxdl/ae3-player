import { createContext } from "react";
import type { AudioSession } from "../../core/audio/audio-session.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { MusicController } from "./music-controller.ts";
import type { MusicViewContext } from "./music-types.ts";

export interface MusicContextValue extends MusicViewContext {
    readonly controller: MusicController;
    readonly session: DiscSession;
    readonly audio: AudioSession;
    readonly active: boolean;
    readonly lifetime: ResourceLifetime;
}

export const MusicContext = createContext<MusicContextValue | null>(null);
