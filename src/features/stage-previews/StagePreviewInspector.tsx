import type { ReactElement } from "react";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { MetadataSection } from "../../shared/ui/MetadataSection.tsx";
import { useStagePreviews } from "./use-stage-previews.ts";
import styles from "./StagePreviewInspector.module.css";

function hex(value: number, width = 0): string {
    return `0x${value.toString(16).toUpperCase().padStart(width, "0")}`;
}

function byteDetail(bytes: number): string {
    const units = bytes >= 1024 * 1024
        ? `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
        : bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${bytes} B`;
    return `${hex(bytes)} · ${units}`;
}

export function StagePreviewInspector(): ReactElement {
    const { archive, selected, frame } = useStagePreviews();
    if (!archive || !selected) {
        return (
            <EmptyState
                title="No stage selected"
                text="Choose a stage preview to inspect its archive and frame metadata."
            />
        );
    }
    const frameInfo = selected.frames[frame]!;
    return (
        <aside className={styles.inspector} aria-label="Stage preview metadata">
            <MetadataSection title="Archive" rows={[
                ["Source", archive.sourcePath],
                ["Stored bytes", byteDetail(archive.archiveSize)],
                ["Slots", String(archive.slotCount)],
                ["Slot capacity", byteDetail(archive.slotSize)],
                ["Stored stride", byteDetail(archive.storedSlotSize)],
                ["Storage", archive.compressed ? "SZ-compressed slots" : "Raw fixed slots"],
            ]} />
            <MetadataSection title="Stage slot" rows={[
                ["Raw key", selected.key],
                ["Slot index", String(selected.slotIndex)],
                ["IPC members", String(selected.frames.length)],
                ["Title member", selected.title.member.name],
                ["Title bytes", byteDetail(selected.title.member.size)],
                ["Title picture", `${selected.title.picture.width}×${selected.title.picture.height}`],
                ["TIM2 image type", hex(selected.title.picture.imageType, 2)],
            ]} />
            <MetadataSection title={`IPC frame _${frameInfo.frame.toString().padStart(2, "0")}`} rows={[
                ["Member", frameInfo.member.name],
                ["Member bytes", byteDetail(frameInfo.member.size)],
                ["Dimensions", `${frameInfo.ipc.width}×${frameInfo.ipc.height}`],
                ["Version", hex(frameInfo.ipc.version, 4)],
                ["Format", hex(frameInfo.ipc.format, 4)],
                ["IPU control", hex(frameInfo.ipc.control, 4)],
                ["Inserted flags", hex(frameInfo.ipc.ipuFlags, 2)],
                ["Decode command", hex(frameInfo.ipc.decodeCommand, 2)],
                ["DMA qwords", String(frameInfo.ipc.qwordCount)],
                ["Frame data", byteDetail(frameInfo.ipc.frameDataSize)],
                ["Qword padding", byteDetail(frameInfo.ipc.paddingSize)],
            ]} />
        </aside>
    );
}
