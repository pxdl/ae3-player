import type { ReactElement } from "react";
import { MODEL_KIND_LABEL } from "./models-context.ts";
import { useModels } from "./use-models.ts";
import styles from "./Models.module.css";

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

export function ModelInspector(): ReactElement {
    const { selected, sceneMetadata } = useModels();
    if (!selected) {
        return <section className={styles.empty} aria-label="3D asset details">Choose a 3D asset to inspect it.</section>;
    }
    const rows: Array<readonly [string, string]> = [
        ["Type", MODEL_KIND_LABEL[selected.kind]],
        ["Source", selected.sourcePath],
        ["Member", selected.memberName ?? "Direct VFI entry"],
        ["Attributes", selected.attrs || "—"],
        ["Source size", formatBytes(selected.byteLength)],
    ];
    if (sceneMetadata?.model) {
        rows.push(
            ["Mesh pieces", sceneMetadata.model.meshes.toLocaleString()],
            ["Vertices", sceneMetadata.model.vertices.toLocaleString()],
            ["Triangles", sceneMetadata.model.triangles.toLocaleString()],
            ["Bones", sceneMetadata.model.bones.toLocaleString()],
            ["Materials", sceneMetadata.model.materials.join(", ") || "Untextured"],
            ["Textures", sceneMetadata.textureNames.join(", ") || "None resolved in package"],
            ["Shading", sceneMetadata.model.shading],
            ["Animations", sceneMetadata.clips.length.toLocaleString()],
        );
    }
    if (sceneMetadata?.collision) {
        rows.push(
            ["Triangles", sceneMetadata.collision.triangles.toLocaleString()],
            ["Material", sceneMetadata.collision.material],
        );
    }
    if (sceneMetadata?.animation) {
        rows.push(
            ["Duration", `${sceneMetadata.animation.duration.toFixed(3)} s`],
            ["Tracks", sceneMetadata.animation.tracks.toLocaleString()],
            ["Rotation tracks", sceneMetadata.animation.rotationTracks.toLocaleString()],
        );
    }
    if (sceneMetadata?.association) rows.push(["Association", sceneMetadata.association]);
    return (
        <section className={styles.inspector} aria-labelledby="model-inspector-heading">
            <h2 className={styles.sectionHeading} id="model-inspector-heading">{selected.fileName}</h2>
            <dl className={styles.metadata}>
                {rows.map(([label, value], index) => (
                    <div className={styles.metadataRow} key={`${label}-${index}`}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            {sceneMetadata?.association?.startsWith("No model") && (
                <p className={styles.note}>
                    The source animation remains inspectable and exportable even without compatible preview geometry.
                </p>
            )}
            <p className={styles.note}>
                Geometry, skinning, TIM2 textures, authored normals, per-index RGBA factors, and I3M rotations are decoded locally. Authored RGBA modulates textured and untextured pieces; material selectors choose blending and depth writes. Lit pieces use approximate Lambert game fallback lights, not exact VU1 color arithmetic, clamping, or GS rasterization.
            </p>
        </section>
    );
}
