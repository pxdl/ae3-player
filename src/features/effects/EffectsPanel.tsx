import type { ReactElement, ReactNode } from "react";
import type { SeBytecodeEvent, SeRequestInfo } from "../../core/audio/se.ts";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { MetadataSection } from "../../shared/ui/MetadataSection.tsx";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import type { EffectsRow } from "./effects-domain.ts";
import { effectLabel, formatSeTime, rowKey } from "./effects-domain.ts";
import { EffectControls } from "./EffectControls.tsx";
import { EffectExports } from "./EffectExports.tsx";
import { EffectVisualizers } from "./EffectVisualizers.tsx";
import { useEffects } from "./use-effects.ts";
import styles from "./EffectsPanel.module.css";

function eventText(event: SeBytecodeEvent): string {
    if (event.kind === "note") {
        const source = event.source ? ` ${event.source}` : "";
        return `${event.tick} · note ${event.key ?? "?"} velocity ${event.velocity ?? "?"}${source}`;
    }
    if (event.kind === "off") return `${event.tick} · stop program ${event.program ?? "?"}, key ${event.key ?? "?"}`;
    const args = event.args?.join(", ") ?? "";
    return `${event.tick} · ${event.kind} B0 ${(event.command ?? 0).toString(16).padStart(2, "0")} (${args})`;
}

function inspectorContent(row: EffectsRow | null, info: SeRequestInfo | null, multipleSources: boolean): ReactNode {
    if (!row) return <p className={styles.emptyInspector}>Select a bank or request to inspect its sequence metadata.</p>;
    if (row.kind === "bank") {
        return (
            <MetadataSection
                title="Bank"
                rows={[
                    ["Name", <code key="name">{effectLabel(row.entry.name, multipleSources)}</code>],
                    ["Source path", <code key="path">{row.entry.name}</code>],
                    ["Header", <code key="hd">{row.entry.hd}</code>],
                    ["Body", <code key="bd">{row.entry.bd}</code>],
                    ["Size", `${row.entry.bytes.toLocaleString()} bytes`],
                ]}
            />
        );
    }
    if (!info) {
        return (
            <MetadataSection
                title="Request"
                rows={[
                    ["Bank", row.bank],
                    ["Request", row.request],
                    ["Status", "Sequence metadata is not loaded"],
                ]}
            />
        );
    }
    return (
        <>
            <MetadataSection
                title="Request"
                rows={[
                    ["Bank", row.bank],
                    ["Request", row.request],
                    ["Exact duration", `${formatSeTime(info.exactFrames)} (${info.exactFrames} frames)`],
                    ["Console duration", `${formatSeTime(info.consoleFrames)} (${info.consoleFrames} frames)`],
                    ["Starts", info.notes],
                    ["Controls", info.controls],
                    ["Active voices", info.activeVoices],
                    ["Looping voices", info.loopingVoices],
                    ["Sustained voices", info.sustainedVoices],
                    ["Source endpoint", `${formatSeTime(info.sourceEndExactFrame)} exact / ${formatSeTime(info.sourceEndConsoleFrame)} console`],
                ]}
            />
            <details className={styles.eventsDetails}>
                <summary>Bytecode events ({info.events.length})</summary>
                <ol>
                    {info.events.map((event, index) => <li key={`${event.tick}-${event.offset}-${index}`}><code>{eventText(event)}</code></li>)}
                </ol>
            </details>
        </>
    );
}

export function EffectsPanel(): ReactElement {
    const effects = useEffects();
    useWorkspaceShortcuts(effects.active, event => {
        if (effects.rows.length === 0) return;
        const index = effects.selectedIndex < 0 ? 0 : effects.selectedIndex;
        const row = effects.rows[index];
        if (!row) return;
        switch (event.key) {
        case "ArrowUp":
            effects.selectRow(Math.max(0, index - 1), false);
            event.preventDefault();
            break;
        case "ArrowDown":
            effects.selectRow(Math.min(effects.rows.length - 1, index + 1), false);
            event.preventDefault();
            break;
        case "ArrowRight":
            if (row.kind === "bank" && row.entry.name !== effects.openBank) {
                effects.selectRow(index, false);
                event.preventDefault();
            }
            break;
        case "ArrowLeft": {
            if (row.kind === "cue") {
                for (let i = index - 1; i >= 0; i--) {
                    if (effects.rows[i]?.kind === "bank") {
                        effects.selectRow(i, false);
                        event.preventDefault();
                        break;
                    }
                }
            } else if (row.entry.name === effects.openBank) {
                effects.selectRow(index, false);
                event.preventDefault();
            }
            break;
        }
        case "Enter":
            effects.selectRow(index, true);
            event.preventDefault();
            break;
        case " ":
            effects.togglePlay();
            event.preventDefault();
            break;
        case "-":
            effects.setVolume(effects.config.volume - 1);
            event.preventDefault();
            break;
        case "=":
            effects.setVolume(effects.config.volume + 1);
            event.preventDefault();
            break;
        case "l":
        case "L":
            effects.toggleLoop();
            event.preventDefault();
            break;
        case "t":
        case "T":
            effects.toggleExact();
            event.preventDefault();
            break;
        case "g":
        case "G":
            effects.toggleKernel();
            event.preventDefault();
            break;
        case "r":
        case "R":
            effects.toggleReverb();
            event.preventDefault();
            break;
        case "e":
        case "E":
            effects.exportCue("once");
            event.preventDefault();
            break;
        case "x":
        case "X":
            effects.exportBank();
            event.preventDefault();
            break;
        default:
            break;
        }
    });

    const info = effects.playingInfo ?? effects.currentInfo(effects.selectedRow);
    const hasFilters = effects.search.length > 0 || effects.sourceFilter.length > 0;
    return (
        <section className={styles.panel} aria-labelledby="effects-title">
            <header className={styles.header}>
                <div>
                    <span className={styles.kicker}>Sound / sequence banks</span>
                    <h2 id="effects-title">Effects</h2>
                </div>
                <EffectExports />
            </header>
            {effects.catalog === null ? (
                <SourceSetup
                    title="Sequenced sound effects"
                    text="Browse requests built from shared PS-ADPCM waveforms, positional programs, and the game's 480 Hz seseq bytecode. Banks stay in this browser's private storage."
                    needsSource={effects.needsSource}
                    busy={effects.loading || effects.extracting}
                    onFile={effects.attachIso}
                    action={!effects.needsSource ? {
                        label: effects.catalogPhase === "error" ? "Retry scan" : "Scan Effects archive",
                        onClick: effects.extract,
                        disabled: effects.extracting,
                    } : undefined}
                />
            ) : effects.rows.length === 0 ? (
                <EmptyState
                    title={hasFilters ? "No matching Effects banks" : "No Effects banks found"}
                    text={hasFilters ? "Clear the filters to browse every source-qualified bank." : "This disc has no paired sound-effect banks."}
                    action={hasFilters ? {
                        label: "Clear filters",
                        onClick: () => {
                            effects.setSearch("");
                            effects.setSourceFilter("");
                        },
                    } : undefined}
                />
            ) : (
                <>
                    <EffectControls />
                    <div className={styles.workspace}>
                        <EffectVisualizers />
                        <aside className={styles.inspector} aria-label="Selected Effects metadata">
                            {inspectorContent(effects.selectedRow, info, effects.sources.length > 1)}
                        </aside>
                    </div>
                </>
            )}
            {effects.catalog && effects.selectedRow && effects.selectedRow.kind === "bank" && effects.openBank === null && (
                <p className={styles.hint}>Press Enter or click a bank to expand its requests.</p>
            )}
            {effects.catalog && effects.selectedRow && effects.selectedRow.kind === "cue" && (
                <p className={styles.identity} title={effects.selectedRow.entry.name}>
                    Selected: <code>{rowKey(effects.selectedRow)}</code>
                </p>
            )}
        </section>
    );
}
