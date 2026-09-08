import type { MovieCatalog, MovieCatalogIssue, MovieEntry } from "../../core/movies/movies.ts";
import { formatMovieBytes } from "../../core/movies/movie-presentation.ts";

export function formatMovieTime(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const minutes = Math.floor(safe / 60);
    const remainder = safe - minutes * 60;
    return `${minutes}:${remainder < 10 ? "0" : ""}${remainder.toFixed(1)}`;
}

export function movieHex(value: number, width = 0): string {
    return `0x${Math.max(0, value).toString(16).toUpperCase().padStart(width, "0")}`;
}

export function movieBytesDetail(bytes: number): string {
    return `${movieHex(bytes)} · ${formatMovieBytes(bytes)}`;
}

export function filterMovieEntries(
    catalog: MovieCatalog | null,
    query: string,
): readonly MovieEntry[] {
    const entries = catalog?.entries ?? [];
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return entries;
    return entries.filter(entry =>
        entry.label.toLocaleLowerCase().includes(normalized)
            || entry.name.toLocaleLowerCase().includes(normalized)
            || entry.movie.path.toLocaleLowerCase().includes(normalized));
}

export function filterMovieIssues(
    catalog: MovieCatalog | null,
    query: string,
): readonly MovieCatalogIssue[] {
    const issues = catalog?.issues ?? [];
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return issues;
    return issues.filter(issue => issue.label.toLocaleLowerCase().includes(normalized)
        || issue.name.toLocaleLowerCase().includes(normalized)
        || issue.reason.toLocaleLowerCase().includes(normalized));
}

export function movieCanEncodeMp4(): boolean {
    return typeof VideoFrame === "function"
        && typeof VideoEncoder === "function"
        && typeof AudioData === "function"
        && typeof AudioEncoder === "function";
}

export function movieMp4Detail(entry: MovieEntry | null): string {
    if (!entry) return "H.264 / AAC · browser encode";
    if (entry.video.fieldOrder === "progressive")
        return "H.264 / AAC · browser encode";
    const rate = Number((entry.video.frameRate * 2).toFixed(2));
    return `H.264 / AAC · ${rate}p browser encode`;
}
