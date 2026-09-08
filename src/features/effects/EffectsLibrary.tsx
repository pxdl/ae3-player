import { useId } from "react";
import type { ReactElement } from "react";
import { AssetRow } from "../../shared/ui/AssetRow.tsx";
import { SearchField } from "../../shared/ui/SearchField.tsx";
import type { EffectsContextValue } from "./effects-context.ts";
import { effectLabel, rowKey, type EffectsRow } from "./effects-domain.ts";
import { useEffects } from "./use-effects.ts";
import styles from "./EffectsLibrary.module.css";

function bankSize(bytes: number): string {
    return bytes < 104857.6
        ? `${(bytes / 1024).toFixed(0)} KB`
        : `${(bytes / 1048576).toFixed(1)} MB`;
}

function rowDescription(row: EffectsRow, effects: EffectsContextValue): string {
    if (row.kind === "bank") {
        const shape = row.entry.name === effects.openBank ? effects.shape : null;
        return shape
            ? `${shape.reduce((total, value) => total + value, 0)} requests`
            : bankSize(row.entry.bytes);
    }
    const info = effects.currentInfo(row);
    if (!info) return "Sequence request";
    if (info.loop?.count === 0) return "Infinite stream";
    if (info.sustained) return "Sustained source";
    return `${info.exactFrames} frames`;
}

export function EffectsLibrary(): ReactElement {
    const effects = useEffects();
    const sourceId = `effects-source-${useId().replace(/:/g, "")}`;
    const selectedKey = effects.selectedRow ? rowKey(effects.selectedRow) : null;
    const multipleSources = effects.sources.length > 1;
    return (
        <section className={styles.library} aria-label="Effects library">
            <div className={styles.heading}>
                <span>SEQUENCED EFFECTS</span>
                <strong>{effects.catalog?.entries.length ?? 0}</strong>
            </div>
            <SearchField
                label="Search Effects"
                value={effects.search}
                onValueChange={effects.setSearch}
                placeholder="Bank path"
                disabled={effects.catalog === null}
            />
            {multipleSources && (
                <div className={styles.filter}>
                    <label htmlFor={sourceId}>Source</label>
                    <select
                        id={sourceId}
                        value={effects.sourceFilter}
                        disabled={effects.catalog === null}
                        onChange={event => effects.setSourceFilter(event.currentTarget.value)}
                    >
                        <option value="">All sources</option>
                        {effects.sources.map(source => <option key={source} value={source}>{source}</option>)}
                    </select>
                </div>
            )}
            {effects.catalog === null ? (
                <p className={styles.empty}>Open the Effects tab to scan sound-effect banks.</p>
            ) : effects.rows.length === 0 ? (
                <p className={styles.empty}>No Effects banks match these filters.</p>
            ) : (
                <ul className={styles.rows} aria-label="Effects assets">
                    {effects.rows.map((row, index) => {
                        const key = rowKey(row);
                        const selected = key === selectedKey
                            || (selectedKey === null && index === effects.selectedIndex);
                        const expanded = row.kind === "bank" && row.entry.name === effects.openBank;
                        const playing = row.kind === "cue"
                            && effects.playingRow !== null
                            && rowKey(row) === rowKey(effects.playingRow);
                        return (
                            <AssetRow
                                key={key}
                                highlighted={selected}
                                playing={playing}
                                expanded={row.kind === "bank" ? expanded : undefined}
                                busy={selected && effects.loading}
                                onClick={() => effects.selectRow(index, true)}
                                id={`effects-row-${index}`}
                            >
                                <span className={row.kind === "cue" ? styles.cue : styles.bank}>
                                    <strong>
                                        {row.kind === "bank"
                                            ? `${expanded ? "▾" : "▸"} ${effectLabel(row.entry.name, multipleSources)}`
                                            : `${row.bank}:${row.request}`}
                                    </strong>
                                    <small title={row.entry.name}>
                                        {row.kind === "bank" ? row.entry.name : rowDescription(row, effects)}
                                    </small>
                                </span>
                            </AssetRow>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
