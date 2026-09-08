import type { AppRuntime } from "./app-runtime.ts";
import { ASSET_TABS } from "./navigation.ts";
import type { AssetTab } from "./navigation.ts";
import type { WorkletPlayer } from "../core/audio/player.ts";
import type { Timeline } from "../core/audio/timeline.ts";
import type { StreamPlayer } from "../core/audio/streams.ts";
import type { MusicDiagnostics } from "../features/music/music-diagnostics.ts";
import type { StreamsDiagnostics } from "../features/streams/streams-diagnostics.ts";
import type { EffectsDiagnostics } from "../features/effects/effects-diagnostics.ts";
import type { MoviesDiagnostics } from "../features/movies/movies-diagnostics.ts";
import type { ImagesDiagnostics } from "../features/images/images-diagnostics.ts";
import type { StagePreviewsDiagnostics } from "../features/stage-previews/stage-previews-diagnostics.ts";
import type { ModelsDiagnostics } from "../features/models/models-diagnostics.ts";
import type { ReportDiagnostics } from "../features/report/report-diagnostics.ts";

interface DiagnosticSnapshots {
    bgm: MusicDiagnostics;
    streams: StreamsDiagnostics;
    se: EffectsDiagnostics;
    fmv: MoviesDiagnostics;
    images: ImagesDiagnostics;
    "stage-previews": StagePreviewsDiagnostics;
    models: ModelsDiagnostics;
    report: ReportDiagnostics;
}

type DiagnosticReaders = { [K in AssetTab]?: () => DiagnosticSnapshots[K] };
type DiagnosticRegistrars = { [K in AssetTab]: (read: () => DiagnosticSnapshots[K]) => () => void };

export interface Ae3Diagnostics {
    readonly player: WorkletPlayer | null;
    readonly timeline: Timeline | null;
    readonly state: MusicDiagnostics | null;
    readonly sPlayer: StreamPlayer | null;
    readonly sState: (StreamsDiagnostics & { tab: AssetTab }) | null;
    readonly seState: EffectsDiagnostics | null;
    readonly imageState: ImagesDiagnostics | null;
    readonly stagePreviewState: StagePreviewsDiagnostics | null;
    readonly movieState: MoviesDiagnostics | null;
    readonly modelState: ModelsDiagnostics | null;
    readonly reportState: ReportDiagnostics | null;
}

export interface AppDiagnostics {
    readonly register: DiagnosticRegistrars;
    registerTab(read: () => AssetTab): () => void;
    dispose(): void;
}

declare global {
    interface Window {
        readonly __ae3?: Ae3Diagnostics;
    }
}

export function installDiagnostics(runtime: AppRuntime): AppDiagnostics {
    const readers: DiagnosticReaders = {};
    let readTab: (() => AssetTab) | null = null;
    const surface: Ae3Diagnostics = {
        get player() { return runtime.resources?.audio.player ?? runtime.selfTestAudio?.player ?? null; },
        get timeline() { return readers.bgm?.().timeline ?? null; },
        get state() { return readers.bgm?.() ?? null; },
        get sPlayer() { return runtime.resources?.audio.stream ?? null; },
        get sState() {
            const state = readers.streams?.();
            return state ? { ...state, tab: readTab?.() ?? "bgm" } : null;
        },
        get seState() { return readers.se?.() ?? null; },
        get imageState() { return readers.images?.() ?? null; },
        get stagePreviewState() { return readers["stage-previews"]?.() ?? null; },
        get movieState() { return readers.fmv?.() ?? null; },
        get modelState() { return readers.models?.() ?? null; },
        get reportState() { return readers.report?.() ?? null; },
    };
    Object.defineProperty(window, "__ae3", { configurable: true, value: surface });
    const register = <K extends AssetTab>(tab: K, read: NonNullable<DiagnosticReaders[K]>): (() => void) => {
        readers[tab] = read;
        return () => { if (readers[tab] === read) delete readers[tab]; };
    };
    return {
        register: {
            bgm: read => register("bgm", read),
            streams: read => register("streams", read),
            se: read => register("se", read),
            fmv: read => register("fmv", read),
            images: read => register("images", read),
            "stage-previews": read => register("stage-previews", read),
            models: read => register("models", read),
            report: read => register("report", read),
        },
        registerTab(read) {
            readTab = read;
            return () => { if (readTab === read) readTab = null; };
        },
        dispose() {
            if (window.__ae3 === surface) Reflect.deleteProperty(window, "__ae3");
            readTab = null;
            for (const tab of ASSET_TABS) delete readers[tab.id];
        },
    };
}
