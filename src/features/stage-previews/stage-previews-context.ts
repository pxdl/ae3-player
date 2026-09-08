import { createContext } from "react";
import type { ReactNode } from "react";
import type { DiscSession } from "../../core/disc/disc.ts";
import type {
    StagePreviewArchive,
    StagePreviewCatalog,
    StagePreviewEntry,
    StagePreviewStore,
} from "../../core/stage-previews/stage-previews.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import type { StagePreviewsDiagnostics } from "./stage-previews-diagnostics.ts";
export type { StagePreviewsDiagnostics };

export type StagePreviewExportKind =
    | "png"
    | "titlePng"
    | "compositePng"
    | "ipc"
    | "tm2"
    | "archive";

/** Imperative image ownership stays outside React state. */
export type StagePreviewLayer = "preview" | "title";

export interface StagePreviewResources {
    registerCanvas: (layer: StagePreviewLayer, canvas: HTMLCanvasElement) => () => void;
    setImage: (layer: StagePreviewLayer, image: ImageData) => void;
    getImage: (layer: StagePreviewLayer) => ImageData | null;
    clear: () => void;
    draw: () => void;
}

export interface StagePreviewsContextValue {
    readonly session: DiscSession;
    readonly store: StagePreviewStore;
    readonly active: boolean;
    readonly catalog: StagePreviewCatalog | null;
    readonly archive: StagePreviewArchive | null;
    readonly selected: StagePreviewEntry | null;
    readonly frame: number;
    readonly titleVisible: boolean;
    readonly titleAvailable: boolean;
    readonly frameAvailable: boolean;
    readonly imageRevision: number;
    readonly catalogLoading: boolean;
    readonly attaching: boolean;
    readonly exporting: boolean;
    readonly message: StatusMessage | null;
    readonly progress: ProgressState | null;
    readonly resources: StagePreviewResources;
    readonly hasIso: boolean;
    readonly selectArchive: (sourcePath: string) => void;
    readonly selectStage: (stageId: string) => void;
    readonly selectFrame: (frame: number) => void;
    readonly toggleTitle: () => void;
    readonly reconnect: (file: File) => Promise<void>;
    readonly retryCatalog: () => void;
    readonly exportAsset: (kind: StagePreviewExportKind) => Promise<void>;
    readonly snapshot: () => StagePreviewsDiagnostics;
}

export interface StagePreviewsProviderProps {
    session: DiscSession;
    active: boolean;
    lifetime: ResourceLifetime;
    children: ReactNode;
    onDiagnostics?: (read: () => StagePreviewsDiagnostics) => () => void;
}

export const StagePreviewsContext = createContext<StagePreviewsContextValue | null>(null);
