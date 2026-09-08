import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ImageCatalog } from "../../src/core/images/images.ts";
import * as imageCodec from "../../src/core/images/images.ts";
import * as exportFiles from "../../src/core/export/export.ts";
import { ImagesProvider } from "../../src/features/images/ImagesProvider.tsx";
import { ImagesLibrary } from "../../src/features/images/ImagesLibrary.tsx";
import { ImagesPanel } from "../../src/features/images/ImagesPanel.tsx";
import { calculateImageWindow } from "../../src/features/images/image-window.ts";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";
import { ImageFilters } from "../../src/features/images/ImageFilters.tsx";
import { ImageExports } from "../../src/features/images/ImageExports.tsx";
import { useImages } from "../../src/features/images/use-images.ts";

function imageCatalog(): ImageCatalog {
    return {
        v: 5,
        sourceKey: "disc",
        storage: "containers",
        sources: [],
        issues: [],
        skipped: [],
        textures: [
            {
                id: "00000010-direct",
                sourcePath: "packages/us/ui.pck",
                memberIndex: null,
                memberName: null,
                fileName: "cursor.tm2",
                attrs: "",
                byteLength: 128,
                role: "sprite",
                roleEvidence: "direct",
                pictures: [{ index: 0, width: 16, height: 16, imageType: 3, clutType: 0, colorCount: 0, mipmapCount: 1 }],
            },
            {
                id: "00000020-direct",
                sourcePath: "packages/jp/ui.pck",
                memberIndex: null,
                memberName: null,
                fileName: "cursor.tm2",
                attrs: "",
                byteLength: 128,
                role: "sprite",
                roleEvidence: "direct",
                pictures: [{ index: 0, width: 16, height: 16, imageType: 3, clutType: 0, colorCount: 0, mipmapCount: 1 }],
            },
        ],
    };
}

function fakeSession(catalog: ImageCatalog): DiscSession {
    const imageStore = {
        cached: vi.fn(async () => catalog),
        hasIso: vi.fn(() => false),
        persistenceWarning: null,
        read: vi.fn(async () => null),
        attachIso: vi.fn(async () => {}),
        extract: vi.fn(async () => catalog),
    };
    return { images: imageStore } as unknown as DiscSession;
}

const lifetime: ResourceLifetime = {
    isCurrent: () => true,
    register: () => () => {},
};

function ExportControls() {
    const { rows } = useImages();
    return <>
        <ImageFilters />
        <output aria-label="Filtered images">{rows.length}</output>
        <ImageExports />
    </>;
}

describe("images interactions", () => {
    it("keeps same-basename entries canonical and reveals a distant window target", async () => {
        const catalog = imageCatalog();
        const session = fakeSession(catalog);
        render(
            <ImagesProvider session={session} active lifetime={lifetime}>
                <ImagesLibrary />
                <ImagesPanel />
            </ImagesProvider>,
        );
        await waitFor(() => expect(screen.getByRole("button", { name: /packages\/us\/ui\.pck/u })).toBeInTheDocument());
        const japanese = screen.getByRole("button", { name: /packages\/jp\/ui\.pck/u });
        await userEvent.setup().click(japanese);
        expect(screen.getByText("packages/jp/ui.pck", { selector: "dd" })).toBeInTheDocument();
        const window = calculateImageWindow({
            itemCount: 25_000,
            scrollTop: 14_000,
            viewportHeight: 420,
            columns: 3,
            stride: 152,
            gap: 8,
        });
        expect(window.end - window.start).toBeLessThan(100);
        expect(window.topSpacer).toBeGreaterThan(0);
    });

    it("downloads every catalog entry even when only one source is filtered", async () => {
        const session = fakeSession(imageCatalog());
        vi.mocked(session.images.read).mockResolvedValue(new Uint8Array([1]));
        vi.spyOn(imageCodec, "imagePng").mockResolvedValue(new Uint8Array([137, 80, 78, 71]));
        const deliver = vi.spyOn(exportFiles, "download").mockImplementation(() => {});
        const user = userEvent.setup();
        render(<ImagesProvider session={session} active lifetime={lifetime}>
            <ExportControls />
        </ImagesProvider>);
        await waitFor(() => expect(screen.getByLabelText("Filtered images")).toHaveTextContent("2"));
        await user.type(screen.getByRole("searchbox", { name: /filter images/i }), "packages/us");
        expect(screen.getByLabelText("Filtered images")).toHaveTextContent("1");
        await user.click(screen.getByRole("button", { name: "Export all PNG" }));
        await waitFor(() => expect(deliver).toHaveBeenCalledTimes(1));
        const blob = deliver.mock.calls[0]![0] as Blob;
        const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.onerror = () => reject(reader.error);
            reader.readAsArrayBuffer(blob);
        });
        const view = new DataView(buffer);
        expect(view.getUint32(buffer.byteLength - 22, true)).toBe(0x06054b50);
        expect(view.getUint16(buffer.byteLength - 12, true)).toBe(2);
        const archive = new TextDecoder().decode(buffer);
        expect(archive).toContain("packages/us/");
        expect(archive).toContain("packages/jp/");
    });

    it("moves focus to an unmounted target after a keyboard reveal", async () => {
        const catalog: ImageCatalog = {
            ...imageCatalog(),
            textures: Array.from({ length: 80 }, (_, index) => ({
                ...imageCatalog().textures[0]!,
                id: `${index.toString(16).padStart(8, "0")}-direct`,
                sourcePath: `packages/${index}/ui.pck`,
            })),
        };
        const session = fakeSession(catalog);
        render(
            <ImagesProvider session={session} active lifetime={lifetime}>
                <ImagesLibrary />
            </ImagesProvider>,
        );
        await waitFor(() => expect(screen.getByRole("button", { name: /packages\/0\/ui\.pck/u })).toBeInTheDocument());
        const first = screen.getByRole("button", { name: /packages\/0\/ui\.pck/u });
        expect(document.querySelector('[data-image-id="0000003c-direct:0"]')).toBeNull();
        first.focus();
        for (let index = 0; index < 60; index++) {
            const current = document.activeElement;
            if (!(current instanceof HTMLButtonElement)) throw new Error("image row lost focus");
            fireEvent.keyDown(current, { key: "ArrowDown" });
        }
        await waitFor(() => expect(document.activeElement).toHaveAttribute("data-image-id", "0000003c-direct:0"));
    });
});
