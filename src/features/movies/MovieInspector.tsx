import type { ReactElement, ReactNode } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { MetadataSection } from "../../shared/ui/MetadataSection.tsx";
import { formatMovieBytes, movieScanLabel, movieSourceComplete } from "../../core/movies/movie-presentation.ts";
import { formatMovieTime, movieBytesDetail, movieHex } from "./movie-format.ts";
import { useMovies } from "./use-movies.ts";
import styles from "./MovieInspector.module.css";

function code(value: string | number): ReactElement {
    return <code>{value}</code>;
}

function sidecarRows(
    label: string,
    sidecar: { readonly name: string; readonly path: string; readonly size: number },
): readonly (readonly [string, ReactNode])[] {
    return [
        [`${label} name`, code(sidecar.name)],
        [`${label} path`, code(sidecar.path)],
        [`${label} size`, movieBytesDetail(sidecar.size)],
    ];
}

export function MovieInspector(): ReactElement {
    const { view } = useMovies();
    const information = useStore(view.information);
    const entry = information.entry;
    if (!entry) {
        return (
            <aside className={styles.inspector} aria-label="Selected movie metadata">
                <EmptyState
                    title="No movie selected"
                    text="Select a movie to inspect its disc metadata."
                />
            </aside>
        );
    }
    const selectedAudio = entry.audioTracks.find(
        track => track.index === information.selection?.audioTrack,
    );
    const selectedSubtitle = entry.subtitleTracks.find(
        track => track.id === information.selection?.subtitleId,
    );
    const subtitleDetail = entry.subtitleCues
        ? `${entry.subtitleCues} cues · final cue ${formatMovieTime(entry.subtitleEnd ?? 0)}`
        : "None on disc";
    const complete = information.cache === null
        ? "—"
        : movieSourceComplete(entry, information.cache) ? "Yes" : "No";
    const cacheValue = (value: number | undefined): string =>
        value === undefined ? "—" : movieBytesDetail(value);
    const playbackRows: readonly (readonly [string, ReactNode])[] = [
        ["Prepared", information.prepared ? "Yes" : "No"],
        ["Loading", information.loading ? "Yes" : "No"],
        ["Cancellation", information.cancellable ? "Available" : "Not available"],
        ["Source action", information.sourceRequired ? "Reconnect ISO" : "Not required"],
    ];
    const assetRows: (readonly [string, ReactNode])[] = [
        ["Movie name", code(entry.movie.name)],
        ["Movie path", code(entry.movie.path)],
        ["VFI sector", `${entry.movie.sector} · ${movieHex(entry.movie.sector)}`],
        ["Byte offset", movieHex(entry.movie.sector * 0x800)],
        [".str size", movieBytesDetail(entry.movie.size)],
        ["Catalog source bytes", movieBytesDetail(entry.sourceBytes)],
        ["Catalog subtitle bytes", movieBytesDetail(entry.subtitleBytes)],
    ];
    for (const track of entry.subtitleTracks) {
        assetRows.push(
            ...sidecarRows(`${track.label} .bin`, track.bin),
            ...sidecarRows(`${track.label} .sbt`, track.sbt),
        );
    }
    return (
        <aside className={styles.inspector} aria-label="Selected movie metadata">
            <MetadataSection title="Asset" rows={assetRows} />
            <MetadataSection title="Container & picture" rows={[
                ["Fields", String(entry.header.fields)],
                ["Groups", String(entry.header.groups)],
                ["Field rate", `${entry.header.fieldRate} Hz`],
                ["Duration", formatMovieTime(entry.duration)],
                ["Coded picture", `${entry.video.width} × ${entry.video.height}`],
                ["Video frame rate", `${entry.video.frameRate} fps`],
                ["Field order", <><code>{entry.video.fieldOrder}</code>{" · "}{movieScanLabel(entry, true)}</>],
                ["Sample aspect", entry.video.sampleAspect.join(":")],
                ["Display aspect", entry.video.displayAspect.join(":")],
            ]} />
            <MetadataSection title="Audio" rows={[
                ["Available tracks", entry.audioTracks.map(track => track.label).join(", ")],
                ["Selected track", selectedAudio?.label ?? "—"],
                ["Channels", String(entry.header.channels)],
                ["Sample rate", `${entry.header.sampleRate} Hz`],
                ["Codec", "PS-ADPCM"],
                ["Interleave", movieBytesDetail(entry.header.interleave)],
                ["Audio block", movieBytesDetail(entry.header.audioBlock)],
                ["Preload", movieBytesDetail(entry.header.preload)],
                ["Compressed payload", movieBytesDetail(entry.header.audioBytes)],
            ]} />
            <MetadataSection title="Subtitles" rows={[
                ["Disc cues", subtitleDetail],
                ["Selected language", selectedSubtitle?.label ?? "Off"],
                ["Attached ISO", information.hasIso ? "Yes" : "No"],
            ]} />
            <MetadataSection title="Local cache" rows={[
                ["Source bytes", cacheValue(information.cache?.sourceBytes)],
                ["Export bytes", cacheValue(information.cache?.exportBytes)],
                ["Total bytes", cacheValue(information.cache?.totalBytes)],
                ["Complete source", complete],
            ]} />
            <MetadataSection title="Playback" rows={playbackRows} />
            <p className={styles.note}>{formatMovieBytes(entry.movie.size)} source container</p>
        </aside>
    );
}
