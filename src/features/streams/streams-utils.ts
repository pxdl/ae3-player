import { groupStreams, type StreamCatalog, type StreamEntry } from "../../core/audio/streams.ts";

export type StreamRow =
    | {
        readonly kind: "section";
        readonly id: string;
        readonly label: string;
        readonly count: number;
        readonly expanded: boolean;
    }
    | {
        readonly kind: "group";
        readonly id: string;
        readonly label: string;
        readonly count: number;
        readonly duration: number;
        readonly expanded: boolean;
    }
    | {
        readonly kind: "entry";
        readonly entry: StreamEntry;
    };

export function streamSource(name: string): string {
    const slash = name.lastIndexOf("/");
    return slash < 0 ? "" : name.slice(0, slash);
}

export function streamDuration(entry: StreamEntry): number {
    return entry.sectors * (2048 / entry.channels / 16 * 28) / entry.rate;
}

export function formatStreamSeconds(value: number): string {
    const seconds = Math.max(0, value);
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds - minutes * 60;
    return `${minutes}:${remainder < 10 ? "0" : ""}${remainder.toFixed(1)}`;
}

export function streamLabel(name: string, multipleSources: boolean): string {
    const slash = name.lastIndexOf("/");
    const basename = name.slice(slash + 1).replace(/\.x$/i, "");
    return multipleSources
        ? `${basename} · ${name.slice(0, slash)}`
        : basename;
}

export function streamExportName(name: string, multipleSources: boolean): string {
    return multipleSources
        ? encodeURIComponent(name)
        : name.slice(name.lastIndexOf("/") + 1);
}

export function initialStreamFolds(catalog: StreamCatalog): Set<string> {
    const { music, voice } = groupStreams(catalog.entries);
    const folded = new Set<string>();
    for (const [section, groups] of [["MUSIC", music], ["VOICE", voice]] as const)
        for (const group of groups) folded.add(`${section}/${group.key}`);
    return folded;
}

export function buildStreamRows(
    catalog: StreamCatalog | null,
    source: string,
    query: string,
    folded: ReadonlySet<string>,
): StreamRow[] {
    if (!catalog) return [];
    const normalizedQuery = query.toLowerCase();
    const entries = catalog.entries.filter(entry =>
        (!source || streamSource(entry.name) === source)
        && (!normalizedQuery || entry.name.toLowerCase().includes(normalizedQuery))
    );
    const { music, voice } = groupStreams(entries);
    const result: StreamRow[] = [];
    for (const [section, groups] of [["MUSIC", music], ["VOICE", voice]] as const) {
        const count = groups.reduce((total, group) => total + group.entries.length, 0);
        if (normalizedQuery && count === 0) continue;
        const sectionExpanded = normalizedQuery.length > 0 || !folded.has(section);
        result.push({
            kind: "section",
            id: section,
            label: section,
            count,
            expanded: sectionExpanded,
        });
        if (!sectionExpanded) continue;
        for (const group of groups) {
            const groupId = `${section}/${group.key}`;
            const groupExpanded = normalizedQuery.length > 0 || !folded.has(groupId);
            result.push({
                kind: "group",
                id: groupId,
                label: group.key,
                count: group.entries.length,
                duration: group.entries.reduce((total, entry) =>
                    total + streamDuration(entry), 0),
                expanded: groupExpanded,
            });
            if (groupExpanded)
                for (const entry of group.entries)
                    result.push({ kind: "entry", entry });
        }
    }
    return result;
}

export function streamRowId(row: StreamRow): string {
    return row.kind === "entry" ? `stream:${row.entry.name}` : `stream-fold:${row.id}`;
}
