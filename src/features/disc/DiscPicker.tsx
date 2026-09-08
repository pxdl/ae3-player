import { useRef, useState } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useDisc } from "./use-disc.ts";
import { DiscFileInput } from "./DiscFileInput.tsx";
import styles from "./DiscPicker.module.css";

export function DiscPicker() {
    const { controller, snapshot } = useDisc();
    const input = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const recovery = snapshot.failedOperation === "clear"
        ? { label: "Retry", onClick: () => { void controller.clear(); } }
        : snapshot.failedOperation === "restore"
            ? { label: "Retry", onClick: () => { void controller.start(); } }
            : undefined;
    return <main className={styles.picker}>
        <section className={styles.card} aria-labelledby="disc-picker-title">
            <h1 id="disc-picker-title">AE3 Asset Lab</h1>
            <p>Choose your own <em>Ape Escape 3</em> disc image (<code>.iso</code>)
                to browse music, streams, sound effects, movies, images, stage previews,
                models, collision meshes, and skeletal animation.</p>
            <p>The page extracts these assets in your browser. Nothing is uploaded,
                and this site includes no game data.</p>
            <div className={styles.drop} data-dragging={dragging || undefined}
                onDragOver={event => { event.preventDefault(); setDragging(true); }}
                onDragLeave={event => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
                }}
                onDrop={event => {
                    event.preventDefault();
                    setDragging(false);
                    const file = event.dataTransfer.files[0];
                    if (file) void controller.open(file);
                }}>
                <Button variant="primary" onClick={() => input.current?.click()}>Choose ISO</Button>
                <span>or drop an ISO here</span>
                <DiscFileInput inputRef={input} />
            </div>
            <StatusRegion message={snapshot.message} progress={snapshot.progress} action={recovery} />
        </section>
    </main>;
}
