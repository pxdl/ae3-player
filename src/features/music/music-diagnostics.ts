import type { Timeline } from "../../core/audio/timeline.ts";
import type { EngineConfig } from "../../core/audio/player.ts";

export interface MusicConfig {
    readonly songvol: number;
    readonly revDepth: number;
    readonly exact: boolean;
    readonly gaussian: boolean;
    readonly loop: boolean;
    readonly cueOn: boolean;
    readonly cueScale: number;
    readonly duckDemo: boolean;
    readonly duckPhone: boolean;
}

export interface MusicDiagnostics {
    readonly timeline: Timeline | null;
    readonly sel: number;
    readonly playingIdx: number;
    readonly loading: boolean;
    readonly finished: boolean;
    readonly authored: boolean;
    readonly cfg: MusicConfig;
}

export function engineConfig(config: MusicConfig): EngineConfig {
    return {
        songvol: config.songvol,
        revDepth: config.revDepth,
        exact: config.exact,
        gaussian: config.gaussian,
        loop: config.loop ? 0x7f : 0,
        cueOn: config.cueOn,
        cueScale: config.cueScale,
        duckDemo: config.duckDemo,
        duckPhone: config.duckPhone,
    };
}
