/* Main-thread controller for the AudioWorklet synth.
 *
 * Owns the AudioContext (48 kHz -- the core renders only on the SPU2 clock;
 * the browser resamples to the device), compiles ae3synth.wasm ONCE and posts
 * the Module into the worklet, then speaks the engine.mjs message protocol.
 *
 * The playhead the UI shows is aligned to what is HEARD: each snapshot is
 * stamped with the worklet's currentFrame, and heardPos() rebases it onto the
 * context clock minus output latency. */

import type { DisplayClock } from "./timeline.ts";

export const RATE = 48000;
export const VOICE_STATE_SIZE = 12;

export const VoiceField = {
    Flags: 0,
    Channel: 1,
    Key: 2,
    Envelope: 3,
    EnvelopePhase: 4,
    SeProgram: 5,
    SourceKind: 6,
    Waveform: 7,
    SourceSamples: 8,
    SourceLoopStart: 9,
    SourcePhaseQ12: 10,
    SourceLoops: 11,
} as const;

export const VoiceEnvelopePhase = {
    Attack: 0,
    Decay: 1,
    Sustain: 2,
    Release: 3,
    Off: 4,
} as const;

export const VoiceSourceKind = {
    None: 0,
    OneShot: 1,
    Looped: 2,
    Noise: 3,
} as const;

export interface SnapshotStats {   /* the display subset of ae3_stats */
    voices_started: number;
    peak_voices: number;
    notes_dropped: number;
    bus_peak: number;
    bus_clipped: number;
    wet_peak: number;
    wet_clipped: number;
    loops_taken: number;
}

export interface Snapshot {
    pos: number;               /* absolute samples rendered */
    ctxFrame: number;          /* worklet currentFrame at snapshot */
    clock: DisplayClock;
    voices: Float64Array;      /* VoiceField layout x 48 */
    voiceStride: number;       /* must equal VOICE_STATE_SIZE */
    stats: SnapshotStats;
    wcols: Float32Array;       /* [lmin,lmax,rmin,rmax,clip] x n new columns */
    peakL: number;
    peakR: number;
    playing: boolean;
    seeking: boolean;
    done: boolean;
    cueSongvol: number;        /* live cue-layer songvol; -1 = layer off */
}

export interface SongAssets {
    hd: Uint8Array; bd: Uint8Array; mid: Uint8Array;
    irx: Uint8Array | null; libsd: Uint8Array | null;
}

export interface SeAssets {
    hd: Uint8Array; bd: Uint8Array;
    irx: Uint8Array | null; libsd: Uint8Array | null;
}

export interface EngineConfig {
    songvol: number; revDepth: number;
    exact: boolean; gaussian: boolean; loop: number;
    /* M8 cue layer: while cueOn it owns songvol at cueScale (the authored
     * volume_scale float); the ducks are the game's cutscene/phone 0.7x fades */
    cueOn: boolean; cueScale: number; duckDemo: boolean; duckPhone: boolean;
}

export interface LoadResult { ppqn: number; events: Uint32Array; warning: string; }

const base = import.meta.env.BASE_URL;

export class WorkletPlayer {
    readonly ctx: AudioContext;
    private readonly node: AudioWorkletNode;
    snap: Snapshot | null = null;
    onsnapshot: ((s: Snapshot) => void) | null = null;
    onended: (() => void) | null = null;
    onerror: ((msg: string) => void) | null = null;
    private pendingLoad: { resolve: (r: LoadResult) => void;
                           reject: (e: Error) => void } | null = null;

    private constructor(ctx: AudioContext, node: AudioWorkletNode) {
        this.ctx = ctx;
        this.node = node;
        node.port.onmessage = (e) => { this.dispatch(e.data); };
        node.port.onmessageerror = () =>
            this.onerror?.("worklet message failed to deserialize");
        node.onprocessorerror = () =>
            this.onerror?.("audio worklet crashed (processorerror)");
    }

    /* NOTE: no handshake here. While the context is suspended (autoplay
     * policy) Chrome does not run the worklet at all -- port messages queue
     * and the processor replies only once rendering starts -- so awaiting a
     * 'ready' before the first user gesture deadlocks. Messages are ordered,
     * so init/load/play queue correctly; resume() must be called from a
     * gesture handler (see resume()). */
    /* Call synchronously from a user-gesture handler: Safari ties the
     * context's autoplay dispensation to the CREATING gesture -- a context
     * built at page-enter time can stay "interrupted" forever under stricter
     * Auto-Play policies, even when resume() comes from a later click. The
     * construction and first resume() below run before the first await, i.e.
     * still inside the caller's gesture. */
    static async create(
        observeContext?: (context: AudioContext) => void,
    ): Promise<WorkletPlayer> {
        const ctx = new AudioContext({ sampleRate: RATE });
        try {
            /* Let the owner capture the context before setup can suspend or
             * reject. This callback is synchronous and optional so existing
             * callers retain the original API. */
            observeContext?.(ctx);
            void ctx.resume();
            await ctx.audioWorklet.addModule(`${base}synth/worklet.mjs`);
            /* raw bytes, compiled inside the worklet: Chrome silently drops a
             * postMessage'd WebAssembly.Module bound for an AudioWorklet */
            const bytes = await (await fetch(`${base}synth/ae3synth.wasm`)).arrayBuffer();
            const node = new AudioWorkletNode(ctx, "ae3-player",
                { numberOfInputs: 0, outputChannelCount: [2] });
            node.connect(ctx.destination);
            const p = new WorkletPlayer(ctx, node);
            node.port.postMessage({ t: "init", module: bytes }, [bytes]);
            return p;
        } catch (cause) {
            if (ctx.state !== "closed") {
                try {
                    await ctx.close();
                } catch {
                    /* Preserve the setup error; the owner also observes it. */
                }
            }
            throw cause;
        }
    }

    /** Unlock audio. MUST be called synchronously from a user-gesture handler
     *  the first time -- a resume() issued outside one just stays pending. */
    resume(): void {
        if (this.ctx.state === "suspended") void this.ctx.resume();
    }

    private dispatch(m: any): void {
        switch (m.t) {
        case "ready":
            break;                      /* informational */
        case "loaded":
            this.pendingLoad?.resolve(
                { ppqn: m.ppqn, events: m.events, warning: m.warning });
            this.pendingLoad = null;
            break;
        case "snapshot":
            if (m.voiceStride !== VOICE_STATE_SIZE ||
                !(m.voices instanceof Float64Array) ||
                m.voices.length !== 48 * VOICE_STATE_SIZE) {
                this.onerror?.(
                    `worklet voice schema mismatch: expected stride ${VOICE_STATE_SIZE}, `
                    + `received ${String(m.voiceStride)}`);
                break;
            }
            this.snap = m as Snapshot;
            if (this.snap.done) this.snap.playing = false;
            this.onsnapshot?.(this.snap);
            break;
        case "ended":
            if (this.snap) this.snap.playing = false;
            this.onended?.();
            break;
        case "error":
            if (this.pendingLoad) {
                this.pendingLoad.reject(new Error(m.message));
                this.pendingLoad = null;
            } else {
                this.onerror?.(m.message);
            }
            break;
        }
    }

    /** Post one transferable synth load and resolve its worklet reply. */
    private loadMessage(message: Record<string, unknown>,
                        bufs: Array<Uint8Array | null>): Promise<LoadResult> {
        const { promise, resolve, reject } = Promise.withResolvers<LoadResult>();
        this.pendingLoad = { resolve, reject };
        this.node.port.postMessage(message,
            bufs.filter((b) => b !== null).map((b) => b!.buffer));
        return promise;
    }

    /** Load a song into the worklet synth (buffers are transferred). */
    load(assets: SongAssets, config: EngineConfig): Promise<LoadResult> {
        const bufs = [assets.hd, assets.bd, assets.mid,
                      assets.irx, assets.libsd];
        return this.loadMessage({
            t: "load", mode: "bgm", config,
            hd: assets.hd, bd: assets.bd, mid: assets.mid,
            irx: assets.irx, libsd: assets.libsd,
        }, bufs);
    }

    /** Load one embedded SE bank/request into the same shared synth path. */
    loadSe(assets: SeAssets, bank: number, request: number,
           config: EngineConfig): Promise<LoadResult> {
        const bufs = [assets.hd, assets.bd, assets.irx, assets.libsd];
        return this.loadMessage({
            t: "load", mode: "se", config, bank, request,
            hd: assets.hd, bd: assets.bd,
            irx: assets.irx, libsd: assets.libsd,
        }, bufs);
    }

    play(): void {
        this.resume();
        this.node.port.postMessage({ t: "play" });
        if (this.snap) this.snap.playing = true;   /* until the next snapshot */
        /* a context that is still not running 1 s after a gesture-driven play
         * means the browser vetoed audio (e.g. Safari's per-site Auto-Play
         * policy) -- silence with no message reads as a dead play button */
        setTimeout(() => {
            if (this.ctx.state !== "running")
                this.onerror?.(`audio is blocked by the browser (context `
                    + `"${this.ctx.state}") -- in Safari: Settings > Websites `
                    + `> Auto-Play > allow for this site, and unmute the tab`);
        }, 1000);
    }

    pause(): void {
        this.node.port.postMessage({ t: "pause" });
        if (this.snap) this.snap.playing = false;
    }

    seek(sample: number): void {
        this.node.port.postMessage({ t: "seek", sample });
    }

    set(key: keyof EngineConfig, value: number | boolean): void {
        this.node.port.postMessage({ t: "set", key, value });
    }

    /** Latency-compensated absolute sample position -- what the speaker is
     *  playing NOW. While paused or seeking the raw position is truthful. */
    heardPos(): number {
        const s = this.snap;
        if (!s) return 0;
        if (!s.playing || s.seeking) return s.pos;
        const lat = this.ctx.outputLatency || this.ctx.baseLatency || 0;
        const speakerFrame = (this.ctx.currentTime - lat) * RATE;
        const p = s.pos - s.ctxFrame + speakerFrame;
        return Math.min(Math.max(p, 0), s.pos);
    }
}
