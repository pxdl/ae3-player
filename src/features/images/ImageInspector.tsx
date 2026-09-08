import type { ReactElement } from "react";
import { MetadataSection } from "../../shared/ui/MetadataSection.tsx";
import { IMAGE_EVIDENCE_LABELS, IMAGE_ROLE_LABELS, IMAGE_TYPE_LABELS } from "./image-labels.ts";
import { useImages } from "./use-images.ts";
import styles from "./ImageInspector.module.css";

export function ImageInspector(): ReactElement {
    const { selected } = useImages();
    if (!selected) return <div className={styles.empty}>Select an image to inspect its source metadata.</div>;
    const { texture } = selected;
    const rows: readonly (readonly [string, string])[] = [
        ["Name", texture.fileName],
        ["Picture", `${selected.pictureIndex + 1} of ${texture.pictures.length}`],
        ["Dimensions", `${selected.width} × ${selected.height}`],
        ["Pixel format", IMAGE_TYPE_LABELS[selected.imageType] ?? `type ${selected.imageType}`],
        ["Usage", IMAGE_ROLE_LABELS[texture.role]],
        ["Classification", IMAGE_EVIDENCE_LABELS[texture.roleEvidence] ?? texture.roleEvidence],
        ["Source bytes", texture.byteLength.toLocaleString()],
        ["Package", texture.sourcePath],
        ["Member", texture.memberName ?? "direct VFI file"],
        ["Attributes", texture.attrs || "—"],
        ["Canonical ID", selected.id],
    ];
    return <div className={styles.inspector}><MetadataSection title="Image metadata" rows={rows} /></div>;
}
