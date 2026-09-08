import { technicalReason } from "../../shared/lib/errors.ts";
import { createSnapshotStore } from "../../shared/lib/snapshot-store.ts";
import type { ReadableStore } from "../../shared/lib/snapshot-store.ts";
import {
    WorkletPlayer,
    type EngineConfig,
    type LoadResult,
    type SeAssets,
    type Snapshot,
    type SongAssets,
} from "./player.ts";
import { StreamPlayer } from "./streams.ts";

export type AudioMode = "bgm" | "se";

export interface AudioSessionSnapshot {
    readonly mode: AudioMode | null;
    readonly loading: boolean;
    readonly playing: boolean;
    readonly finished: boolean;
    readonly error: string | null;
}

type SnapshotListener = (snapshot: Snapshot) => void;
type EventListener = () => void;

interface LoadOperation {
    readonly id: number;
    readonly mode: AudioMode;
    readonly generation: number;
    player: Promise<WorkletPlayer> | null;
}

const INITIAL_STATE: AudioSessionSnapshot = {
    mode: null,
    loading: false,
    playing: false,
    finished: false,
    error: null,
};

function supersededError(): Error {
    if (typeof DOMException === "function")
        return new DOMException("audio operation superseded", "AbortError");
    const error = new Error("audio operation superseded");
    error.name = "AbortError";
    return error;
}

/**
 * Owns the one synth and the separate fixed-PCM stream context for a disc.
 *
 * This class deliberately has no startup work: WorkletPlayer.create() and
 * StreamPlayer.unlock() are called by gesture-owned commands. Worklet
 * snapshots stay outside the small state store and are fanned out directly to
 * the subscribers for the mode that owns the loaded synth program.
 */
export class AudioSession {
    private readonly pauseOtherMediaCallback: () => void;
    private readonly stateStore = createSnapshotStore<AudioSessionSnapshot>(
        INITIAL_STATE,
    );
    private readonly snapshotListeners: Record<
        AudioMode,
        Set<SnapshotListener>
    > = {
        bgm: new Set<SnapshotListener>(),
        se: new Set<SnapshotListener>(),
    };
    private readonly eventListeners: Record<AudioMode, Set<EventListener>> = {
        bgm: new Set<EventListener>(),
        se: new Set<EventListener>(),
    };

    readonly state: ReadableStore<AudioSessionSnapshot> = this.stateStore;
    readonly stream = new StreamPlayer();

    private currentPlayer: WorkletPlayer | null = null;
    private playerReady: Promise<WorkletPlayer> | null = null;
    private creation: Promise<WorkletPlayer> | null = null;
    private creationContext: AudioContext | null = null;
    private loadedMode: AudioMode | null = null;
    private generation_ = 0;
    private playIntent_ = 0;
    private loadId = 0;
    private loadOperation: LoadOperation | null = null;
    private disposal: Promise<void> | null = null;
    private readonly closingContexts = new WeakMap<AudioContext, Promise<void>>();

    constructor(pauseOtherMedia: () => void) {
        this.pauseOtherMediaCallback = pauseOtherMedia;
    }

    get player(): WorkletPlayer | null {
        return this.currentPlayer;
    }

    get generation(): number {
        return this.generation_;
    }

    /** An async activation may play only if no later pause/medium took ownership. */
    get playIntent(): number {
        return this.playIntent_;
    }

    isCurrent(generation: number): boolean {
        return generation === this.generation_;
    }

    /**
     * Ensure the synth exists. The call to WorkletPlayer.create() is kept
     * before the first await in every caller (and create itself resumes the
     * context before its first await), preserving browser gesture ownership.
     */
    ensurePlayer(): Promise<WorkletPlayer> {
        if (this.playerReady) return this.playerReady;
        if (this.currentPlayer) return Promise.resolve(this.currentPlayer);

        const generation = this.generation_;
        let observedContext: AudioContext | null = null;
        const observeContext = (context: AudioContext): void => {
            observedContext = context;
            if (this.isCurrent(generation)) {
                this.creationContext = context;
            } else {
                void this.closeContext(context).catch(cause => console.error("superseded audio context close failed", cause));
            }
        };
        let creating: Promise<WorkletPlayer>;
        try {
            creating = WorkletPlayer.create(observeContext);
        } catch (cause) {
            if (this.creationContext === observedContext) {
                const context = this.creationContext;
                this.creationContext = null;
                if (context) void this.closeContext(context).catch(error => console.error("failed setup context close failed", error));
            }
            this.publishSetupError(cause, generation);
            return Promise.reject(cause);
        }
        this.creation = creating;

        let ready: Promise<WorkletPlayer>;
        ready = creating.then((next) => {
            if (this.creationContext === observedContext)
                this.creationContext = null;
            if (!this.isCurrent(generation) || this.creation !== creating) {
                this.clearPlayerCallbacks(next);
                void this.closeContext(next.ctx).catch(cause => console.error("superseded audio context close failed", cause));
                throw supersededError();
            }
            this.creation = null;
            this.currentPlayer = next;
            this.bindPlayer(next, generation);
            return next;
        }).catch((cause) => {
            if (this.creationContext === observedContext)
                this.creationContext = null;
            if (this.creation === creating) this.creation = null;
            if (this.playerReady === ready) this.playerReady = null;
            this.publishSetupError(cause, generation);
            throw cause;
        });
        this.playerReady = ready;
        /* A caller may intentionally ignore a gesture command's rejection;
         * still observe it here so an eventual create failure is not an
         * unhandled rejection while preserving the returned promise. */
        void ready.catch(() => { /* observed by the command owner as needed */ });
        return ready;
    }

    loadSong(
        readAssets: () => Promise<SongAssets>,
        config: EngineConfig,
    ): Promise<LoadResult> {
        const operation = this.beginLoad("bgm");
        if (!operation)
            return Promise.reject(new Error("audio load already in progress"));
        return this.runLoad(operation, async (player) => {
            const assets = await readAssets();
            this.assertCurrent(operation);
            this.loadedMode = null;
            return player.load(assets, config);
        });
    }

    loadEffect(
        readAssets: () => Promise<SeAssets>,
        bank: number,
        request: number,
        config: EngineConfig,
    ): Promise<LoadResult> {
        const operation = this.beginLoad("se");
        if (!operation)
            return Promise.reject(new Error("audio load already in progress"));
        return this.runLoad(operation, async (player) => {
            const assets = await readAssets();
            this.assertCurrent(operation);
            this.loadedMode = null;
            return player.loadSe(assets, bank, request, config);
        });
    }

    play(mode: AudioMode, intent?: number): void {
        if (intent !== undefined && intent !== this.playIntent_) return;
        const player = this.currentPlayer;
        if (!player || this.loadedMode !== mode || this.loadOperation) return;
        this.playIntent_++;
        this.pauseOtherMediaCallback();
        this.stream.pause();
        try {
            player.play();
        } catch (cause) {
            this.publishError(mode, cause);
            return;
        }
        this.publishState({
            mode,
            playing: true,
            finished: false,
            error: null,
        }, mode, true);
    }

    pause(): void {
        this.playIntent_++;
        this.pauseSynth();
    }

    pauseAll(): void {
        this.playIntent_++;
        this.pauseOtherMediaCallback();
        this.pauseSynth();
        this.stream.pause();
    }

    seek(samples: number): void {
        const player = this.currentPlayer;
        const mode = this.loadedMode;
        if (!player || !mode || this.loadOperation) return;
        try {
            player.seek(samples);
        } catch (cause) {
            this.publishError(mode, cause);
            return;
        }
        this.publishState({ finished: false }, mode, true);
    }

    set(key: keyof EngineConfig, value: number | boolean): void {
        const player = this.currentPlayer;
        const mode = this.loadedMode;
        if (!player || !mode || this.loadOperation) return;
        try {
            player.set(key, value);
        } catch (cause) {
            this.publishError(mode, cause);
            return;
        }
        this.publishEvent(mode);
    }

    /** Unlock stream audio synchronously, then stop every other medium. */
    activateStream(): void {
        this.playIntent_++;
        try {
            this.stream.unlock();
        } finally {
            this.pauseOtherMediaCallback();
            this.pauseSynth();
            this.stream.pause();
        }
    }

    subscribeSnapshots(mode: AudioMode, listener: SnapshotListener): () => void {
        const listeners = this.snapshotListeners[mode];
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    }

    subscribeEvents(mode: AudioMode, listener: EventListener): () => void {
        const listeners = this.eventListeners[mode];
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    }

    /**
     * Invalidate synchronously and detach callbacks before awaiting context
     * closure. Pending synth creation is intentionally not awaited; its late
     * player is closed by the generation guard in ensurePlayer().
     */
    dispose(): Promise<void> {
        if (this.disposal && !this.currentPlayer && !this.creation)
            return this.disposal;

        this.generation_++;
        this.playIntent_++;
        const player = this.currentPlayer;
        const creation = this.creation;
        const creationContext = this.creationContext;
        this.currentPlayer = null;
        this.playerReady = null;
        this.creation = null;
        this.creationContext = null;
        this.loadedMode = null;
        this.loadOperation = null;
        this.publishState(INITIAL_STATE, null, false);

        if (creation) void creation.catch(() => {
            /* The generation-guarded ready chain owns its late result. */
        });

        const contexts = new Set<AudioContext>();
        if (player) {
            this.clearPlayerCallbacks(player);
            try {
                player.pause();
            } catch (cause) {
                console.error("audio player pause failed during dispose", cause);
            }
            contexts.add(player.ctx);
        }
        if (creationContext) contexts.add(creationContext);
        const pending = Promise.allSettled([
            ...[...contexts].map(context => this.closeContext(context)),
            this.stream.dispose(),
        ]).then(results => {
            const failures = results.filter(result => result.status === "rejected");
            if (failures.length) throw new AggregateError(
                failures.map(result => result.reason), "audio resource teardown failed",
            );
        });
        this.disposal = pending;
        const settled = (): void => {
            if (this.disposal === pending) this.disposal = null;
        };
        void pending.then(settled, settled);
        return pending;
    }

    private beginLoad(mode: AudioMode): LoadOperation | null {
        if (this.loadOperation) return null;
        this.playIntent_++;

        /* Reserve the slot before touching creation or source I/O. */
        const operation: LoadOperation = {
            id: ++this.loadId,
            mode,
            generation: this.generation_,
            player: null,
        };
        this.loadOperation = operation;
        this.pauseOtherMediaCallback();
        this.pauseSynth();
        this.stream.pause();
        this.publishState({
            mode,
            loading: true,
            playing: false,
            finished: false,
            error: null,
        }, mode, true);
        if (!this.isCurrentOperation(operation)) {
            operation.player = Promise.reject(supersededError());
            return operation;
        }
        try {
            /* This remains synchronous in the gesture call stack. */
            operation.player = this.ensurePlayer();
        } catch (cause) {
            operation.player = Promise.reject(cause);
        }
        return operation;
    }

    private async runLoad(
        operation: LoadOperation,
        load: (player: WorkletPlayer) => Promise<LoadResult>,
    ): Promise<LoadResult> {
        try {
            const playerPromise = operation.player;
            if (!playerPromise) throw new Error("audio player was not created");
            const player = await playerPromise;
            this.assertCurrent(operation);
            player.resume();
            const result = await load(player);
            this.assertCurrent(operation);
            player.snap = null;
            this.loadedMode = operation.mode;
            this.publishState({
                mode: operation.mode,
                loading: false,
                playing: false,
                finished: false,
                error: null,
            }, operation.mode, true);
            return result;
        } catch (cause) {
            if (this.isCurrentOperation(operation)) {
                this.publishState({
                    mode: this.loadedMode,
                    loading: false,
                    playing: false,
                    finished: false,
                    error: technicalReason(cause),
                }, operation.mode, true);
            }
            throw cause;
        } finally {
            if (this.loadOperation === operation) this.loadOperation = null;
        }
    }

    private assertCurrent(operation: LoadOperation): void {
        if (!this.isCurrentOperation(operation)) throw supersededError();
    }

    private isCurrentOperation(operation: LoadOperation): boolean {
        return this.isCurrent(operation.generation)
            && this.loadOperation === operation;
    }

    private bindPlayer(player: WorkletPlayer, generation: number): void {
        player.onended = () => {
            if (!this.isCurrent(generation) || this.currentPlayer !== player
                    || this.loadOperation) return;
            const mode = this.loadedMode;
            if (!mode) return;
            this.publishState({
                playing: false,
                finished: true,
                error: null,
            }, mode, true);
        };
        player.onerror = (message) => {
            if (!this.isCurrent(generation) || this.currentPlayer !== player)
                return;
            const mode = this.loadedMode ?? this.loadOperation?.mode ?? null;
            this.publishState({
                playing: false,
                finished: false,
                error: technicalReason(message),
            }, mode, !!mode);
        };
        player.onsnapshot = (snapshot) => {
            if (!this.isCurrent(generation) || this.currentPlayer !== player)
                return;
            const mode = this.loadedMode ?? this.loadOperation?.mode;
            if (mode) {
                for (const listener of this.snapshotListeners[mode])
                    listener(snapshot);
            }
            if (!mode || this.loadOperation) return;
            const state = this.stateStore.getSnapshot();
            const playing = snapshot.playing && !snapshot.done;
            if (snapshot.done) {
                if (!state.finished || state.playing)
                    this.publishState({
                        playing: false,
                        finished: true,
                        error: null,
                    }, mode, true);
            } else if (playing !== state.playing) {
                this.publishState({ playing }, mode, true);
            }
        };
    }

    private pauseSynth(): void {
        const player = this.currentPlayer;
        const mode = this.loadedMode;
        if (!player || !mode) return;
        try {
            player.pause();
        } catch (cause) {
            this.publishError(mode, cause);
            return;
        }
        this.publishState({ playing: false }, mode, true);
    }

    private publishSetupError(cause: unknown, generation: number): void {
        if (!this.isCurrent(generation) || this.loadOperation) return;
        this.publishState({
            loading: false,
            playing: false,
            finished: false,
            error: technicalReason(cause),
        }, null, false);
    }

    private publishError(mode: AudioMode, cause: unknown): void {
        this.publishState({
            playing: false,
            finished: false,
            error: technicalReason(cause),
        }, mode, true);
    }

    private publishState(
        patch: Partial<AudioSessionSnapshot> | AudioSessionSnapshot,
        eventMode: AudioMode | null,
        forceEvent: boolean,
    ): void {
        const previous = this.stateStore.getSnapshot();
        const next: AudioSessionSnapshot = {
            mode: patch.mode === undefined ? previous.mode : patch.mode,
            loading: patch.loading === undefined ? previous.loading : patch.loading,
            playing: patch.playing === undefined ? previous.playing : patch.playing,
            finished: patch.finished === undefined ? previous.finished : patch.finished,
            error: patch.error === undefined ? previous.error : patch.error,
        };
        const changed = next.mode !== previous.mode
            || next.loading !== previous.loading
            || next.playing !== previous.playing
            || next.finished !== previous.finished
            || next.error !== previous.error;
        if (changed) this.stateStore.publish(next);
        if (eventMode && (changed || forceEvent)) this.publishEvent(eventMode);
    }

    private publishEvent(mode: AudioMode): void {
        for (const listener of this.eventListeners[mode]) listener();
    }

    private clearPlayerCallbacks(player: WorkletPlayer): void {
        player.onsnapshot = null;
        player.onended = null;
        player.onerror = null;
    }

    private closeContext(ctx: AudioContext): Promise<void> {
        const closing = this.closingContexts.get(ctx);
        if (closing) return closing;
        if (ctx.state === "closed") return Promise.resolve();
        let pending: Promise<void>;
        try {
            pending = ctx.close();
        } catch (cause) {
            pending = Promise.reject(cause);
        }
        this.closingContexts.set(ctx, pending);
        return pending;
    }
}
