import { createContext } from "react";
import type { AudioSession, AudioSessionSnapshot } from "../../core/audio/audio-session.ts";
import type { Snapshot } from "../../core/audio/player.ts";
import type {
    SeCatalog,
    SeRequestInfo,
} from "../../core/audio/se.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import type { EffectsRow } from "./effects-domain.ts";
import type { EffectsDiagnostics } from "./effects-diagnostics.ts";

export type EffectsCatalogPhase =
    | "idle"
    | "loading"
    | "extracting"
    | "ready"
    | "error";

export type EffectsExportMode = "once" | 10 | 30 | 60;

export interface EffectsConfig {
    readonly volume: number;
    readonly exact: boolean;
    readonly gaussian: boolean;
    readonly revDepth: number;
    readonly loop: boolean;
}

export interface EffectsMeasurement {
    readonly frames: number | null;
    readonly estimated: boolean;
    readonly sustained: boolean;
    readonly measuring: boolean;
    readonly error: string | null;
}

export interface EffectsTransport {
    readonly frame: number;
    readonly displayFrame: number;
    readonly duration: number;
    readonly playing: boolean;
    readonly finished: boolean;
    readonly pastEvents: boolean;
}

export interface EffectsContextValue {
    readonly session: DiscSession;
    readonly audio: AudioSession;
    readonly audioState: AudioSessionSnapshot;
    readonly active: boolean;
    readonly catalog: SeCatalog | null;
    readonly catalogPhase: EffectsCatalogPhase;
    readonly catalogMessage: StatusMessage | null;
    readonly catalogProgress: ProgressState | null;
    readonly needsSource: boolean;
    readonly extracting: boolean;
    readonly search: string;
    readonly sourceFilter: string;
    readonly sources: readonly string[];
    readonly setSearch: (value: string) => void;
    readonly setSourceFilter: (value: string) => void;
    readonly extract: () => void;
    readonly attachIso: (file: File) => void;
    readonly rows: readonly EffectsRow[];
    readonly selectedIndex: number;
    readonly selectedRow: EffectsRow | null;
    readonly selectRow: (index: number, play: boolean) => void;
    readonly toggleBank: (row: Extract<EffectsRow, { kind: "bank" }>) => void;
    readonly openBank: string | null;
    readonly shape: Uint16Array | null;
    readonly details: readonly (readonly (SeRequestInfo | null)[])[] | null;
    readonly currentInfo: (row?: EffectsRow | null) => SeRequestInfo | null;
    readonly playingRow: Extract<EffectsRow, { kind: "cue" }> | null;
    readonly playingInfo: SeRequestInfo | null;
    readonly loading: boolean;
    readonly config: EffectsConfig;
    readonly setVolume: (value: number) => void;
    readonly toggleLoop: () => void;
    readonly toggleExact: () => void;
    readonly toggleKernel: () => void;
    readonly toggleReverb: () => void;
    readonly togglePlay: () => void;
    readonly seekFrame: (frame: number, fromTransport?: boolean) => void;
    readonly measurement: EffectsMeasurement;
    readonly transport: EffectsTransport;
    readonly lengthLabel: string;
    readonly eventLabel: string;
    readonly sourceLabel: string;
    readonly seekLimited: boolean;
    readonly status: StatusMessage | null;
    readonly progress: ProgressState | null;
    readonly exportBusy: boolean;
    readonly exportCue: (mode: EffectsExportMode) => void;
    readonly exportBank: () => void;
    readonly getSnapshot: () => Snapshot | null;
    readonly visualizerReset: number;
    readonly readDiagnostics: () => EffectsDiagnostics;
}

export const EffectsContext = createContext<EffectsContextValue | null>(null);
