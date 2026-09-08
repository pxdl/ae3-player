import type { ImageRoleFilter } from "../../core/images/images.ts";

export const IMAGE_TYPE_LABELS: Readonly<Record<number, string>> = {
    1: "RGBA16",
    2: "RGB24",
    3: "RGBA32",
    4: "IDTEX4",
    5: "IDTEX8",
};

export const IMAGE_ROLE_LABELS: Readonly<Record<ImageRoleFilter, string>> = {
    all: "All assets",
    sprite: "UI / sprites",
    texture: "3D textures",
    other: "Other",
};

export const IMAGE_EVIDENCE_LABELS: Readonly<Record<string, string>> = {
    "ui-reference": "Referenced by a UIS layout",
    "model-reference": "Referenced by an I3D model",
    "ui-global-reference": "Referenced by a UIS layout in another package",
    "model-global-reference": "Referenced by an I3D model in another package",
    "ui-package": "Packaged with UIS layouts",
    "model-package": "Packaged with I3D models",
    direct: "Direct TIM2 file",
    "ui-name-prefix": "Inferred from ui_ name; no format reference found",
    unclassified: "No UIS or I3D reference",
};
