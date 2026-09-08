import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { ReactElement } from "react";
import type { AudioSession, AudioSessionSnapshot } from "../../src/core/audio/audio-session.ts";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import { createSnapshotStore, type SnapshotStore } from "../../src/shared/lib/snapshot-store.ts";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";
import { EffectsProvider } from "../../src/features/effects/EffectsProvider.tsx";
import { EffectsContext, type EffectsContextValue } from "../../src/features/effects/effects-context.ts";
import { useEffects } from "../../src/features/effects/use-effects.ts";
import { EffectsLibrary } from "../../src/features/effects/EffectsLibrary.tsx";
import { buildEffectsRows, rowKey } from "../../src/features/effects/effects-domain.ts";
import type { SeBankEntry } from "../../src/core/audio/se.ts";

const audioState: AudioSessionSnapshot = {
    mode: null,
    loading: false,
    playing: false,
    finished: false,
    error: null,
};

function entry(name: string): SeBankEntry {
    return {
        name,
        hd: `${name}.hd`,
        bd: `${name}.bd`,
        bytes: 32,
        hdFingerprint: { bytes: 1, sha256: `${name}-hd` },
        bdFingerprint: { bytes: 1, sha256: `${name}-bd` },
    };
}

function contextValue(entries: readonly SeBankEntry[], rows: EffectsContextValue["rows"]): EffectsContextValue {
    const selectedRow = rows[0] ?? null;
    return {
        session: {} as DiscSession,
        audio: {
            state: createSnapshotStore(audioState),
        } as unknown as AudioSession,
        audioState,
        active: true,
        catalog: { v: 3, sourceKey: "fixture", entries },
        catalogPhase: "ready",
        catalogMessage: null,
        catalogProgress: null,
        needsSource: false,
        extracting: false,
        search: "",
        sourceFilter: "",
        sources: ["jp/effects", "us/effects"],
        setSearch: vi.fn(),
        setSourceFilter: vi.fn(),
        extract: vi.fn(),
        attachIso: vi.fn(),
        rows,
        selectedIndex: selectedRow ? 0 : -1,
        selectedRow,
        selectRow: vi.fn(),
        toggleBank: vi.fn(),
        openBank: null,
        shape: null,
        details: null,
        currentInfo: vi.fn(() => null),
        playingRow: null,
        playingInfo: null,
        loading: false,
        config: { volume: 64, exact: true, gaussian: true, revDepth: 30, loop: true },
        setVolume: vi.fn(),
        toggleLoop: vi.fn(),
        toggleExact: vi.fn(),
        toggleKernel: vi.fn(),
        toggleReverb: vi.fn(),
        togglePlay: vi.fn(),
        seekFrame: vi.fn(),
        measurement: {
            frames: null,
            estimated: false,
            sustained: false,
            measuring: false,
            error: null,
        },
        transport: { frame: 0, displayFrame: 0, duration: 1, playing: false, finished: false, pastEvents: false },
        lengthLabel: "—",
        eventLabel: "—",
        sourceLabel: "—",
        seekLimited: false,
        status: null,
        progress: null,
        exportBusy: false,
        exportCue: vi.fn(),
        exportBank: vi.fn(),
        getSnapshot: () => null,
        visualizerReset: 0,
        readDiagnostics: () => ({
            seSel: 0,
            seOpenBank: null,
            seLoading: false,
            seBusy: false,
            sePlaying: null,
            rows: rows.length,
            shape: null,
            catalogEntries: entries.length,
            sourceFilter: "",
            search: "",
            exact: true,
            gaussian: true,
            volume: 64,
            revDepth: 30,
            loop: true,
            measuredFrames: null,
            measuredEstimated: false,
            measuring: false,
            measurementError: null,
        }),
    };
}

function AudioStateProbe(): ReactElement {
    const effects = useEffects();
    return <output data-testid="effects-audio-state">{effects.audioState.playing ? "playing" : "paused"}</output>;
}

function providerFixture(): {
    readonly audio: AudioSession;
    readonly state: SnapshotStore<AudioSessionSnapshot>;
    readonly session: DiscSession;
    readonly lifetime: ResourceLifetime;
} {
    const state = createSnapshotStore(audioState);
    const audio = {
        state,
        subscribeSnapshots: vi.fn(() => () => {}),
    } as unknown as AudioSession;
    const session = {
        se: {
            hasIso: () => false,
        },
    } as unknown as DiscSession;
    const lifetime: ResourceLifetime = {
        isCurrent: () => true,
        register: () => () => {},
    };
    return { audio, state, session, lifetime };
}

test("Effects provider renders audio-state changes from the session store", () => {
    const fixture = providerFixture();
    render(
        <EffectsProvider session={fixture.session} audio={fixture.audio} active={false} lifetime={fixture.lifetime}>
            <AudioStateProbe />
        </EffectsProvider>,
    );
    expect(screen.getByTestId("effects-audio-state")).toHaveTextContent("paused");

    act(() => {
        fixture.state.publish({
            mode: "se",
            loading: false,
            playing: true,
            finished: false,
            error: null,
        });
    });
    expect(screen.getByTestId("effects-audio-state")).toHaveTextContent("playing");
});

test("Effects rows keep same-basename banks source-qualified and activate the clicked row", async () => {
    const entries = [entry("jp/effects/impact"), entry("us/effects/impact")];
    const rows = buildEffectsRows(entries, "", "", null, null);
    expect(rows).toHaveLength(2);
    expect(rowKey(rows[0]!)).not.toBe(rowKey(rows[1]!));

    const value = contextValue(entries, rows);
    const user = userEvent.setup();
    render(
        <EffectsContext.Provider value={value}>
            <EffectsLibrary />
        </EffectsContext.Provider>,
    );

    const bankRows = screen.getAllByRole("button", { name: /impact/ });
    expect(bankRows).toHaveLength(2);
    expect(bankRows[0]).toHaveTextContent("jp/effects");
    expect(bankRows[1]).toHaveTextContent("us/effects");

    await user.click(bankRows[1]!);
    expect(value.selectRow).toHaveBeenCalledWith(1, true);
});
