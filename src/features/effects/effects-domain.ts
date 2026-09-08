import { RATE } from "../../core/audio/timeline.ts";
import type {
    EngineConfig,
    Snapshot,
} from "../../core/audio/player.ts";
import type {
    SeBankEntry,
    SeBytecodeEvent,
    SeMeasureFiles,
    SeRequestInfo,
} from "../../core/audio/se.ts";

export const LOOP_FOREVER = 0x7f;
export const SE_SEEK_LIMIT = 5 * 60 * RATE;

export type EffectsRow =
    | { readonly kind: "bank"; readonly entry: SeBankEntry }
    | { readonly kind: "cue"; readonly entry: SeBankEntry; readonly bank: number; readonly request: number };

export interface EffectsRowIdentity {
    readonly entryName: string;
    readonly bank: number;
    readonly request: number;
}

export function rowKey(row: EffectsRow): string {
    return row.kind === "bank"
        ? `bank:${row.entry.name}`
        : `cue:${row.entry.name}:${row.bank}:${row.request}`;
}

export function rowIdentity(row: EffectsRow | null): EffectsRowIdentity | null {
    return row?.kind === "cue"
        ? { entryName: row.entry.name, bank: row.bank, request: row.request }
        : null;
}

export function sameRow(a: EffectsRow, b: EffectsRow): boolean {
    return rowKey(a) === rowKey(b);
}

export function sourceDirectory(name: string): string {
    const slash = name.lastIndexOf("/");
    return slash >= 0 ? name.slice(0, slash) : "";
}

export function effectLabel(name: string, multipleSources: boolean): string {
    const slash = name.lastIndexOf("/");
    const basename = name.slice(slash + 1);
    return multipleSources && slash >= 0
        ? `${basename} · ${name.slice(0, slash)}`
        : basename;
}

export function effectExportName(name: string, multipleSources: boolean): string {
    return multipleSources ? encodeURIComponent(name) : name.slice(name.lastIndexOf("/") + 1);
}

export function buildEffectsRows(
    entries: readonly SeBankEntry[],
    search: string,
    source: string,
    openBank: string | null,
    shape: Uint16Array | null,
): EffectsRow[] {
    const query = search.trim().toLocaleLowerCase();
    const rows: EffectsRow[] = [];
    for (const entry of entries) {
        if (query && !entry.name.toLocaleLowerCase().includes(query)) continue;
        if (source && sourceDirectory(entry.name) !== source) continue;
        rows.push({ kind: "bank", entry });
        if (entry.name !== openBank || !shape) continue;
        for (let bank = 0; bank < shape.length; bank++) {
            for (let request = 0; request < shape[bank]!; request++)
                rows.push({ kind: "cue", entry, bank, request });
        }
    }
    return rows;
}

export function eventFrames(info: SeRequestInfo, exact: boolean): number {
    return exact ? info.exactFrames : info.consoleFrames;
}

export function sourceEndFrames(info: SeRequestInfo, exact: boolean): number {
    return exact ? info.sourceEndExactFrame : info.sourceEndConsoleFrame;
}

export function loopFrames(info: SeRequestInfo, exact: boolean): {
    start: number;
    end: number;
    cycle: number;
} | null {
    if (!info.loop) return null;
    return exact
        ? {
            start: info.loop.startExactFrame,
            end: info.loop.endExactFrame,
            cycle: info.loop.cycleExactFrames,
        }
        : {
            start: info.loop.startConsoleFrame,
            end: info.loop.endConsoleFrame,
            cycle: info.loop.cycleConsoleFrames,
        };
}

export function displayFrame(
    frame: number,
    info: SeRequestInfo | null,
    exact: boolean,
    loopEnabled: boolean,
): number {
    if (info?.loop?.count !== 0 || !loopEnabled) return frame;
    const loop = loopFrames(info, exact);
    if (!loop || frame <= loop.end) return frame;
    const cycle = Math.max(100, loop.cycle);
    return loop.start + (frame - loop.start) % cycle;
}

export function noteCounts(info: SeRequestInfo): { starts: number; stops: number } {
    let starts = 0;
    let stops = 0;
    for (const event of info.events) {
        if (event.kind === "note") starts++;
        else if (event.kind === "off") stops++;
    }
    return { starts, stops };
}

export function stopTargets(info: SeRequestInfo): string {
    const targets = new Set<string>();
    for (const event of info.events) {
        if (event.kind === "off")
            targets.add(`program ${event.program}, key ${event.key}`);
    }
    return [...targets].join("; ");
}

export function isStopOnly(info: SeRequestInfo): boolean {
    const { starts, stops } = noteCounts(info);
    return starts === 0 && stops > 0 && info.controls === 0 && !info.loop;
}

export function hasLingeringSource(info: SeRequestInfo, exact: boolean): boolean {
    return info.loopingVoices > 0
        && sourceEndFrames(info, exact) > eventFrames(info, exact) + RATE / 10;
}

export function formatSeTime(frames: number): string {
    const seconds = Math.max(0, frames) / RATE;
    if (seconds < 3600) {
        const minutes = Math.floor(seconds / 60);
        const remainder = seconds - minutes * 60;
        return `${minutes}:${remainder < 10 ? "0" : ""}${remainder.toFixed(1)}`;
    }
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const remainder = seconds % 60;
    return `${hours}:${minutes.toString().padStart(2, "0")}:`
        + `${remainder < 10 ? "0" : ""}${remainder.toFixed(1)}`;
}

export function durationLabel(info: SeRequestInfo, exact: boolean): string {
    const { stops } = noteCounts(info);
    if (isStopOnly(info)) return stops === 1 ? "voice stop" : `${stops} voice stops`;
    const frames = eventFrames(info, exact);
    const seconds = frames / RATE;
    const time = seconds < 10 ? `${seconds.toFixed(1)}s` : formatSeTime(frames);
    if (info.loop?.count === 0) return `stream ∞ · ${time} cycle`;
    if (info.sustained) return `source loop ∞ · ${time} events`;
    if (hasLingeringSource(info, exact)) return `source loop · ${time} events`;
    return info.loop ? `${time} events · repeat ×${info.loop.count}` : `${time} events`;
}

export function infoLengthLabel(
    info: SeRequestInfo | null,
    exact: boolean,
    loopEnabled: boolean,
    knownFrames: number | null,
    knownEstimated: boolean,
    measuring: boolean,
    measureError: string | null,
): string {
    if (!info) return "—";
    if (isStopOnly(info)) return "voice-stop command";
    if (info.loop?.count === 0 && loopEnabled) {
        const loop = loopFrames(info, exact);
        return loop ? `∞ · ${formatSeTime(loop.cycle)} stream cycle` : "∞ · stream cycle";
    }
    if (info.sustained) return "∞ · non-decaying source";
    if (hasLingeringSource(info, exact))
        return `${formatSeTime(eventFrames(info, exact))} event track · source loop`;
    if (knownFrames !== null)
        return `${knownEstimated ? "≈" : ""}${formatSeTime(knownFrames)} audio`;
    if (measuring) return "measuring audio…";
    if (measureError)
        return `${formatSeTime(eventFrames(info, exact))} events · audio unavailable`;
    return `${formatSeTime(eventFrames(info, exact))} events`;
}

export function seekDomain(
    info: SeRequestInfo | null,
    exact: boolean,
    loopEnabled: boolean,
    knownFrames: number | null,
): number {
    if (!info) return RATE / 4;
    if (info.loop?.count === 0 && loopEnabled)
        return Math.max(100, loopFrames(info, exact)?.end ?? eventFrames(info, exact));
    if (hasLingeringSource(info, exact))
        return Math.max(RATE / 4, eventFrames(info, exact));
    return knownFrames ?? Math.max(eventFrames(info, exact), sourceEndFrames(info, exact));
}

export function engineConfig(
    volume: number,
    revDepth: number,
    exact: boolean,
    gaussian: boolean,
    loopEnabled: boolean,
    info: SeRequestInfo | null,
): EngineConfig {
    return {
        songvol: volume,
        revDepth,
        exact,
        gaussian,
        loop: info?.loop?.count === 0 && loopEnabled ? LOOP_FOREVER : 0,
        cueOn: false,
        cueScale: 1,
        duckDemo: false,
        duckPhone: false,
    };
}

export function cloneMeasureFiles(assets: SeMeasureFiles): SeMeasureFiles {
    return {
        hd: assets.hd.slice(),
        bd: assets.bd.slice(),
        irx: assets.irx?.slice() ?? null,
        libsd: assets.libsd?.slice() ?? null,
    };
}

export function isNeedsExportCap(info: SeRequestInfo | null, exact: boolean): boolean {
    return !!info && (info.sustained || sourceEndFrames(info, exact) > SE_SEEK_LIMIT);
}

export function exportSeconds(
    mode: "once" | 10 | 30 | 60,
    info: SeRequestInfo,
    exact: boolean,
    knownFrames: number | null,
): { seconds: number; looping: boolean; suffix: string } {
    const authoredLoop = info.loop?.count === 0;
    const needsCap = isNeedsExportCap(info, exact);
    const looping = authoredLoop && mode !== "once";
    const fullFrames = Math.max(
        knownFrames ?? 0,
        eventFrames(info, exact),
        sourceEndFrames(info, exact),
    );
    const seconds = typeof mode === "number"
        ? mode
        : needsCap
            ? 60
            : Math.max(10, Math.ceil(fullFrames / RATE) + 1);
    const suffix = looping ? `loop${seconds}s` : needsCap ? `${seconds}s` : "once";
    return { seconds, looping, suffix };
}

export function currentSnapshotFrame(snapshot: Snapshot | null): number {
    return snapshot?.pos ?? 0;
}

export function eventCountLabel(info: SeRequestInfo, exact: boolean): string {
    const { starts, stops } = noteCounts(info);
    const track = `${starts} start${starts === 1 ? "" : "s"} · `
        + `${stops} stop${stops === 1 ? "" : "s"} · `
        + `${info.controls} control${info.controls === 1 ? "" : "s"}`;
    if (!info.loop) return `${track} · ${formatSeTime(eventFrames(info, exact))} event track`;
    const cycle = loopFrames(info, exact)!.cycle;
    const jump = info.loop.count === 0 ? "infinite jump" : `jump ×${info.loop.count}`;
    return `${track} · ${jump} ${formatSeTime(cycle)} cycle`;
}

export function sourceStatusLabel(
    info: SeRequestInfo,
    exact: boolean,
): string {
    if (isStopOnly(info))
        return `voice-stop request: stops matching live ${stopTargets(info)}; starts no audio source by itself`;
    if (info.sustained)
        return `${info.sustainedVoices} non-decaying loop/noise voice${info.sustainedVoices === 1 ? "" : "s"} remain after the event track`;
    const sourceEnd = sourceEndFrames(info, exact);
    if (info.loopingVoices && sourceEnd > eventFrames(info, exact)) {
        return `${info.loopingVoices} loop/noise source voice${info.loopingVoices === 1 ? " remains" : "s remain"} after events; envelope endpoint ≈${formatSeTime(sourceEnd)}`;
    }
    if (info.activeVoices)
        return `${info.activeVoices} note${info.activeVoices === 1 ? " has" : "s have"} no explicit note-off; waveform/envelope lifetime ends the source`;
    return "all started notes receive an explicit note-off";
}

export function rowSearchKey(row: EffectsRow): string {
    return row.kind === "bank"
        ? row.entry.name
        : `${row.entry.name}:${row.bank}:${row.request}`;
}

export function isSeRequestEvent(event: SeBytecodeEvent): boolean {
    return event.kind === "note" || event.kind === "off";
}
