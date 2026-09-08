import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import {
    sortImageEntries,
    type ImageEntry,
} from "../../core/images/images.ts";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import { ImageFilters } from "./ImageFilters.tsx";
import { IMAGE_ROLE_LABELS } from "./image-labels.ts";
import { buildImageTree, type ImageTreeNode } from "./image-tree.ts";
import { useImageWindow } from "./use-image-window.ts";
import { useImages } from "./use-images.ts";
import type { ImageViewMode } from "./image-window.ts";
import styles from "./ImagesLibrary.module.css";


const TREE_PAGE_SIZE = 200;

function imageTitle(entry: ImageEntry): string {
    return entry.texture.fileName.replace(/\.tm2$/iu, "")
        + (entry.texture.pictures.length > 1 ? ` · ${entry.pictureIndex + 1}` : "");
}

interface ImageRowProps {
    readonly entry: ImageEntry;
    readonly mode: Exclude<ImageViewMode, "tree"> | "tree";
    readonly index: number;
    readonly total: number;
    readonly onSelect: (entry: ImageEntry) => void;
    readonly onMove: (index: number, delta: number) => void;
}

function ImageRow({ entry, mode, index, total, onSelect, onMove }: ImageRowProps): ReactElement {
    const { selected } = useImages();
    const selectedRow = selected?.id === entry.id;
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown"
                || event.key === "ArrowLeft" || event.key === "ArrowRight") {
            const delta = event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1;
            event.preventDefault();
            onMove(index, delta);
        }
    };
    return (
        <li className={`${styles.row} ${selectedRow ? styles.selected : ""}`}
            data-image-row="true" aria-posinset={index + 1} aria-setsize={total}>
            <button
                id={`image-entry-${entry.id}`}
                type="button"
                data-image-id={entry.id}
                data-asset-row="true"
                aria-current={selectedRow ? "true" : undefined}
                aria-label={`${imageTitle(entry)} · ${entry.texture.sourcePath}`}
                title={`${entry.texture.sourcePath} · ${entry.width}×${entry.height}`}
                onClick={() => onSelect(entry)}
                onKeyDown={onKeyDown}
            >
                {mode === "grid" && (
                    <canvas
                        className={styles.thumbnail}
                        data-image-thumbnail={entry.id}
                        width={1}
                        height={1}
                        aria-hidden="true"
                    />
                )}
                <span className={styles.copy}>
                    <strong>{imageTitle(entry)}</strong>
                    <small>
                        {mode === "grid"
                            ? `${IMAGE_ROLE_LABELS[entry.texture.role]} · ${entry.width}×${entry.height}`
                            : mode === "tree"
                                ? `${entry.width}×${entry.height}`
                                : entry.texture.sourcePath}
                    </small>
                </span>
                {mode !== "grid" && (
                    <span className={styles.meta}>
                        <span>{IMAGE_ROLE_LABELS[entry.texture.role]}</span>
                        <span>{entry.width}×{entry.height}</span>
                    </span>
                )}
            </button>
        </li>
    );
}

interface TreeFolderProps {
    readonly node: ImageTreeNode;
    readonly path: string;
    readonly sort: "asc" | "desc";
    readonly onSelect: (entry: ImageEntry) => void;
    readonly onMove: (index: number, delta: number) => void;
    readonly rows: readonly ImageEntry[];
}
function nodeContainsId(node: ImageTreeNode, id: string): boolean {
    if (node.entries.some(entry => entry.id === id)) return true;
    for (const child of node.children.values()) {
        if (nodeContainsId(child, id)) return true;
    }
    return false;
}


function TreeFolder({ node, path, sort, onSelect, onMove, rows }: TreeFolderProps): ReactElement {
    const { selected } = useImages();
    const [open, setOpen] = useState(false);
    const selectedOpen = selected !== null && nodeContainsId(node, selected.id);
    const [visibleEntries, setVisibleEntries] = useState(TREE_PAGE_SIZE);
    const children = useMemo(() => [...node.children.values()].sort((left, right) =>
        (sort === "asc" ? 1 : -1) * left.name.localeCompare(right.name, undefined, {
            numeric: true,
            sensitivity: "base",
        })), [node.children, sort]);
    const entries = useMemo(() => sortImageEntries(node.entries, sort), [node.entries, sort]);
    return (
        <li className={styles.folder}>
            <details open={open || selectedOpen} onToggle={event => setOpen(event.currentTarget.open)}>
                <summary>
                    <span>{node.name || "Disc images"}</span>
                    <small>{node.count.toLocaleString()}</small>
                </summary>
                {(open || selectedOpen) && (
                    <ul className={styles.treeChildren}>
                        {children.map(child => (
                            <TreeFolder
                                key={`${path}/${child.name}`}
                                node={child}
                                path={`${path}/${child.name}`}
                                sort={sort}
                                onSelect={onSelect}
                                onMove={onMove}
                                rows={rows}
                            />
                        ))}
                        {entries.slice(0, visibleEntries).map(entry => (
                            <ImageRow
                                key={entry.id}
                                entry={entry}
                                mode="tree"
                                index={rows.findIndex(row => row.id === entry.id)}
                                total={rows.length}
                                onSelect={onSelect}
                                onMove={onMove}
                            />
                        ))}
                        {visibleEntries < entries.length && (
                            <li>
                                <button
                                    className={styles.more}
                                    type="button"
                                    onClick={() => setVisibleEntries(count => Math.min(entries.length, count + TREE_PAGE_SIZE))}
                                >
                                    Show next {Math.min(TREE_PAGE_SIZE, entries.length - visibleEntries).toLocaleString()} entries
                                </button>
                            </li>
                        )}
                    </ul>
                )}
            </details>
        </li>
    );
}

export function ImagesLibrary(): ReactElement {
    const {
        active,
        allRows,
        catalog,
        rows,
        resources,
        session,
        sort,
        view,
        selectEntry,
        exportAll,
        exportSelected,
        setQuery,
        setRole,
        setWindowInfo,
    } = useImages();
    const listRef = useRef<HTMLUListElement>(null);
    const savedScrollTop = useRef(0);
    const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
    const { window, onScroll, measure, reveal } = useImageWindow({
        active,
        itemCount: rows.length,
        mode: view,
        listRef,
    });

    useEffect(() => {
        if (!active) {
            savedScrollTop.current = listRef.current?.scrollTop ?? savedScrollTop.current;
            resources.suspend();
            return;
        }
        if (listRef.current && view !== "tree") listRef.current.scrollTop = savedScrollTop.current;
        measure();
    }, [active, measure, resources, view]);

    useEffect(() => {
        if (view === "tree") return;
        if (listRef.current) listRef.current.scrollTop = 0;
    }, [rows, view]);

    useEffect(() => {
        const list = listRef.current;
        if (!active || !list || view !== "grid") return;
        const byId = new Map(allRows.map(entry => [entry.id, entry] as const));
        resources.observeThumbnails(list, byId, session, () => active, error => {
            console.warn("image thumbnail failed", error);
        });
    }, [active, allRows, resources, rows, session, view, window.end, window.start]);

    useEffect(() => {
        if (!pendingFocusId) return;
        const list = listRef.current;
        const button = [...(list?.querySelectorAll<HTMLButtonElement>("[data-image-id]") ?? [])]
            .find(candidate => candidate.dataset.imageId === pendingFocusId);
        if (button) {
            button.focus({ preventScroll: true });
            setPendingFocusId(null);
        }
    }, [pendingFocusId, window.end, window.start, view]);

    useEffect(() => {
        setWindowInfo(
            view === "tree" ? 0 : window.start,
            view === "tree" ? rows.length : window.end,
            view === "tree" ? rows.length : Math.max(0, window.end - window.start),
        );
    }, [rows.length, setWindowInfo, view, window.end, window.start]);

    const moveSelection = useCallback((index: number, delta: number): void => {
        if (rows.length === 0) return;
        const nextIndex = (index + delta + rows.length) % rows.length;
        const entry = rows[nextIndex];
        if (!entry) return;
        selectEntry(entry);
        if (view !== "tree") reveal(nextIndex);
        setPendingFocusId(entry.id);
    }, [reveal, rows, selectEntry, view]);

    useWorkspaceShortcuts(active, event => {
        if (event.key.toLowerCase() === "e") {
            event.preventDefault();
            void exportSelected("png");
        } else if (event.key.toLowerCase() === "x") {
            event.preventDefault();
            void exportSelected("tm2");
        } else if (event.key.toLowerCase() === "a") {
            event.preventDefault();
            void exportAll();
        }
    });
    const tree = useMemo(() => buildImageTree(rows), [rows]);
    const emptyText = rows.length === 0 && allRows.length > 0
        ? "No images match these filters."
        : "No TIM2 images found.";
    const listClass = `${styles.list} ${view === "grid" ? styles.grid : view === "list" ? styles.listView : styles.tree}`;
    return (
        <section className={styles.library} aria-labelledby="images-library-title">
            <h2 id="images-library-title" className="srOnly">Images</h2>
            <ImageFilters />
            <div className={styles.resultCount}>
                {rows.length > 0
                    ? view === "tree"
                        ? `${rows.length.toLocaleString()} assets · source hierarchy`
                        : `${(window.start + 1).toLocaleString()}–${window.end.toLocaleString()} of ${rows.length.toLocaleString()} assets`
                    : catalog ? emptyText : "Image catalog not loaded"}
            </div>
            {rows.length === 0 ? (
                <EmptyState
                    title={emptyText}
                    text={catalog ? "Try clearing a filter." : "Open the Images panel to load this catalog."}
                    action={allRows.length > 0 ? {
                        label: "Clear filters",
                        onClick: () => {
                            setQuery("");
                            setRole("all");
                        },
                    } : undefined}
                />
            ) : (
                <ul
                    ref={listRef}
                    className={listClass}
                    aria-label="Images and sprite sheets"
                    onScroll={onScroll}
                >
                    {view === "tree" ? (
                        <TreeFolder
                            node={tree}
                            path=""
                            sort={sort}
                            onSelect={selectEntry}
                            onMove={moveSelection}
                            rows={rows}
                        />
                    ) : (
                        <>
                            {window.topSpacer > 0 && (
                                <li className={styles.spacer} aria-hidden="true" style={{ height: window.topSpacer }} />
                            )}
                            {rows.slice(window.start, window.end).map((entry, offset) => (
                                <ImageRow
                                    key={entry.id}
                                    entry={entry}
                                    mode={view}
                                    index={window.start + offset}
                                    total={rows.length}
                                    onSelect={selectEntry}
                                    onMove={moveSelection}
                                />
                            ))}
                            {window.bottomSpacer > 0 && (
                                <li className={styles.spacer} aria-hidden="true" style={{ height: window.bottomSpacer }} />
                            )}
                        </>
                    )}
                </ul>
            )}
        </section>
    );
}
