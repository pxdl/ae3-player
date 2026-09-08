import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AudioSession } from "../../src/core/audio/audio-session.ts";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import type { StreamCatalog } from "../../src/core/audio/streams.ts";
import { StreamsLibrary } from "../../src/features/streams/StreamsLibrary.tsx";
import { StreamsProvider } from "../../src/features/streams/StreamsProvider.tsx";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";

function streamCatalog(): StreamCatalog {
    return {
        v: 3,
        sourceKey: "ui-stream-disc",
        entries: [
            {
                name: "disc-a/sound/stream/common/foo.x",
                channels: 2,
                rate: 48000,
                sectors: 4,
                length: 4,
            },
            {
                name: "disc-b/sound/stream/common/foo.x",
                channels: 2,
                rate: 48000,
                sectors: 5,
                length: 5,
            },
        ],
    };
}

function createSession(catalog: StreamCatalog): DiscSession {
    const streams = {
        cached: vi.fn(async () => catalog),
        hasIso: vi.fn(() => true),
        persistenceWarning: null,
        read: vi.fn(async () => null),
        attachIso: vi.fn(async () => {}),
        extract: vi.fn(async () => catalog),
    };
    return { streams } as unknown as DiscSession;
}

function createAudio(): AudioSession {
    const stream = {
        onended: null,
        onerror: null,
        dur: () => 0,
        pos: () => 0,
        playing: () => false,
        decoded: () => null,
        unlock: vi.fn(),
        load: vi.fn(),
        play: vi.fn(),
        pause: vi.fn(),
        setTrim: vi.fn(),
        seek: vi.fn(),
    };
    return {
        stream,
        activateStream: vi.fn(),
        playIntent: 0,
    } as unknown as AudioSession;
}

function createLifetime(): ResourceLifetime {
    return {
        isCurrent: () => true,
        register: () => () => {},
    };
}

function renderLibrary(): void {
    render(
        <StreamsProvider
            session={createSession(streamCatalog())}
            audio={createAudio()}
            active={true}
            lifetime={createLifetime()}
        >
            <StreamsLibrary />
        </StreamsProvider>,
    );
}

async function flushReact(): Promise<void> {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
}

describe("streams interactions", () => {
    it("keeps same-basename entries distinct when source filtering changes", async () => {
        const user = userEvent.setup();
        renderLibrary();
        await flushReact();
        const search = screen.getByLabelText("Search streams");
        await user.type(search, "foo.x");
        await flushReact();

        expect(screen.getByText("foo · disc-a/sound/stream/common")).toBeInTheDocument();
        expect(screen.getByText("foo · disc-b/sound/stream/common")).toBeInTheDocument();

        const source = screen.getByLabelText("Source");
        await user.selectOptions(source, "disc-b/sound/stream/common");
        await flushReact();

        expect(screen.queryByText("foo · disc-a/sound/stream/common")).not.toBeInTheDocument();
        expect(screen.getByText("foo · disc-b/sound/stream/common")).toBeInTheDocument();
    });
});
