import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import * as THREE from "three";
import type * as ModelSceneModule from "../../src/core/models/model-scene.ts";
import type { ModelStore } from "../../src/core/models/models.ts";
import type { ModelAsset } from "../../src/vendor/extract/index.ts";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import { ModelsProvider } from "../../src/features/models/ModelsProvider.tsx";
import { useModels } from "../../src/features/models/use-models.ts";
import { disposeLoadedScene, type LoadedScene } from "../../src/core/models/model-scene.ts";

const loadHarness = vi.hoisted(() => ({
    loads: [] as Array<() => void>,
    scenes: [] as Array<{ scene: LoadedScene; geometry: THREE.BufferGeometry }>,
}));

vi.mock("../../src/core/models/model-scene.ts", async () => {
    const actual = await vi.importActual<typeof ModelSceneModule>(
        "../../src/core/models/model-scene.ts",
    );
    return {
        ...actual,
        loadModelScene: async (_store: unknown, _assets: readonly ModelAsset[], asset: ModelAsset) => {
            await new Promise<void>(resolve => loadHarness.loads.push(resolve));
            const root = new THREE.Group();
            root.name = asset.id;
            const geometry = new THREE.BufferGeometry();
            vi.spyOn(geometry, "dispose");
            geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
            root.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
            const scene = {
                root,
                clips: [],
                clipAssets: [],
                model: null,
                collision: null,
                animation: null,
                textureNames: [],
                association: asset.id,
            } satisfies LoadedScene;
            loadHarness.scenes.push({ scene, geometry });
            return scene;
        },
    };
});

function asset(id: string): ModelAsset {
    return {
        id,
        kind: "model",
        sourcePath: "models/common.pck",
        memberIndex: null,
        memberName: null,
        fileName: `${id}.i3d`,
        attrs: "",
        byteLength: 8,
        boneNames: [],
    };
}

function modelSession(store: ModelStore): DiscSession {
    return { models: store } as unknown as DiscSession;
}

function lifetime(): ResourceLifetime {
    return {
        isCurrent: () => true,
        register: () => () => undefined,
    };
}
function Probe(): ReactElement {
    const models = useModels();
    return (
        <>
            <button type="button" onClick={() => void models.selectAsset(models.assets[0]!)}>First</button>
            <button type="button" onClick={() => void models.selectAsset(models.assets[1]!)}>Second</button>
            <output data-testid="selected">{models.selected?.id ?? ""}</output>
            <output data-testid="association">{models.sceneMetadata?.association ?? ""}</output>
        </>
    );
}

afterEach(() => {
    loadHarness.loads.length = 0;
    loadHarness.scenes.length = 0;
    vi.clearAllMocks();
});

describe("model scene ownership", () => {
    it("releases a real scene's GPU resources exactly once", () => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
        const material = new THREE.MeshBasicMaterial();
        const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
        material.map = texture;
        material.needsUpdate = true;
        const root = new THREE.Group();
        root.add(new THREE.Mesh(geometry, material));
        const scene: LoadedScene = {
            root,
            clips: [],
            clipAssets: [],
            model: null,
            collision: null,
            animation: null,
            textureNames: [],
            association: null,
        };
        const geometryDispose = vi.spyOn(geometry, "dispose");
        const materialDispose = vi.spyOn(material, "dispose");
        const textureDispose = vi.spyOn(texture, "dispose");
        disposeLoadedScene(scene);
        disposeLoadedScene(scene);
        expect(geometryDispose).toHaveBeenCalledOnce();
        expect(materialDispose).toHaveBeenCalledOnce();
        expect(textureDispose).toHaveBeenCalledOnce();
    });

    it("keeps the latest selection and disposes an older decode that resolves later", async () => {
        const first = asset("first");
        const second = asset("second");
        const store = {
            hasIso: () => true,
            cached: async () => ({ v: 2, assets: [first, second] }),
            read: async () => new Uint8Array([1]),
            package: async () => null,
            clearMemoryCache: () => undefined,
        } as unknown as ModelStore;
        render(
            <ModelsProvider session={modelSession(store)} active lifetime={lifetime()}>
                <Probe />
            </ModelsProvider>,
        );
        await act(async () => undefined);
        await act(async () => {
            screen.getByRole("button", { name: "First" }).click();
        });
        await waitFor(() => expect(loadHarness.loads).toHaveLength(1));
        await act(async () => {
            screen.getByRole("button", { name: "Second" }).click();
        });
        await waitFor(() => expect(loadHarness.loads).toHaveLength(2));

        await act(async () => {
            loadHarness.loads[1]!();
            await Promise.resolve();
        });
        await waitFor(() => expect(screen.getByTestId("association")).toHaveTextContent("second"));

        await act(async () => {
            loadHarness.loads[0]!();
            await Promise.resolve();
        });
        await waitFor(() => expect(loadHarness.scenes).toHaveLength(2));
        const stale = loadHarness.scenes.find(entry => entry.scene.association === "first");
        expect(stale).toBeDefined();
        expect(stale!.geometry.dispose).toHaveBeenCalledOnce();
        expect(screen.getByTestId("selected")).toHaveTextContent("second");
        expect(screen.getByTestId("association")).toHaveTextContent("second");
    });
});
