import type { BgmSong } from "../../vendor/extract/exdb.ts";
import type { SnapshotStats } from "../../core/audio/player.ts";
import type { Timeline } from "../../core/audio/timeline.ts";
import type { ProgressState, ReadableStore, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import type { MusicConfig } from "./music-diagnostics.ts";

export interface MusicStructuralSnapshot {
    readonly songs: readonly BgmSong[];
    readonly durations: Float64Array;
    readonly selectedIndex: number;
    readonly playingIndex: number;
    readonly loadingIndex: number;
    readonly timeline: Timeline | null;
    readonly synthLoading: boolean;
    readonly authored: boolean;
    readonly config: MusicConfig;
    readonly status: StatusMessage | null;
    readonly durationWarning: string | null;
    readonly progress: ProgressState | null;
    readonly exportBusy: boolean;
}

export interface MusicReadoutSnapshot {
    readonly currentSample: number;
    readonly durationSamples: number;
    readonly bpm: number;
    readonly loops: number;
    readonly playing: boolean;
    readonly finished: boolean;
    readonly loading: boolean;
    readonly canSeek: boolean;
    readonly cueSongvol: number | null;
    readonly stats: SnapshotStats | null;
}

export type MusicWavMode = "current" | "authored" | "loop";

export interface MusicViewContext {
    readonly structural: ReadableStore<MusicStructuralSnapshot>;
    readonly readout: ReadableStore<MusicReadoutSnapshot>;
}
