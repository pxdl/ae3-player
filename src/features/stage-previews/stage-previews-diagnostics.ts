import type { StagePreviewCatalog } from "../../core/stage-previews/stage-previews.ts";

export interface StagePreviewsDiagnostics {
    readonly catalog: StagePreviewCatalog | null;
    readonly selected: string | null;
    readonly sourcePath: string | null;
    readonly frame: number;
    readonly decoded: boolean;
    readonly titleVisible: boolean;
    readonly exporting: boolean;
}
