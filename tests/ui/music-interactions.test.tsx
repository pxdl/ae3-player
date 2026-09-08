import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { AudioSession, AudioSessionSnapshot } from "../../src/core/audio/audio-session.ts";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import { createSnapshotStore } from "../../src/shared/lib/snapshot-store.ts";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";
import { MusicLibrary } from "../../src/features/music/MusicLibrary.tsx";
import { MusicProvider } from "../../src/features/music/MusicProvider.tsx";

const initialAudioState: AudioSessionSnapshot = {
    mode: null,
    loading: false,
    playing: false,
    finished: false,
    error: null,
};

function songs() {
    return [
        { name: "s_01", mid: "s_01.mid", hd: "s_01.hd", bd: "s_01.bd", songvol: 44, volumeScale: 44 / 127 },
        { name: "s_02", mid: "s_02.mid", hd: "s_02.hd", bd: "s_02.bd", songvol: 50, volumeScale: 50 / 127 },
        { name: "s_03", mid: "s_03.mid", hd: "s_03.hd", bd: "s_03.bd", songvol: 60, volumeScale: 60 / 127 },
    ];
}

function fixture(read: (name: string) => Promise<Uint8Array | null>) {
    const state = createSnapshotStore(initialAudioState);
    const audio = {
        state,
        player: null,
        playIntent: 0,
        loadSong: vi.fn(() => Promise.resolve({ ppqn: 480, events: new Uint32Array(), warning: "" })),
        subscribeEvents: vi.fn(() => () => {}),
        subscribeSnapshots: vi.fn(() => () => {}),
        play: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn(),
        set: vi.fn(),
    } as unknown as AudioSession;
    const session = {
        songs: songs(),
        serial: "SCUS-TEST",
        volumeId: "TEST",
        cached: true,
        persistenceWarning: null,
        read,
        songAssets: vi.fn(async () => ({ hd: new Uint8Array([1]), bd: new Uint8Array([2]), mid: new Uint8Array([3]), irx: null, libsd: null })),
    } as unknown as DiscSession;
    let current = true;
    const lifetime: ResourceLifetime = {
        isCurrent: () => current,
        register: () => () => {},
    };
    return {
        audio,
        session,
        lifetime,
        invalidate: () => { current = false; },
    };
}

afterEach(() => {
    vi.restoreAllMocks();
});

test("BGM row arrows clamp selection and keep it distinct from loaded playback", async () => {
    const source = fixture(async () => null);
    const user = userEvent.setup();
    render(
        <MusicProvider session={source.session} audio={source.audio} active lifetime={source.lifetime}>
            <MusicLibrary />
        </MusicProvider>,
    );
    const rows = screen.getAllByRole("button");
    expect(rows[0]).toHaveAttribute("aria-current", "true");
    await user.click(rows[0]);
    await Promise.resolve();
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(screen.getAllByRole("button")[2]).toHaveAttribute("aria-current", "true");
    expect(screen.getAllByRole("button")[0]).toHaveAccessibleName(/Playing/);
});

test("duration discovery ignores a delivery after the disc lifetime is invalidated", async () => {
    const pending = Promise.withResolvers<Uint8Array | null>();
    const source = fixture(async () => pending.promise);
    render(
        <MusicProvider session={source.session} audio={source.audio} active lifetime={source.lifetime}>
            <MusicLibrary />
        </MusicProvider>,
    );
    source.invalidate();
    pending.resolve(new Uint8Array([
        0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0,
        0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0, 0xff, 0x2f,
    ]));
    await Promise.resolve();
    expect(screen.getAllByText("—")).toHaveLength(3);
});
