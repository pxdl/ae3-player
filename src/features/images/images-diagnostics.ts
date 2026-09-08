import type {
    ImageCatalog,
    ImageEntry,
    ImageRoleFilter,
    ImageSortDirection,
} from "../../core/images/images.ts";
import type { ImageViewMode } from "./image-window.ts";

export interface ImagesDiagnostics {
    readonly catalog: ImageCatalog | null;
    readonly selected: ImageEntry | null;
    readonly rows: number;
    readonly visible: number;
    readonly firstVisible: number;
    readonly endVisible: number;
    readonly view: ImageViewMode;
    readonly role: ImageRoleFilter;
    readonly sort: ImageSortDirection;
    readonly thumbnails: number;
    readonly thumbnailActive: number;
    readonly thumbnailQueued: number;
    readonly extracting: boolean;
    readonly exporting: boolean;
}
