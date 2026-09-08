import { describe, expect, it, vi } from "vitest";
import { AudioSession } from "../../src/core/audio/audio-session.ts";
import {
    WorkletPlayer,
    type EngineConfig,
    type LoadResult,
    type SeAssets,
    type Snapshot,
    type SongAssets,
} from "../../src/core/audio/player.ts";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import { MusicController } from "../../src/features/music/music-controller.ts";
import * as exportFiles from "../../src/core/export/export.ts";

const config: EngineConfig = {
    songvol: 44,
    revDepth: 30,
    exact: true,
    gaussian: true,
    loop: 0x7f,
    cueOn: false,
    cueScale: 44.5 / 127,
    duckDemo: false,
    duckPhone: false,
};

const songAssets: SongAssets = {
    hd: new Uint8Array([1]),
    bd: new Uint8Array([2]),
    mid: new Uint8Array([3]),
    irx: null,
    libsd: null,
};

const seAssets: SeAssets = {
    hd: new Uint8Array([1]),
    bd: new Uint8Array([2]),
    irx: null,
    libsd: null,
};

const result: LoadResult = {
    ppqn: 480,
    events: new Uint32Array(),
    warning: "",
};

function fakePlayer(ctx: AudioContext): WorkletPlayer {
    return {
        ctx,
        snap: null,
        onsnapshot: null,
        onended: null,
        onerror: null,
        load: vi.fn(async () => result),
        loadSe: vi.fn(async () => result),
        resume: vi.fn(),
        play: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn(),
        set: vi.fn(),
        heardPos: vi.fn(() => 0),
    } as unknown as WorkletPlayer;
}

function context(close: () => Promise<void> = async () => {}): AudioContext {
    return {
        state: "running",
        close: vi.fn(close),
    } as unknown as AudioContext;
}

function musicDisc(read: (path: string) => Promise<Uint8Array | null> = async () => null): DiscSession {
    return {
        songs: ["first", "second"].map(name => ({
            name, mid: `${name}.mid`, hd: `${name}.hd`, bd: `${name}.bd`,
            songvol: 44, volumeScale: 44 / 127,
        })),
        read,
        songAssets: async () => songAssets,
        persistenceWarning: null,
    } as unknown as DiscSession;
}

describe("AudioSession lifecycle", () => {
    it("reserves one synchronous load slot before source reads", async () => {
        const player = fakePlayer(context());
        const create = vi.spyOn(WorkletPlayer, "create")
            .mockResolvedValue(player);
        let releaseAssets!: (assets: SongAssets) => void;
        const assets = new Promise<SongAssets>(resolve => {
            releaseAssets = resolve;
        });
        const session = new AudioSession(() => {});
        const first = session.loadSong(() => assets, config);

        expect(create).toHaveBeenCalledTimes(1);
        expect(session.state.getSnapshot()).toMatchObject({
            mode: "bgm",
            loading: true,
        });
        await expect(session.loadEffect(
            async () => seAssets, 2, 3, config,
        )).rejects.toThrow("audio load already in progress");

        releaseAssets(songAssets);
        await expect(first).resolves.toBe(result);
        expect(player.load).toHaveBeenCalledTimes(1);
        expect(session.state.getSnapshot()).toMatchObject({
            mode: "bgm",
            loading: false,
        });
    });

    it("closes a captured context while synth setup is still pending", async () => {
        let resolveCreate!: (player: WorkletPlayer) => void;
        const creating = new Promise<WorkletPlayer>(resolve => {
            resolveCreate = resolve;
        });
        let resolveClose!: () => void;
        const close = new Promise<void>(resolve => { resolveClose = resolve; });
        const pendingContext = context(() => close);
        const player = fakePlayer(pendingContext);
        const create = vi.spyOn(WorkletPlayer, "create")
            .mockImplementation((observeContext) => {
                observeContext?.(pendingContext);
                return creating;
            });
        const session = new AudioSession(() => {});
        const ready = session.ensurePlayer();
        const disposal = session.dispose();

        expect(create).toHaveBeenCalledTimes(1);
        expect(pendingContext.close).toHaveBeenCalledTimes(1);
        expect(session.player).toBeNull();

        resolveCreate(player);
        await expect(ready).rejects.toMatchObject({ name: "AbortError" });
        resolveClose();
        await disposal;
    });

    it("reports close failures only after every resource has finished teardown", async () => {
        const closing = Promise.withResolvers<void>();
        const stopping = Promise.withResolvers<void>();
        const player = fakePlayer(context(() => closing.promise));
        vi.spyOn(WorkletPlayer, "create").mockResolvedValue(player);
        const session = new AudioSession(() => {});
        await session.ensurePlayer();
        vi.spyOn(session.stream, "dispose").mockImplementation(() => stopping.promise);
        const disposal = session.dispose();
        let settled = false;
        void disposal.then(() => { settled = true; }, () => { settled = true; });
        closing.reject(new Error("context close denied"));
        await new Promise<void>(resolve => window.setTimeout(resolve, 0));
        expect(settled).toBe(false);
        stopping.resolve();
        await expect(disposal).rejects.toThrow("audio resource teardown failed");
        expect(session.player).toBeNull();
    });


    it("detaches old callbacks and keeps a replacement after async close", async () => {
        let resolveClose!: () => void;
        const close = new Promise<void>(resolve => { resolveClose = resolve; });
        const oldContext = context(() => close);
        const oldPlayer = fakePlayer(oldContext);
        const newPlayer = fakePlayer(context());
        const create = vi.spyOn(WorkletPlayer, "create")
            .mockResolvedValueOnce(oldPlayer)
            .mockResolvedValueOnce(newPlayer);
        const session = new AudioSession(() => {});
        const snapshots: Snapshot[] = [];
        session.subscribeSnapshots("bgm", snapshot => snapshots.push(snapshot));
        await session.loadSong(async () => songAssets, config);

        const snapshot = {} as Snapshot;
        oldPlayer.onsnapshot?.(snapshot);
        expect(snapshots).toEqual([snapshot]);
        const generation = session.generation;
        const disposal = session.dispose();

        expect(session.generation).toBe(generation + 1);
        expect(session.player).toBeNull();
        expect(oldPlayer.onsnapshot).toBeNull();
        oldPlayer.onsnapshot?.(snapshot);
        expect(snapshots).toEqual([snapshot]);

        const replacementGeneration = session.generation;
        await expect(session.ensurePlayer()).resolves.toBe(newPlayer);
        expect(session.generation).toBe(replacementGeneration);
        resolveClose();
        await disposal;
        expect(session.player).toBe(newPlayer);

        await session.loadSong(async () => songAssets, config);
        newPlayer.onsnapshot?.(snapshot);
        expect(snapshots).toEqual([snapshot, snapshot]);
        expect(create).toHaveBeenCalledTimes(2);
    });

    it("a pause during loading defeats old autoplay but permits a new play gesture", async () => {
        const player = fakePlayer(context());
        vi.spyOn(WorkletPlayer, "create").mockResolvedValue(player);
        const session = new AudioSession(() => {});
        const assets = Promise.withResolvers<SongAssets>();
        const loading = session.loadSong(() => assets.promise, config);
        const intent = session.playIntent;
        session.pauseAll();
        assets.resolve(songAssets);
        await loading;
        session.play("bgm", intent);
        expect(player.play).not.toHaveBeenCalled();
        expect(session.state.getSnapshot().playing).toBe(false);
        session.play("bgm");
        expect(session.state.getSnapshot().playing).toBe(true);
        await session.dispose();
    });
    it("preserves the old program after a read failure but invalidates a failed replacement", async () => {
        const player = fakePlayer(context());
        vi.spyOn(WorkletPlayer, "create").mockResolvedValue(player);
        const session = new AudioSession(() => {});
        await session.loadSong(async () => songAssets, config);
        await expect(session.loadEffect(async () => {
            throw new Error("source unavailable");
        }, 1, 0, config)).rejects.toThrow("source unavailable");
        session.play("bgm");
        expect(session.state.getSnapshot()).toMatchObject({ mode: "bgm", playing: true });

        vi.mocked(player.loadSe).mockRejectedValueOnce(new Error("invalid program"));
        await expect(session.loadEffect(async () => seAssets, 1, 0, config))
            .rejects.toThrow("invalid program");
        expect(session.state.getSnapshot()).toMatchObject({ mode: null, playing: false });
        session.play("bgm");
        expect(session.state.getSnapshot().playing).toBe(false);
        await session.loadSong(async () => songAssets, config);
        session.play("bgm");
        expect(session.state.getSnapshot().playing).toBe(true);
        await session.dispose();
    });

    it("pauses loaded music without reloading and never seeks a different synth program", async () => {
        const player = fakePlayer(context());
        vi.spyOn(WorkletPlayer, "create").mockResolvedValue(player);
        const session = new AudioSession(() => {});
        const music = new MusicController(musicDisc(), session, {
            isCurrent: () => true, register: () => () => {},
        });
        music.attach();
        await music.loadSong(0, true);
        expect(session.state.getSnapshot().playing).toBe(true);
        music.togglePlay();
        expect(session.state.getSnapshot()).toMatchObject({ playing: false, loading: false });

        await session.loadEffect(async () => seAssets, 1, 0, config);
        player.onended?.();
        expect(session.state.getSnapshot().finished).toBe(true);
        music.seekSamples(500);
        expect(session.state.getSnapshot().finished).toBe(true);
        expect(music.readout.getSnapshot().canSeek).toBe(false);
        music.disposeOwned();
        await session.dispose();
    });

    it("delivers a captured MIDI export after loading another song", async () => {
        const player = fakePlayer(context());
        vi.spyOn(WorkletPlayer, "create").mockResolvedValue(player);
        const session = new AudioSession(() => {});
        const bytes = Promise.withResolvers<Uint8Array | null>();
        const music = new MusicController(musicDisc(() => bytes.promise), session, {
            isCurrent: () => true, register: () => () => {},
        });
        const deliver = vi.spyOn(exportFiles, "download").mockImplementation(() => {});
        music.attach();
        await music.loadSong(0, false);
        const exporting = music.exportMidi();
        await music.loadSong(1, false);
        const midi = new Uint8Array([0x4d, 0x54, 0x68, 0x64]);
        bytes.resolve(midi);
        await exporting;
        expect(deliver).toHaveBeenCalledExactlyOnceWith(midi, "first.mid", "audio/midi");
        music.disposeOwned();
        await session.dispose();
    });
});
