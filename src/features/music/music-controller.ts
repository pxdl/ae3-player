import { Exporter, download, type ExportOpts } from "../../core/export/export.ts";
import { storeZip } from "../../core/export/zip.ts";
import { friendlyError, type DiscSession } from "../../core/disc/disc.ts";
import type { AudioSession } from "../../core/audio/audio-session.ts";
import type { LoadResult, Snapshot } from "../../core/audio/player.ts";
import type { Viz } from "../../core/audio/viz.ts";
import { RATE, bpmOf, buildTimeline, displayPos, midiDurationSamples, type Timeline } from "../../core/audio/timeline.ts";
import { createSnapshotStore } from "../../shared/lib/snapshot-store.ts";
import type { ReadableStore, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { BgmSong } from "../../vendor/extract/exdb.ts";
import { engineConfig, type MusicConfig, type MusicDiagnostics } from "./music-diagnostics.ts";
import type {
    MusicReadoutSnapshot,
    MusicStructuralSnapshot,
    MusicWavMode,
} from "./music-types.ts";

const INITIAL_CONFIG: MusicConfig = {
    songvol: 44,
    revDepth: 30,
    exact: true,
    gaussian: true,
    loop: true,
    cueOn: false,
    cueScale: 44.5 / 127,
    duckDemo: false,
    duckPhone: false,
};

const INITIAL_READOUT: MusicReadoutSnapshot = {
    currentSample: 0,
    durationSamples: 0,
    bpm: 0,
    loops: 0,
    playing: false,
    finished: false,
    loading: false,
    stats: null,
    canSeek: false,
    cueSongvol: null,
};

function message(kind: StatusMessage["kind"], text: string): StatusMessage {
    return { kind, text };
}

function clampIndex(index: number, length: number): number {
    if (length <= 0) return 0;
    return Math.min(Math.max(Math.trunc(index), 0), length - 1);
}

function clampVolume(value: number): number {
    return Math.min(127, Math.max(1, Math.trunc(value)));
}

function clampReverb(value: number): number {
    return Math.min(127, Math.max(0, Math.trunc(value)));
}

export class MusicController {
    readonly structural: ReadableStore<MusicStructuralSnapshot>;
    readonly readout: ReadableStore<MusicReadoutSnapshot>;

    private readonly structuralStore = createSnapshotStore<MusicStructuralSnapshot>({
        songs: [],
        durations: new Float64Array(),
        selectedIndex: 0,
        playingIndex: -1,
        loadingIndex: -1,
        timeline: null,
        synthLoading: false,
        authored: true,
        config: INITIAL_CONFIG,
        status: null,
        durationWarning: null,
        progress: null,
        exportBusy: false,
    });
    private readonly readoutStore = createSnapshotStore<MusicReadoutSnapshot>(INITIAL_READOUT);
    private readonly session: DiscSession;
    private readonly audio: AudioSession;
    private readonly lifetime: ResourceLifetime;
    private selectedIndex = 0;
    private playingIndex = -1;
    private loadingIndex = -1;
    private authored = true;
    private config: MusicConfig = INITIAL_CONFIG;
    private timeline: Timeline | null = null;
    private durations: Float64Array;
    private lastBgmSample = 0;
    private latestSnapshot: Snapshot | null = null;
    private statusMessage: StatusMessage | null = null;
    private durationWarning: string | null = null;
    private durationStarted = false;
    private durationFailures = 0;
    private firstDurationFailure: unknown = null;
    private active = false;
    private readoutTimer: ReturnType<typeof setInterval> | null = null;
    private loadToken = 0;
    private exportToken = 0;
    private attached = false;
    private unsubscribeState: (() => void) | null = null;
    private unsubscribeEvents: (() => void) | null = null;
    private unsubscribeSnapshots: (() => void) | null = null;
    private exporter: Exporter | null = null;
    private visualizer: Viz | null = null;

    constructor(session: DiscSession, audio: AudioSession, lifetime: ResourceLifetime) {
        this.session = session;
        this.audio = audio;
        this.lifetime = lifetime;
        this.durations = new Float64Array(session.songs.length);
        this.durations.fill(Number.NaN);
        this.statusMessage = message("info", `${session.songs.length} songs ready`);
        this.structural = this.structuralStore;
        this.readout = this.readoutStore;
        this.structuralStore.publish({
            ...this.structuralStore.getSnapshot(),
            songs: session.songs,
            durations: this.durations,
            status: this.statusMessage,
        });
    }

    attach(): void {
        if (this.attached) return;
        this.attached = true;
        const exporter = new Exporter();
        this.exporter = exporter;
        exporter.onstatus = (text, isError) => {
            if (!this.lifetime.isCurrent() || this.exporter !== exporter) return;
            this.statusMessage = message(isError ? "error" : "info", text);
            this.publishStructural({ status: this.statusMessage, exportBusy: exporter.busy });
        };
        this.unsubscribeState = this.audio.state.subscribe(() => this.handleAudioState());
        this.unsubscribeEvents = this.audio.subscribeEvents("bgm", () => this.handleAudioState());
        this.unsubscribeSnapshots = this.audio.subscribeSnapshots("bgm", snapshot => {
            if (this.lifetime.isCurrent()) this.latestSnapshot = snapshot;
        });
        this.handleAudioState();
        if (this.active) this.startDurationDiscovery();
    }

    /** Detach feature-owned listeners and workers without touching shared audio. */
    detach(): void {
        if (!this.attached) return;
        this.attached = false;
        this.unsubscribeState?.();
        this.unsubscribeEvents?.();
        this.unsubscribeSnapshots?.();
        this.unsubscribeState = null;
        this.unsubscribeEvents = null;
        this.unsubscribeSnapshots = null;
        this.stopReadoutTimer();
        this.exportToken++;
        this.exporter?.dispose();
        this.exporter = null;
        this.publishStructural({ exportBusy: false });
    }

    setActive(active: boolean): void {
        if (this.active === active) {
            if (active) {
                this.startDurationDiscovery();
                this.startReadoutTimer();
                this.publishReadout();
            }
            return;
        }
        this.active = active;
        if (active) {
            this.startDurationDiscovery();
            this.startReadoutTimer();
            this.publishReadout();
        } else {
            this.stopReadoutTimer();
        }
    }

    disposeOwned(): void {
        this.detach();
    }

    get selected(): number {
        return this.selectedIndex;
    }

    get playing(): number {
        return this.playingIndex;
    }

    get songs(): readonly BgmSong[] {
        return this.session.songs;
    }

    get latest(): Snapshot | null {
        return this.latestSnapshot;
    }

    get currentTimeline(): Timeline | null {
        return this.timeline;
    }

    get currentConfig(): MusicConfig {
        return this.config;
    }

    get sessionWarning(): string | null {
        return this.session.persistenceWarning;
    }

    get isExportBusy(): boolean {
        return this.structuralStore.getSnapshot().exportBusy;
    }
    select(index: number): void {
        if (!this.lifetime.isCurrent()) return;
        const next = clampIndex(index, this.session.songs.length);
        if (next === this.selectedIndex) return;
        this.selectedIndex = next;
        this.publishStructural({ selectedIndex: next });
    }

    selectAndPlay(index: number): void {
        const next = clampIndex(index, this.session.songs.length);
        this.select(next);
        if (this.audio.state.getSnapshot().loading || this.loadingIndex >= 0) return;
        void this.loadSong(next, true);
    }

    async loadSong(index: number, autoplay: boolean): Promise<void> {
        const song = this.session.songs[clampIndex(index, this.session.songs.length)];
        if (!song || !this.lifetime.isCurrent()) return;
        if (this.audio.state.getSnapshot().loading || this.loadingIndex >= 0) return;
        const token = ++this.loadToken;
        const targetIndex = clampIndex(index, this.session.songs.length);
        this.select(targetIndex);
        if (this.authored) {
            this.config = {
                ...this.config,
                songvol: song.songvol,
                cueScale: song.volumeScale > 0 ? song.volumeScale : 44.5 / 127,
            };
        } else {
            this.config = {
                ...this.config,
                cueScale: song.volumeScale > 0 ? song.volumeScale : 44.5 / 127,
            };
        }
        this.loadingIndex = targetIndex;
        this.statusMessage = message("info", `Loading ${song.name}…`);
        this.publishStructural({
            loadingIndex: targetIndex,
            status: this.statusMessage,
            config: this.config,
        });
        let pending: Promise<LoadResult>;
        let autoplayIntent: number | null = null;
        try {
            /* AudioSession reserves its load slot and calls WorkletPlayer.create
             * synchronously before this first await, preserving gesture startup. */
            pending = this.audio.loadSong(() => this.session.songAssets(song), engineConfig(this.config));
            autoplayIntent = autoplay ? this.audio.playIntent : null;
        } catch (cause) {
            this.finishLoadError(token, cause);
            return;
        }
        try {
            const result = await pending;
            if (!this.isLoadCurrent(token)) return;
            this.timeline = buildTimeline(result.events, result.ppqn);
            this.durations[targetIndex] = this.timeline.lenSamp;
            this.lastBgmSample = 0;
            this.latestSnapshot = this.audio.player?.snap ?? null;
            this.visualizer?.clearWave();
            this.statusMessage = result.warning
                ? message("warning", `${song.name}: ${result.warning}`)
                : message("info", `Loaded ${song.name}`);
            this.playingIndex = targetIndex;
            this.publishStructural({
                playingIndex: targetIndex,
                loadingIndex: -1,
                timeline: this.timeline,
                status: this.statusMessage,
                config: this.config,
                durations: this.durations,
            });
            if (autoplay && autoplayIntent !== null && this.audio.playIntent === autoplayIntent) {
                this.audio.play("bgm", autoplayIntent);
            }
        } catch (cause) {
            if (this.isLoadCurrent(token)) this.finishLoadError(token, cause);
        } finally {
            if (this.isLoadCurrent(token)) {
                this.loadingIndex = -1;
                this.publishStructural({ loadingIndex: -1 });
            }
        }
    }

    togglePlay(): void {
        if (!this.lifetime.isCurrent() || this.session.songs.length === 0) return;
        const state = this.audio.state.getSnapshot();
        if (state.loading) return;
        if (!this.audio.player || this.playingIndex < 0 || state.mode !== "bgm") {
            void this.loadSong(this.selectedIndex, true);
            return;
        }
        if (state.finished) {
            this.audio.seek(0);
            this.audio.play("bgm");
        } else if (state.playing) {
            this.audio.pause();
        } else {
            this.audio.play("bgm");
        }
        this.publishReadout();
    }

    seekSamples(sample: number): void {
        if (!this.lifetime.isCurrent() || !this.timeline || this.loadingIndex >= 0) return;
        if (this.audio.state.getSnapshot().mode !== "bgm") return;
        const max = Math.max(0, this.timeline.lenSamp - 1);
        const nextSample = Math.min(Math.max(sample, 0), max);
        this.lastBgmSample = nextSample;
        this.audio.seek(nextSample);
        this.publishReadout();
    }

    setVolume(value: number, authored: boolean): void {
        if (!this.lifetime.isCurrent() || this.audio.state.getSnapshot().loading) return;
        if (this.config.cueOn) {
            this.config = { ...this.config, cueOn: false, duckDemo: false, duckPhone: false };
            this.audio.set("cueOn", false);
        }
        this.config = { ...this.config, songvol: clampVolume(value) };
        this.authored = authored;
        this.audio.set("songvol", this.config.songvol);
        this.publishStructural({ authored, config: this.config });
    }

    restoreAuthored(): void {
        const song = this.session.songs[this.playingIndex];
        if (song) this.setVolume(song.songvol, true);
    }

    toggleDuck(): void {
        if (!this.lifetime.isCurrent() || this.audio.state.getSnapshot().loading || this.playingIndex < 0) return;
        let next = { ...this.config, duckDemo: !this.config.duckDemo };
        if (next.duckDemo && !next.cueOn) {
            const song = this.session.songs[this.playingIndex];
            if (song) next = { ...next, cueOn: true, songvol: song.songvol };
            this.authored = true;
            this.audio.set("cueOn", true);
        }
        this.config = next;
        this.audio.set("duckDemo", next.duckDemo);
        this.publishStructural({ authored: this.authored, config: this.config });
    }

    toggleLoop(): void {
        if (!this.lifetime.isCurrent() || this.audio.state.getSnapshot().loading) return;
        this.config = { ...this.config, loop: !this.config.loop };
        this.audio.set("loop", this.config.loop ? 0x7f : 0);
        this.publishStructural({ config: this.config });
    }
    toggleTiming(): void {
        if (!this.lifetime.isCurrent() || this.audio.state.getSnapshot().loading) return;
        this.config = { ...this.config, exact: !this.config.exact };
        this.audio.set("exact", this.config.exact);
        if (this.timeline) this.seekSamples(this.currentSample());
        this.publishStructural({ config: this.config });
    }
    toggleKernel(): void {
        if (!this.lifetime.isCurrent() || this.audio.state.getSnapshot().loading) return;
        this.config = { ...this.config, gaussian: !this.config.gaussian };
        this.audio.set("gaussian", this.config.gaussian);
        this.publishStructural({ config: this.config });
    }

    setReverb(depth: number): void {
        if (!this.lifetime.isCurrent() || this.audio.state.getSnapshot().loading) return;
        this.config = { ...this.config, revDepth: clampReverb(depth) };
        this.audio.set("revDepth", this.config.revDepth);
        this.publishStructural({ config: this.config });
    }

    zoomIn(): void {
        if (!this.lifetime.isCurrent()) return;
        this.visualizer?.zoomIn();
    }

    zoomOut(): void {
        if (!this.lifetime.isCurrent()) return;
        this.visualizer?.zoomOut();
    }

    setVisualizer(visualizer: Viz | null): void {
        this.visualizer = visualizer;
    }

    currentSample(): number {
        const snapshot = this.latestSnapshot;
        if (!this.timeline || !snapshot || !this.audio.player) return 0;
        return displayPos(this.timeline, this.audio.player.heardPos(), snapshot.clock);
    }

    readDiagnostics(): MusicDiagnostics {
        const state = this.audio.state.getSnapshot();
        return {
            timeline: this.timeline,
            sel: this.selectedIndex,
            playingIdx: this.playingIndex,
            loading: state.loading,
            finished: state.finished,
            authored: this.authored,
            cfg: this.config,
        };
    }

    exportWav(mode: MusicWavMode, loopCount: number): Promise<void> {
        const song = this.session.songs[this.playingIndex];
        const exporter = this.exporter;
        if (!song || !exporter || this.isExportBusy || !this.lifetime.isCurrent()) return Promise.resolve();
        const loop = Math.min(99, Math.max(2, Math.trunc(loopCount)));
        let suffix = "";
        let options: ExportOpts;
        if (mode === "authored") {
            suffix = "_authored";
            options = { songvol: song.songvol, revDepth: 30, exact: true, bright: false, loop: 0 };
        } else {
            options = {
                songvol: this.config.songvol,
                revDepth: this.config.revDepth,
                exact: this.config.exact,
                bright: !this.config.gaussian,
                loop: mode === "loop" ? loop : 0,
            };
            if (mode === "loop") suffix = `_loop${loop}`;
        }
        const exportId = ++this.exportToken;
        this.publishStructural({ exportBusy: true });
        return this.session.songAssets(song).then(assets => {
            if (this.exporter !== exporter || exportId !== this.exportToken || !this.lifetime.isCurrent()) return;
            this.statusMessage = message("info", `Exporting ${song.name}${suffix}.wav…`);
            this.publishStructural({ status: this.statusMessage });
            exporter.start(song.name, suffix, assets, options);
            this.publishStructural({ exportBusy: exporter.busy });
        }).catch(cause => {
            if (this.exporter === exporter && exportId === this.exportToken && this.lifetime.isCurrent())
                this.setExportError(cause);
        });
    }

    exportMidi(): Promise<void> {
        const song = this.session.songs[this.playingIndex];
        const exporter = this.exporter;
        if (!song || !exporter || !this.lifetime.isCurrent()) return Promise.resolve();
        return this.session.read(`bgm/${song.mid}`).then(mid => {
            if (this.exporter !== exporter || !this.lifetime.isCurrent()) return;
            if (!mid) throw new Error(`missing asset bgm/${song.mid} -- forget the disc and re-open the ISO`);
            download(mid, song.mid, "audio/midi");
            this.statusMessage = message("info", `Exported ${song.mid}`);
            this.publishStructural({ status: this.statusMessage });
        }).catch(cause => {
            if (this.exporter === exporter && this.lifetime.isCurrent()) this.setExportError(cause);
        });
    }

    exportBank(): Promise<void> {
        const song = this.session.songs[this.playingIndex];
        const exporter = this.exporter;
        if (!song || !exporter || !this.lifetime.isCurrent()) return Promise.resolve();
        return Promise.all([
            this.session.read(`bgm/${song.hd}`),
            this.session.read(`bgm/${song.bd}`),
        ]).then(([hd, bd]) => {
            if (this.exporter !== exporter || !this.lifetime.isCurrent()) return;
            if (!hd || !bd) throw new Error(`missing asset bgm/${!hd ? song.hd : song.bd} -- forget the disc and re-open the ISO`);
            const file = `${song.name}_bank.zip`;
            download(storeZip([[song.hd, hd], [song.bd, bd]]), file, "application/zip");
            this.statusMessage = message("info", `Exported ${file}`);
            this.publishStructural({ status: this.statusMessage });
        }).catch(cause => {
            if (this.exporter === exporter && this.lifetime.isCurrent()) this.setExportError(cause);
        });
    }

    exportKit(): Promise<void> {
        const song = this.session.songs[this.playingIndex];
        const exporter = this.exporter;
        if (!song || !exporter || this.isExportBusy || !this.lifetime.isCurrent()) return Promise.resolve();
        const exportId = ++this.exportToken;
        this.publishStructural({ exportBusy: true });
        return this.session.songAssets(song).then(assets => {
            if (this.exporter !== exporter || exportId !== this.exportToken || !this.lifetime.isCurrent()) return;
            this.statusMessage = message("info", `Exporting ${song.name}_samples.zip…`);
            this.publishStructural({ status: this.statusMessage });
            exporter.kit(song.name, assets);
            this.publishStructural({ exportBusy: exporter.busy });
        }).catch(cause => {
            if (this.exporter === exporter && exportId === this.exportToken && this.lifetime.isCurrent())
                this.setExportError(cause);
        });
    }

    private startDurationDiscovery(): void {
        if (this.durationStarted || !this.lifetime.isCurrent()) return;
        this.durationStarted = true;
        void this.discoverDurations();
    }

    private async discoverDurations(): Promise<void> {
        for (let index = 0; index < this.session.songs.length; index++) {
            if (!this.lifetime.isCurrent()) return;
            const song = this.session.songs[index]!;
            try {
                const midi = await this.session.read(`bgm/${song.mid}`);
                if (!midi) throw new Error(`missing bgm/${song.mid}`);
                if (!this.lifetime.isCurrent()) return;
                this.durations[index] = midiDurationSamples(midi);
                this.publishStructural({ durations: this.durations });
            } catch (cause) {
                if (!this.lifetime.isCurrent()) return;
                if (this.durationFailures === 0) this.firstDurationFailure = cause;
                this.durationFailures++;
            }
        }
        if (!this.lifetime.isCurrent()) return;
        this.durationWarning = this.durationFailures > 0
            ? `${this.durationFailures} song${this.durationFailures === 1 ? "" : "s"} duration${this.durationFailures === 1 ? "" : "s"} unavailable: ${friendlyError(this.firstDurationFailure)}`
            : null;
        this.publishStructural({ durationWarning: this.durationWarning });
    }

    private handleAudioState(): void {
        if (!this.lifetime.isCurrent()) return;
        const state = this.audio.state.getSnapshot();
        if (state.error && (state.mode === "bgm" || this.loadingIndex >= 0)) {
            this.statusMessage = message("error", state.error);
        } else if (state.loading && this.loadingIndex >= 0) {
            const song = this.session.songs[this.loadingIndex];
            this.statusMessage = message("info", `Loading ${song?.name ?? "song"}…`);
        }
        this.publishStructural({
            status: this.statusMessage,
            synthLoading: state.loading,
        });
        this.publishReadout();
    }

    private currentSampleFrom(snapshot: Snapshot | null): number {
        if (!this.timeline || !snapshot || !this.audio.player) return 0;
        return displayPos(this.timeline, this.audio.player.heardPos(), snapshot.clock);
    }

    private publishReadout(): void {
        const audioState = this.audio.state.getSnapshot();
        const snapshot = this.latestSnapshot;
        const activeBgm = audioState.mode === "bgm";
        let currentSample = this.lastBgmSample;
        if (activeBgm) {
            currentSample = this.currentSampleFrom(snapshot);
            this.lastBgmSample = currentSample;
        }
        const durationSamples = this.timeline?.lenSamp ?? 0;
        this.readoutStore.publish({
            currentSample,
            durationSamples,
            bpm: this.timeline && snapshot ? bpmOf(this.timeline, snapshot.clock) : 0,
            loops: snapshot?.stats.loops_taken ?? 0,
            playing: activeBgm && audioState.playing,
            finished: activeBgm && audioState.finished,
            loading: audioState.loading,
            canSeek: activeBgm && this.timeline !== null && !audioState.loading && this.loadingIndex < 0,
            cueSongvol: activeBgm && snapshot && snapshot.cueSongvol >= 0 ? snapshot.cueSongvol : null,
            stats: snapshot?.stats ?? null,
        });
    }

    private startReadoutTimer(): void {
        if (this.readoutTimer !== null) return;
        this.readoutTimer = setInterval(() => this.publishReadout(), 100);
    }

    private stopReadoutTimer(): void {
        if (this.readoutTimer === null) return;
        clearInterval(this.readoutTimer);
        this.readoutTimer = null;
    }

    private isLoadCurrent(token: number): boolean {
        return token === this.loadToken && this.lifetime.isCurrent();
    }

    private finishLoadError(token: number, cause: unknown): void {
        if (!this.isLoadCurrent(token)) return;
        this.loadingIndex = -1;
        this.statusMessage = message("error", friendlyError(cause));
        this.publishStructural({ loadingIndex: -1, status: this.statusMessage });
    }

    private setExportError(cause: unknown): void {
        this.statusMessage = message("error", `Export failed: ${friendlyError(cause)}`);
        this.publishStructural({ status: this.statusMessage, exportBusy: this.exporter?.busy ?? false });
    }

    private publishStructural(patch: Partial<MusicStructuralSnapshot>): void {
        const previous = this.structuralStore.getSnapshot();
        this.structuralStore.publish({ ...previous, ...patch });
    }
}

export function formatTime(samples: number): string {
    const seconds = Math.max(0, samples) / RATE;
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds - minutes * 60;
    return `${minutes}:${remainder < 10 ? "0" : ""}${remainder.toFixed(1)}`;
}
