import { useRef } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import { AssetRow } from "../../shared/ui/AssetRow.tsx";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { SearchField } from "../../shared/ui/SearchField.tsx";
import { useStreams } from "./use-streams.ts";
import {
    formatStreamSeconds,
    streamDuration,
    streamLabel,
    streamRowId,
    type StreamRow,
} from "./streams-utils.ts";
import styles from "./StreamsLibrary.module.css";

export function StreamsLibrary(): ReactElement {
    const listRef = useRef<HTMLUListElement | null>(null);
    const streams = useStreams();

    const focusSelectedRow = (): void => {
        const selected = listRef.current?.querySelector<HTMLButtonElement>(
            "button[aria-current=\"true\"]",
        );
        selected?.focus();
        selected?.scrollIntoView?.({ block: "nearest" });
    };

    const handleRowKeyDown = (
        index: number,
        event: KeyboardEvent<HTMLButtonElement>,
    ): void => {
        streams.handleRowKeyDown(index, event);
        if (event.defaultPrevented)
            window.setTimeout(focusSelectedRow, 0);
    };

    const activateRow = (row: StreamRow, index: number): void => {
        streams.selectRow(index);
        if (row.kind === "entry") streams.loadEntry(row.entry, true);
        else streams.toggleFold(row.id);
    };

    return (
        <aside className={styles.library} aria-label="Stream library">
            <div className={styles.filters}>
                <SearchField
                    label="Search streams"
                    value={streams.search}
                    onValueChange={streams.setSearch}
                    placeholder="Search full source paths"
                    disabled={!streams.catalog}
                />
                {streams.multipleSources && (
                    <div className={styles.sourceField}>
                        <label htmlFor="streams-source">Source</label>
                        <select
                            id="streams-source"
                            value={streams.source}
                            onChange={event => streams.setSource(event.currentTarget.value)}
                            disabled={!streams.catalog}
                        >
                            <option value="">All sources</option>
                            {streams.sources.map(value => (
                                <option key={value} value={value}>{value}</option>
                            ))}
                        </select>
                    </div>
                )}
            </div>
            <div className={styles.summary} aria-live="polite">
                {streams.catalog
                    ? `${streams.rows.filter(row => row.kind === "entry").length} visible streams`
                    : "Stream catalog not loaded"}
            </div>
            {streams.catalog && streams.rows.filter(row => row.kind === "entry").length === 0
                    && (streams.search || streams.source) ? (
                <EmptyState
                    title="No matching streams"
                    text="Try a different path or clear the filters."
                    action={{
                        label: "Clear filters",
                        onClick: () => {
                            streams.setSearch("");
                            streams.setSource("");
                        },
                    }}
                />
            ) : (
                <ul ref={listRef} className={styles.list} aria-label="Streams">
                {streams.rows.map((row, index) => {
                    const id = streamRowId(row);
                    const selected = index === streams.selectedIndex;
                    if (row.kind === "entry") {
                        const playing = row.entry.name === streams.loadedName;
                        return (
                            <AssetRow
                                key={id}
                                id={id}
                                highlighted={selected}
                                playing={playing}
                                onClick={() => activateRow(row, index)}
                                onKeyDown={event => handleRowKeyDown(index, event)}
                            >
                                <span className={styles.entryCopy}>
                                    <span className={styles.entryLabel}>
                                        {streamLabel(row.entry.name, streams.multipleSources)}
                                    </span>
                                    <small className={styles.canonicalPath}>{row.entry.name}</small>
                                </span>
                                <span className={styles.duration}>
                                    {formatStreamSeconds(streamDuration(row.entry))}
                                </span>
                            </AssetRow>
                        );
                    }
                    return (
                        <AssetRow
                            key={id}
                            id={id}
                            highlighted={selected}
                            expanded={row.expanded}
                            onClick={() => activateRow(row, index)}
                            onKeyDown={event => handleRowKeyDown(index, event)}
                        >
                            <span className={row.kind === "section" ? styles.section : styles.group}>
                                <span aria-hidden="true">{row.expanded ? "▾" : "▸"}</span>
                                <span>{row.label}</span>
                                <span className={styles.count}>({row.count})</span>
                            </span>
                            {row.kind === "group" && (
                                <span className={styles.duration}>
                                    {formatStreamSeconds(row.duration)}
                                </span>
                            )}
                        </AssetRow>
                    );
                })}
            </ul>
            )}
        </aside>
    );
}
