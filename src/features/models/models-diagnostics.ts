import type { ModelSceneMetadata } from "./models-context.ts";

export interface ModelsDiagnostics {
    readonly selected: string | null;
    readonly scene: ModelSceneMetadata | null;
    readonly viewport: {
        readonly geometries: number;
        readonly textures: number;
        readonly programs: number;
    } | null;
    readonly packageCache: {
        readonly capacity: number;
        readonly resident: number;
    };
}
