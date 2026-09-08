import { useMemo, useState, type ReactElement } from "react";
import { AssetRow } from "../../shared/ui/AssetRow.tsx";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { SearchField } from "../../shared/ui/SearchField.tsx";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import type { ModelAssetKind } from "../../vendor/extract/index.ts";
import { MODEL_KIND_LABEL } from "./models-context.ts";
import { useModels } from "./use-models.ts";
import styles from "./Models.module.css";

const LIST_PAGE = 300;
const FILTER_KINDS = ["all", "model", "animation", "collision"] as const;
type FilterKind = typeof FILTER_KINDS[number];

export function ModelsLibrary(): ReactElement {
    const {
        active,
        catalog,
        assets,
        selected,
        busy,
        needsSource,
        attachIso,
        extractCatalog,
        selectAsset,
    } = useModels();
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState<FilterKind>("all");
    const [visible, setVisible] = useState(LIST_PAGE);

    const filtered = useMemo(() => {
        const normalized = query.trim().toLowerCase();
        return assets.filter(asset =>
            (kind === "all" || asset.kind === kind)
            && (!normalized || `${asset.fileName} ${asset.sourcePath} ${asset.attrs}`
                .toLowerCase().includes(normalized)));
    }, [assets, kind, query]);

    const updateQuery = (value: string): void => {
        setQuery(value);
        setVisible(LIST_PAGE);
    };

    const updateKind = (value: FilterKind): void => {
        setKind(value);
        setVisible(LIST_PAGE);
    };

    useWorkspaceShortcuts(active && catalog !== null, event => {
        if (filtered.length === 0) return;
        const current = selected ? filtered.findIndex(asset => asset.id === selected.id) : -1;
        if (event.key === "ArrowDown") {
            event.preventDefault();
            void selectAsset(filtered[Math.min(filtered.length - 1, current + 1)]!);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            void selectAsset(filtered[Math.max(0, current < 0 ? 0 : current - 1)]!);
        }
    });

    if (!catalog) {
        return (
            <SourceSetup
                title="3D catalog"
                text={needsSource
                    ? "Reconnect the same ISO to build and browse the 3D catalog."
                    : "Build the catalog to browse models, animations, and collision meshes."}
                needsSource={needsSource}
                busy={busy}
                onFile={file => void attachIso(file)}
                action={!needsSource
                    ? { label: "Build 3D catalog", onClick: extractCatalog, disabled: busy }
                    : undefined}
            />
        );
    }

    return (
        <section className={styles.library} aria-labelledby="models-library-heading">
            <h2 className={styles.heading} id="models-library-heading">3D assets</h2>
            {needsSource && (
                <SourceSetup
                    title="Reconnect the model source"
                    text="Reconnect the same ISO to load uncached model assets and build missing packages."
                    needsSource
                    busy={busy}
                    onFile={file => void attachIso(file)}
                />
            )}
            <SearchField
                label="Search models"
                value={query}
                onValueChange={updateQuery}
                placeholder="Filename, source, or attributes"
                disabled={busy}
            />
            <label className={styles.filterLabel}>
                Kind
                <select
                    className={styles.select}
                    value={kind}
                    disabled={busy}
                    onChange={event => updateKind(event.currentTarget.value as FilterKind)}
                >
                    {FILTER_KINDS.map(value => (
                        <option key={value} value={value}>
                            {value === "all" ? "All kinds" : MODEL_KIND_LABEL[value as ModelAssetKind]}
                        </option>
                    ))}
                </select>
            </label>
            <p className={styles.subtle} aria-live="polite">
                {filtered.length.toLocaleString()} assets
                {visible < filtered.length ? ` · showing ${Math.min(visible, filtered.length).toLocaleString()}` : ""}
            </p>
            {filtered.length === 0 ? (
                <EmptyState
                    title="No matching assets"
                    text={query || kind !== "all" ? "Clear filters to browse the complete catalog." : "This disc has no cataloged 3D assets."}
                    action={query || kind !== "all"
                        ? {
                            label: "Clear filters",
                            onClick: () => {
                                setQuery("");
                                setKind("all");
                                setVisible(LIST_PAGE);
                            },
                        }
                        : undefined}
                />
            ) : (
                <ul
                    className={styles.list}
                    aria-label="3D assets"
                    onScroll={event => {
                        const list = event.currentTarget;
                        if (list.scrollTop + list.clientHeight >= list.scrollHeight - 160
                            && visible < filtered.length) setVisible(value => value + LIST_PAGE);
                    }}
                >
                    {filtered.slice(0, visible).map(asset => (
                        <AssetRow
                            key={asset.id}
                            highlighted={selected?.id === asset.id}
                            busy={busy && selected?.id === asset.id}
                            onClick={() => void selectAsset(asset)}
                        >
                            <span className={styles.kind}>{MODEL_KIND_LABEL[asset.kind]}</span>
                            <span>
                                <strong className={styles.assetName}>{asset.fileName.replace(/\.(?:i3d|i3m|i3c)$/i, "")}</strong>
                                <small className={styles.assetSource}>{asset.sourcePath}</small>
                            </span>
                        </AssetRow>
                    ))}
                </ul>
            )}
        </section>
    );
}
