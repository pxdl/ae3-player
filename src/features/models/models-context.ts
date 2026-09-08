import { createContext } from "react";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ModelViewport } from "../../core/models/model-viewport.ts";
import type { ModelCatalog, ModelStore } from "../../core/models/models.ts";
import type { ModelAsset, ModelAssetKind } from "../../vendor/extract/index.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";

export interface ModelSceneMetadata {
    association: string | null;
    textureNames: readonly string[];
    clips: readonly { name: string; duration: number }[];
    model: {
        meshes: number;
        vertices: number;
        triangles: number;
        bones: number;
        materials: readonly string[];
        shading: string;
    } | null;
    collision: { triangles: number; material: string } | null;
    animation: { duration: number; tracks: number; rotationTracks: number } | null;
}

export interface ModelToolsState {
    wireframe: boolean;
    grid: boolean;
    skeleton: boolean;
    rotation: boolean;
}

export interface ModelsContextValue {
    session: DiscSession;
    store: ModelStore;
    active: boolean;
    catalog: ModelCatalog | null;
    assets: readonly ModelAsset[];
    selected: ModelAsset | null;
    sceneMetadata: ModelSceneMetadata | null;
    sourceReady: boolean;
    geometryReady: boolean;
    skeletonReady: boolean;
    viewport: ModelViewport | null;
    clipIndex: number;
    viewportRevision: number;
    tools: ModelToolsState;
    busy: boolean;
    exporting: boolean;
    message: StatusMessage | null;
    progress: ProgressState | null;
    needsSource: boolean;
    ensureCatalog(): Promise<void>;
    extractCatalog(): Promise<void>;
    attachIso(file: File): Promise<void>;
    selectAsset(asset: ModelAsset): Promise<void>;
    setWireframe(value: boolean): void;
    setGrid(value: boolean): void;
    setSkeleton(value: boolean): void;
    setRotationEnabled(value: boolean): void;
    frame(): void;
    selectClip(index: number): void;
    setPlaying(value: boolean): void;
    seek(seconds: number): void;
    exportSource(): void;
    exportGlb(): Promise<void>;
    registerViewport(viewport: ModelViewport): () => void;
    viewportChanged(): void;
}

export const ModelsContext = createContext<ModelsContextValue | null>(null);

export const MODEL_KIND_LABEL: Record<ModelAssetKind, string> = {
    model: "Model",
    animation: "Animation",
    collision: "Collision",
};
