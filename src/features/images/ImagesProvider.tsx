import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { friendlyError } from "../../core/disc/disc.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import {
    filterImageEntries,
    imageEntries,
    imageExportPath,
    imagePng,
    sortImageEntries,
    type ImageCatalog,
    type ImageEntry,
    type ImageRoleFilter,
    type ImageSortDirection,
} from "../../core/images/images.ts";
import { download } from "../../core/export/export.ts";
import { storeZipBlob } from "../../core/export/zip.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import { ImageResourceManager } from "./image-resources.ts";
import { ImagesContext, type ImagesContextValue } from "./images-context.ts";
import type { ImagesDiagnostics } from "./images-diagnostics.ts";
import type { ImageViewMode } from "./image-window.ts";

export interface ImagesProviderProps {
    readonly session: DiscSession;
    readonly active: boolean;
    readonly lifetime: ResourceLifetime;
    readonly children: ReactNode;
    readonly onDiagnostics?: (read: () => ImagesDiagnostics) => () => void;
}
function warningForCatalog(catalog: ImageCatalog | null): string | null {
    if (!catalog) return null;
    const warnings: string[] = [];
    if (catalog.issues.length > 0) {
        const shown = catalog.issues.slice(0, 2)
            .map(issue => `${issue.format}: ${issue.reason}`);
        const remainder = catalog.issues.length - shown.length;
        warnings.push(`${catalog.issues.length.toLocaleString()} malformed image `
            + `container${catalog.issues.length === 1 ? "" : "s"} skipped `
            + `(${shown.join("; ")}${remainder > 0 ? `; +${remainder} more` : ""})`);
    }
    if (catalog.skipped.length > 0) {
        warnings.push(`${catalog.skipped.length.toLocaleString()} declared image `
            + `entr${catalog.skipped.length === 1 ? "y was" : "ies were"} skipped because `
            + "the payload had no TIM2 signature; open the skipped list for details");
    }
    return warnings.length > 0 ? warnings.join(" · ") : null;
}

export function ImagesProvider({
    session,
    active,
    lifetime,
    children,
    onDiagnostics,
}: ImagesProviderProps): ReactElement {
    const [catalog, setCatalog] = useState<ImageCatalog | null>(null);
    const [query, setQuery] = useState("");
    const [role, setRole] = useState<ImageRoleFilter>("all");
    const [sort, setSort] = useState<ImageSortDirection>("asc");
    const [view, setView] = useState<ImageViewMode>("grid");
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [message, setMessage] = useState<StatusMessage | null>(null);
    const [progress, setProgress] = useState<ProgressState | null>(null);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [extracting, setExtracting] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [catalogAttempted, setCatalogAttempted] = useState(false);
    const resources = useMemo(() => new ImageResourceManager(), []);
    const requestRef = useRef<Promise<void> | null>(null);
    const pendingWritesRef = useRef(new Set<Promise<unknown>>());
    const extractingRef = useRef(false);
    const exportingRef = useRef(false);
    const sessionRef = useRef(session);
    const lifetimeRef = useRef(lifetime);
    const catalogRef = useRef<ImageCatalog | null>(null);
    const allRowsRef = useRef<readonly ImageEntry[]>([]);
    const selectedIdRef = useRef<string | null>(null);
    const initializedSessionRef = useRef<DiscSession | null>(null);
    const stateRef = useRef<ImagesDiagnostics>({
        catalog: null,
        selected: null,
        rows: 0,
        visible: 0,
        firstVisible: 0,
        endVisible: 0,
        view,
        role,
        sort,
        thumbnails: 0,
        thumbnailActive: 0,
        thumbnailQueued: 0,
        extracting: false,
        exporting: false,
    });
    const windowInfoRef = useRef({ firstVisible: 0, endVisible: 0, visible: 0 });

    const isCurrent = useCallback((): boolean =>
        sessionRef.current === session && lifetimeRef.current.isCurrent(), [session]);

    const allRows = useMemo(() => catalog ? imageEntries(catalog) : [], [catalog]);
    const rows = useMemo(() => sortImageEntries(
        filterImageEntries(allRows, query, role), sort,
    ), [allRows, query, role, sort]);
    const selected = useMemo(() => selectedId === null
        ? null : allRows.find(entry => entry.id === selectedId) ?? null, [allRows, selectedId]);
    useEffect(() => {
        sessionRef.current = session;
        lifetimeRef.current = lifetime;
        catalogRef.current = catalog;
        allRowsRef.current = allRows;
        selectedIdRef.current = selectedId;
        stateRef.current = {
            catalog,
            selected,
            rows: rows.length,
            visible: windowInfoRef.current.visible,
            firstVisible: windowInfoRef.current.firstVisible,
            endVisible: windowInfoRef.current.endVisible,
            view,
            role,
            sort,
            thumbnails: resources.stats.thumbnails,
            thumbnailActive: resources.stats.thumbnailActive,
            thumbnailQueued: resources.stats.thumbnailQueued,
            extracting,
            exporting,
        };
    }, [allRows, catalog, extracting, exporting, lifetime, resources, role, rows.length,
        selected, selectedId, session, sort, view]);


    const installCatalog = useCallback((next: ImageCatalog): void => {
        if (!isCurrent()) return;
        resources.suspend(true);
        setCatalog(next);
        setSelectedId(null);
        setMessage({
            kind: "info",
            text: `${imageEntries(next).length.toLocaleString()} images and sprite sheets`,
        });
        setProgress(null);
    }, [isCurrent, resources]);

    const extract = useCallback(async (): Promise<void> => {
        const target = sessionRef.current;
        if (!isCurrent() || extractingRef.current) return;
        extractingRef.current = true;
        setExtracting(true);
        setProgress({ done: 0, total: 0, label: "Preparing image catalog…" });
        setMessage(null);
        const extraction = target.images.extract((done, total, path) => {
            if (!isCurrent()) return;
            setProgress({
                done,
                total,
                label: path === "done"
                    ? "Image catalog complete"
                    : `Scanning ${path} (${done}/${total})`,
            });
        });
        pendingWritesRef.current.add(extraction);
        try {
            const next = await extraction;
            if (!isCurrent()) return;
            installCatalog(next);
        } catch (error) {
            if (isCurrent()) {
                setMessage({ kind: "error", text: friendlyError(error) });
                setProgress(null);
            }
        } finally {
            pendingWritesRef.current.delete(extraction);
            if (isCurrent()) {
                extractingRef.current = false;
                setExtracting(false);
            }
        }
    }, [installCatalog, isCurrent]);

    const ensureCatalog = useCallback(async (): Promise<void> => {
        if (!isCurrent() || catalogRef.current || requestRef.current) return requestRef.current ?? Promise.resolve();
        setCatalogAttempted(true);
        setCatalogLoading(true);
        const target = sessionRef.current;
        const request = (async (): Promise<void> => {
            try {
                const cached = await target.images.cached();
                if (!isCurrent()) return;
                if (cached) {
                    installCatalog(cached);
                } else if (target.images.hasIso()) {
                    await extract();
                } else {
                    setMessage({
                        kind: "info",
                        text: "This image catalog is not cached; reconnect the same ISO to build it.",
                    });
                }
            } catch (error) {
                if (isCurrent()) setMessage({ kind: "error", text: friendlyError(error) });
            } finally {
                if (isCurrent()) setCatalogLoading(false);
            }
        })();
        requestRef.current = request;
        try {
            await request;
        } finally {
            if (requestRef.current === request) requestRef.current = null;
        }
    }, [extract, installCatalog, isCurrent]);

    const attachIso = useCallback(async (file: File): Promise<void> => {
        const target = sessionRef.current;
        if (!isCurrent() || extractingRef.current) return;
        setCatalogAttempted(true);
        setCatalogLoading(true);
        setMessage({ kind: "info", text: "Reading disc…" });
        try {
            await target.images.attachIso(file);
            if (!isCurrent()) return;
            setCatalogLoading(false);
            await extract();
        } catch (error) {
            if (isCurrent()) {
                setCatalogLoading(false);
                setMessage({ kind: "error", text: friendlyError(error) });
            }
        }
    }, [extract, isCurrent]);

    const selectEntry = useCallback((entry: ImageEntry): void => {
        if (!isCurrent()) return;
        setSelectedId(entry.id);
    }, [isCurrent]);
    const selectEntryById = useCallback((id: string): void => {
        const entry = allRowsRef.current.find(candidate => candidate.id === id);
        if (entry) selectEntry(entry);
    }, [selectEntry]);

    const exportSelected = useCallback(async (kind: "png" | "tm2"): Promise<void> => {
        const target = sessionRef.current;
        if (!isCurrent() || exportingRef.current) return;
        const entry = selectedIdRef.current === null
            ? null
            : allRowsRef.current.find(candidate => candidate.id === selectedIdRef.current) ?? null;
        if (!entry) return;
        exportingRef.current = true;
        setExporting(true);
        setMessage(null);
        try {
            const source = await target.images.read(entry.texture);
            if (!isCurrent()) return;
            if (!source) throw new Error("source texture is not cached; reconnect the disc");
            const path = imageExportPath(entry, kind);
            const data = kind === "png" ? await imagePng(source, entry.pictureIndex) : source;
            if (!isCurrent()) return;
            download(data, path.slice(path.lastIndexOf("/") + 1),
                kind === "png" ? "image/png" : "application/octet-stream");
            setMessage({ kind: "info", text: `Exported ${path}` });
        } catch (error) {
            if (isCurrent()) setMessage({ kind: "error", text: `Export failed: ${friendlyError(error)}` });
        } finally {
            if (isCurrent()) {
                exportingRef.current = false;
                setExporting(false);
            }
        }
    }, [isCurrent]);

    const exportAll = useCallback(async (): Promise<void> => {
        const target = sessionRef.current;
        if (!catalogRef.current || !isCurrent() || exportingRef.current) return;
        const entries = allRowsRef.current;
        if (entries.length === 0) return;
        exportingRef.current = true;
        setExporting(true);
        setMessage(null);
        setProgress({ done: 0, total: entries.length, label: "Preparing all catalog PNGs…" });
        try {
            const files: [string, Uint8Array][] = [];
            let textureId = "";
            let source: Uint8Array | null = null;
            for (let index = 0; index < entries.length; index++) {
                const entry = entries[index]!;
                if (entry.texture.id !== textureId) {
                    textureId = entry.texture.id;
                    source = await target.images.read(entry.texture);
                    if (!isCurrent()) return;
                }
                if (!source) throw new Error(`${entry.texture.fileName} is not cached`);
                setProgress({
                    done: index,
                    total: entries.length,
                    label: `Encoding PNG ${index + 1}/${entries.length} · ${entry.texture.fileName}`,
                });
                const png = await imagePng(source, entry.pictureIndex);
                if (!isCurrent()) return;
                files.push([imageExportPath(entry, "png"), png]);
            }
            if (!isCurrent()) return;
            download(storeZipBlob(files), "ape-escape-3-images.zip", "application/zip");
            setMessage({
                kind: "info",
                text: `Exported ape-escape-3-images.zip · ${files.length} PNG files`,
            });
            setProgress(null);
        } catch (error) {
            if (isCurrent()) {
                setMessage({ kind: "error", text: `Export failed: ${friendlyError(error)}` });
                setProgress(null);
            }
        } finally {
            if (isCurrent()) {
                exportingRef.current = false;
                setExporting(false);
            }
        }
    }, [isCurrent]);

    const setWindowInfo = useCallback((firstVisible: number, endVisible: number, visible: number): void => {
        windowInfoRef.current = { firstVisible, endVisible, visible };
        stateRef.current = { ...stateRef.current, firstVisible, endVisible, visible };
    }, []);
    const diagnostics = useCallback((): ImagesDiagnostics => ({
        ...stateRef.current,
        catalog: catalogRef.current,
        selected: selectedIdRef.current === null
            ? null
            : allRowsRef.current.find(entry => entry.id === selectedIdRef.current) ?? null,
        thumbnails: resources.stats.thumbnails,
        thumbnailActive: resources.stats.thumbnailActive,
        thumbnailQueued: resources.stats.thumbnailQueued,
        extracting: extractingRef.current,
        exporting: exportingRef.current,
    }), [resources]);

    useEffect(() => {
        if (!onDiagnostics) return;
        return onDiagnostics(diagnostics);
    }, [diagnostics, onDiagnostics]);

    useEffect(() => {
        resources.revive();
        const unregister = lifetime.register(async () => {
            await resources.dispose();
            await Promise.allSettled([...pendingWritesRef.current]);
        });
        return () => {
            unregister();
            catalogRef.current = null;
            allRowsRef.current = [];
            selectedIdRef.current = null;
            resources.dispose();
        };
    }, [lifetime, resources]);

    useEffect(() => {
        resources.revive();
        if (initializedSessionRef.current !== session) {
            initializedSessionRef.current = session;
            catalogRef.current = null;
            allRowsRef.current = [];
            selectedIdRef.current = null;
            setCatalog(null);
            setSelectedId(null);
            setMessage(null);
            setProgress(null);
            setCatalogLoading(false);
            setExtracting(false);
            setCatalogAttempted(false);
            extractingRef.current = false;
            exportingRef.current = false;
            setExporting(false);
            resources.suspend(true);
            setQuery("");
            setRole("all");
            setSort("asc");
            setView("grid");
            windowInfoRef.current = { firstVisible: 0, endVisible: 0, visible: 0 };
        }
        if (!active) {
            resources.suspend();
            return;
        }
        void ensureCatalog();
    }, [active, ensureCatalog, resources, session]);
    const derivedWarning = catalog
        ? session.images.persistenceWarning ?? warningForCatalog(catalog)
        : null;
    const statusMessage = useMemo<StatusMessage | null>(() => {
        if (message) {
            return derivedWarning && message.kind !== "error"
                ? { kind: "warning", text: `${message.text} · ${derivedWarning}` }
                : message;
        }
        return derivedWarning
            ? { kind: "warning", text: derivedWarning }
            : null;
    }, [derivedWarning, message]);
    const value = useMemo<ImagesContextValue>(() => ({
        session,
        active,
        catalog,
        allRows,
        rows,
        selected,
        query,
        role,
        sort,
        view,
        message: statusMessage,
        progress,
        catalogLoading,
        needsSource: catalogAttempted && !catalog && !catalogLoading && !extracting
            && !session.images.hasIso(),
        hasIso: session.images.hasIso(),
        extracting,
        exporting,
        resources,
        setQuery,
        setRole,
        setSort,
        setView,
        selectEntry,
        selectEntryById,
        extract,
        attachIso,
        exportSelected,
        exportAll,
        setWindowInfo,
        diagnostics,
    }), [active, allRows, attachIso, catalog, catalogAttempted, catalogLoading, diagnostics,
        exportAll, exportSelected, extract, extracting, progress, query, resources, role,
        rows, selectEntry, selectEntryById, selected, session, setWindowInfo, sort, statusMessage,
        view, exporting]);

    return <ImagesContext value={value}>{children}</ImagesContext>;
}
