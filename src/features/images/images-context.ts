import { createContext } from "react";
import type { DiscSession } from "../../core/disc/disc.ts";
import type {
    ImageCatalog,
    ImageEntry,
    ImageRoleFilter,
    ImageSortDirection,
} from "../../core/images/images.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import type { ImageResourceManager } from "./image-resources.ts";
import type { ImagesDiagnostics } from "./images-diagnostics.ts";
import type { ImageViewMode } from "./image-window.ts";

export interface ImagesContextValue {
    readonly session: DiscSession;
    readonly active: boolean;
    readonly catalog: ImageCatalog | null;
    readonly allRows: readonly ImageEntry[];
    readonly rows: readonly ImageEntry[];
    readonly selected: ImageEntry | null;
    readonly query: string;
    readonly role: ImageRoleFilter;
    readonly sort: ImageSortDirection;
    readonly view: ImageViewMode;
    readonly message: StatusMessage | null;
    readonly progress: ProgressState | null;
    readonly catalogLoading: boolean;
    readonly needsSource: boolean;
    readonly hasIso: boolean;
    readonly extracting: boolean;
    readonly exporting: boolean;
    readonly resources: ImageResourceManager;
    readonly setQuery: (query: string) => void;
    readonly setRole: (role: ImageRoleFilter) => void;
    readonly setSort: (sort: ImageSortDirection) => void;
    readonly setView: (view: ImageViewMode) => void;
    readonly selectEntry: (entry: ImageEntry) => void;
    readonly selectEntryById: (id: string) => void;
    readonly extract: () => Promise<void>;
    readonly attachIso: (file: File) => Promise<void>;
    readonly exportSelected: (kind: "png" | "tm2") => Promise<void>;
    readonly exportAll: () => Promise<void>;
    readonly setWindowInfo: (firstVisible: number, endVisible: number, visible: number) => void;
    readonly diagnostics: () => ImagesDiagnostics;
}

export const ImagesContext = createContext<ImagesContextValue | null>(null);
