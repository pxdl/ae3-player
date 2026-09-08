import { StrictMode, type ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import type {
    StagePreviewArchive,
    StagePreviewCatalog,
    StagePreviewStore,
} from "../../src/core/stage-previews/stage-previews.ts";
import { StagePreviewsPanel } from "../../src/features/stage-previews/StagePreviewsPanel.tsx";
import { StagePreviewsLibrary } from "../../src/features/stage-previews/StagePreviewsLibrary.tsx";
import { StagePreviewsProvider } from "../../src/features/stage-previews/StagePreviewsProvider.tsx";
import { useStagePreviews } from "../../src/features/stage-previews/use-stage-previews.ts";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";


const decoderHarness = vi.hoisted(() => ({
    instances: [] as Array<{
        pending: Array<{ resolve: (image: ImageData | PromiseLike<ImageData>) => void }>;
        disposed: boolean;
    }>,
}));
const downloadHarness = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("../../src/core/stage-previews/stage-preview-decoder.ts", () => {
    class DecodeCancelled extends Error {}
    class ControlledDecoder {
        readonly pending: Array<{ resolve: (image: ImageData | PromiseLike<ImageData>) => void }> = [];
        disposed = false;

        constructor() {
            decoderHarness.instances.push(this);
        }

        decode(_bytes: Uint8Array, _path: string): Promise<ImageData> {
            const pending = Promise.withResolvers<ImageData>();
            this.pending.push(pending);
            return pending.promise;
        }

        dispose(): void {
            this.disposed = true;
        }
    }
    return {
        StagePreviewDecoder: ControlledDecoder,
        StagePreviewDecodeCancelledError: DecodeCancelled,
    };
});

vi.mock("../../src/core/export/export.ts", () => ({
    download: (...args: unknown[]): void => {
        downloadHarness.calls.push(args);
    },
}));

vi.mock("../../src/core/disc/disc.ts", () => ({
    friendlyError: (cause: unknown): string => cause instanceof Error ? cause.message : String(cause),
}));

class TestImageData {
    readonly data: Uint8ClampedArray;
    readonly width: number;
    readonly height: number;

    constructor(data: Uint8ClampedArray, width: number, height: number) {
        this.data = data;
        this.width = width;
        this.height = height;
    }
}

function image(marker: number): ImageData {
    return new TestImageData(new Uint8ClampedArray([marker, 0, 0, 255]), 1, 1) as unknown as ImageData;
}

function stageCatalog(): StagePreviewCatalog {
    const stages = Array.from({ length: 8 }, (_, frame) => ({
        frame,
        member: {
            sourcePath: "debug/de/etc/warpgate/str/stages.bin",
            slotIndex: 0,
            memberIndex: frame,
            kind: "ipc" as const,
            name: `tv_test_${frame.toString().padStart(2, "0")}`,
            size: 1,
        },
        ipc: {
            version: 1,
            format: 0x1004,
            width: 256,
            height: 256,
            control: 0x62,
            ipuFlags: 1,
            decodeCommand: 0xb0,
            qwordCount: 1,
            payloadOffset: 0,
            payloadSize: 1,
            frameDataSize: 1,
            paddingSize: 0,
        },
    }));
    const stage = {
        id: "debug/de/etc/warpgate/str/stages.bin:test",
        sourcePath: "debug/de/etc/warpgate/str/stages.bin",
        slotIndex: 0,
        key: "test",
        frames: stages,
        title: {
            member: {
                sourcePath: "debug/de/etc/warpgate/str/stages.bin",
                slotIndex: 0,
                memberIndex: 8,
                kind: "tm2" as const,
                name: "tv_test_t",
                size: 1,
            },
            picture: {
                index: 0,
                width: 1,
                height: 1,
                imageType: 3,
                clutType: 0,
                colorCount: 0,
                mipmapCount: 1,
            },
        },
    };
    const archive: StagePreviewArchive = {
        sourcePath: stage.sourcePath,
        archiveSize: 4,
        fingerprint: { bytes: 4, sha256: "0".repeat(64) },
        slotCount: 1,
        slotSize: 4,
        storedSlotSize: 4,
        compressed: false,
        stages: [stage],
    };
    return { v: 2, sourceKey: "ui-test-disc", archives: [archive] };
}

function createStore(catalog: StagePreviewCatalog): StagePreviewStore {
    return {
        hasIso: () => true,
        catalog: vi.fn(async () => catalog),
        decodeTitle: vi.fn(async () => image(7)),
        readFrame: vi.fn(async () => new Uint8Array([1])),
        readTitle: vi.fn(async () => new Uint8Array([2])),
        readArchive: vi.fn(async () => new Uint8Array(catalog.archives[0]!.archiveSize)),
        attachIso: vi.fn(async () => {}),
    } as unknown as StagePreviewStore;
}

function createSession(store: StagePreviewStore): DiscSession {
    return { stagePreviews: store } as unknown as DiscSession;
}

function createLifetime(): ResourceLifetime {
    return {
        isCurrent: () => true,
        register: () => () => {},
    };
}

function Probe(): ReactNode {
    const { frame, frameAvailable, resources } = useStagePreviews();
    return <output data-testid="selection">{frameAvailable ? `${frame}:${resources.getImage("preview")?.data[0] ?? ""}` : "loading"}</output>;
}

async function flush(): Promise<void> {
    await act(async () => {
        for (let turn = 0; turn < 8; turn++)
            await Promise.resolve();
    });
}

const originalImageData = globalThis.ImageData;
let pixels = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();

beforeEach(() => {
    Object.defineProperty(globalThis, "ImageData", {
        configurable: true,
        value: TestImageData,
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
        const canvas = this;
        return {
            putImageData(image: ImageData) { pixels.set(canvas, image.data.slice()); },
            drawImage(source: HTMLCanvasElement, x: number, y: number) {
                if (x === 0 && y === 0) pixels.set(canvas, pixels.get(source)!.slice());
            },
        } as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback) {
        // Expose the opaque fixture pixels instead of requiring a native PNG codec in jsdom.
        callback(new Blob([new Uint8Array(pixels.get(this) ?? []).buffer], { type: "image/png" }));
    });
    decoderHarness.instances.length = 0;
    downloadHarness.calls.length = 0;
    pixels = new WeakMap();
});

afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, "ImageData", {
        configurable: true,
        value: originalImageData,
    });
});

describe("stage preview selection and exports", () => {
    it("preserves a non-first stage key across localized source changes", async () => {
        const base = stageCatalog();
        const template = base.archives[0]!;
        const stage = template.stages[0]!;
        const sources = ["debug/de/etc/warpgate/str/stages.bin", "debug/us/etc/warpgate/str/stages.bin"];
        const catalog: StagePreviewCatalog = {
            ...base,
            archives: sources.map(sourcePath => ({
                ...template,
                sourcePath,
                archiveSize: 8,
                fingerprint: { ...template.fingerprint, bytes: 8 },
                slotCount: 2,
                stages: ["test", "other"].map((key, slotIndex) => ({
                    ...stage, key, slotIndex, sourcePath, id: `${sourcePath}:${key}`,
                    frames: stage.frames.map(frame => ({
                        ...frame, member: { ...frame.member, sourcePath, slotIndex },
                    })),
                    title: stage.title && {
                        ...stage.title, member: { ...stage.title.member, sourcePath, slotIndex },
                    },
                })),
            })),
        };
        render(<StagePreviewsProvider session={createSession(createStore(catalog))} active lifetime={createLifetime()}>
            <StagePreviewsLibrary />
        </StagePreviewsProvider>);
        await flush();
        fireEvent.click(screen.getByRole("button", { name: /other.*Slot 01/ }));
        fireEvent.change(screen.getByRole("combobox", { name: "Source / language" }), {
            target: { value: sources[1] },
        });
        await flush();
        expect(screen.getByRole("button", { name: /other.*Slot 01/ })).toHaveAttribute("aria-current", "true");
    });

    it("ignores a late decoder result after the selected frame changes", async () => {
        const store = createStore(stageCatalog());
        render(
            <StrictMode>
                <StagePreviewsProvider session={createSession(store)} active lifetime={createLifetime()}>
                    <Probe />
                    <StagePreviewsPanel />
                </StagePreviewsProvider>
            </StrictMode>,
        );
        await flush();
        const first = decoderHarness.instances.at(-1)!;
        fireEvent.click(screen.getByRole("button", { name: "Frame 1" }));
        await flush();
        const second = decoderHarness.instances.at(-1)!;
        act(() => first.pending[0]!.resolve(image(1)));
        await flush();
        expect(screen.getByTestId("selection")).toHaveTextContent("loading");
        act(() => second.pending[0]!.resolve(image(2)));
        await flush();
        expect(screen.getByTestId("selection")).toHaveTextContent("1:2");
    });

    it("captures composite pixels and includes title art when the visible title layer is off", async () => {
        const store = createStore(stageCatalog());
        render(
            <StrictMode>
                <StagePreviewsProvider session={createSession(store)} active lifetime={createLifetime()}>
                    <StagePreviewsPanel />
                </StagePreviewsProvider>
            </StrictMode>,
        );
        await flush();
        const decoder = decoderHarness.instances.at(-1)!;
        act(() => decoder.pending[0]!.resolve(image(9)));
        await flush();
        fireEvent.click(screen.getByRole("button", { name: "Hide title art" }));
        fireEvent.click(screen.getByRole("button", { name: "Export composite PNG" }));
        await flush();
        const blob = downloadHarness.calls[0]?.[0] as Blob;
        const encoded = await new Promise<ArrayBuffer>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.onerror = () => reject(reader.error);
            reader.readAsArrayBuffer(blob);
        });
        expect([...new Uint8Array(encoded)]).toEqual([7, 0, 0, 255]);
    });
});
