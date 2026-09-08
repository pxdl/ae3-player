import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import type { ReactElement } from "react";
import { friendlyError } from "../../core/disc/disc.ts";
import { download } from "../../core/export/export.ts";
import {
    StagePreviewDecodeCancelledError,
    StagePreviewDecoder,
} from "../../core/stage-previews/stage-preview-decoder.ts";
import type {
    StagePreviewCatalog,
    StagePreviewFrame,
    StagePreviewStore,
} from "../../core/stage-previews/stage-previews.ts";
import type { StatusMessage, ProgressState } from "../../shared/lib/snapshot-store.ts";
import type { StagePreviewsDiagnostics } from "./stage-previews-diagnostics.ts";
import {
    StagePreviewsContext,
    type StagePreviewExportKind,
    type StagePreviewResources,
    type StagePreviewsContextValue,
    type StagePreviewsProviderProps,
} from "./stage-previews-context.ts";

function hex(value: number, width = 0): string {
    return `0x${value.toString(16).toUpperCase().padStart(width, "0")}`;
}

function cloneImage(image: ImageData): ImageData {
    return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
}

function imageCanvas(image: ImageData): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");
    context.putImageData(image, 0, 0);
    return canvas;
}

function pngBlob(image: ImageData): Promise<Blob> {
    const canvas = imageCanvas(image);
    const { promise, resolve, reject } = Promise.withResolvers<Blob>();
    canvas.toBlob(blob => blob
        ? resolve(blob)
        : reject(new Error("PNG encoding failed")), "image/png");
    return promise;
}

function compositePngBlob(preview: ImageData, title: ImageData): Promise<Blob> {
    const previewCanvas = imageCanvas(preview);
    const titleCanvas = imageCanvas(title);
    const composite = document.createElement("canvas");
    composite.width = preview.width;
    composite.height = preview.height;
    const context = composite.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");
    context.imageSmoothingEnabled = false;
    context.drawImage(previewCanvas, 0, 0);
    const scale = preview.width / title.width;
    const titleHeight = title.height * scale;
    context.drawImage(titleCanvas, 0, (preview.height - titleHeight) / 2,
        preview.width, titleHeight);
    const { promise, resolve, reject } = Promise.withResolvers<Blob>();
    composite.toBlob(blob => blob
        ? resolve(blob)
        : reject(new Error("PNG encoding failed")), "image/png");
    return promise;
}

function drawCanvas(canvas: HTMLCanvasElement | null, image: ImageData | null): void {
    if (!canvas) return;
    if (!image) {
        canvas.width = 0;
        canvas.height = 0;
        return;
    }
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (context) context.putImageData(image, 0, 0);
}

function createResources(): StagePreviewResources {
    let titleImage: ImageData | null = null;
    let previewImage: ImageData | null = null;
    let titleCanvas: HTMLCanvasElement | null = null;
    let previewCanvas: HTMLCanvasElement | null = null;
    const draw = (): void => {
        drawCanvas(previewCanvas, previewImage);
        drawCanvas(titleCanvas, titleImage);
    };
    const registerCanvas = (
        layer: "preview" | "title",
        canvas: HTMLCanvasElement,
    ): (() => void) => {
        if (layer === "preview") previewCanvas = canvas;
        else titleCanvas = canvas;
        draw();
        return () => {
            if (layer === "preview" && previewCanvas === canvas) {
                drawCanvas(canvas, null);
                previewCanvas = null;
            } else if (layer === "title" && titleCanvas === canvas) {
                drawCanvas(canvas, null);
                titleCanvas = null;
            }
        };
    };
    return {
        registerCanvas,
        setImage: (layer, image) => {
            if (layer === "preview") previewImage = image;
            else titleImage = image;
            draw();
        },
        getImage: layer => layer === "preview" ? previewImage : titleImage,
        clear: () => {
            titleImage = null;
            previewImage = null;
            drawCanvas(titleCanvas, null);
            drawCanvas(previewCanvas, null);
        },
        draw,
    };
}

export function StagePreviewsProvider({
    session,
    active,
    lifetime,
    children,
    onDiagnostics,
}: StagePreviewsProviderProps): ReactElement {
    const store = session.stagePreviews;
    const mountedRef = useRef(true);
    const catalogAttemptRef = useRef<StagePreviewStore | null>(null);
    const catalogTokenRef = useRef(0);
    const storeRef = useRef(store);
    const sessionRef = useRef(session);
    const generationRef = useRef(0);
    const [resources] = useState<StagePreviewResources>(() => createResources());
    const exportingRef = useRef(false);
    const attachTokenRef = useRef(0);
    useEffect(() => {
        sessionRef.current = session;
        storeRef.current = store;
    }, [session, store]);
    const [catalog, setCatalog] = useState<StagePreviewCatalog | null>(null);
    const [sourcePath, setSourcePath] = useState<string | null>(null);
    const [selectedKey, setSelectedKey] = useState<string | null>(null);
    const [frame, setFrame] = useState(0);
    const [titleVisible, setTitleVisible] = useState(true);
    const [imageRevision, setImageRevision] = useState(0);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [attaching, setAttaching] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [message, setMessage] = useState<StatusMessage | null>(null);
    const [progress, setProgress] = useState<ProgressState | null>(null);
    const [retryVersion, setRetryVersion] = useState(0);

    const archive = useMemo(
        () => catalog?.archives.find(candidate => candidate.sourcePath === sourcePath) ?? null,
        [catalog, sourcePath],
    );
    const selected = useMemo(
        () => archive?.stages.find(candidate => candidate.key === selectedKey) ?? null,
        [archive, selectedKey],
    );
    const hasIso = store.hasIso();
    const titleAvailable = resources.getImage("title") !== null;
    const frameAvailable = resources.getImage("preview") !== null;
    const publishMessage = useCallback((next: StatusMessage): void => {
        setMessage(next);
    }, []);

    const invalidateVisuals = useCallback((): void => {
        generationRef.current++;
        resources.clear();
        setImageRevision(value => value + 1);
    }, [resources]);

    useEffect(() => {
        const currentResources = resources;
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            generationRef.current++;
            currentResources.clear();
        };
    }, [resources]);

    useEffect(() => {
        if (!active || catalogAttemptRef.current === store || attaching) return;
        catalogAttemptRef.current = store;
        const currentSession = session;
        const catalogToken = ++catalogTokenRef.current;
        const catalogOperation = store.catalog().then(value => {
            if (!mountedRef.current || !lifetime.isCurrent()
                    || catalogTokenRef.current !== catalogToken
                    || sessionRef.current !== currentSession || storeRef.current !== store) return;
            setCatalog(value);
            setCatalogLoading(false);
            setProgress(null);
            if (!value) {
                setSourcePath(null);
                setSelectedKey(null);
                setFrame(0);
                setMessage({
                    kind: "info",
                    text: store.hasIso()
                        ? "Stage previews are unavailable on this disc. No regional stages.bin archive was found."
                        : "The stage archive is not cached yet. Reconnect the same ISO to load it once.",
                });
                return;
            }
            const first = value.archives[0];
            const firstStage = first?.stages[0];
            setSourcePath(first?.sourcePath ?? null);
            setSelectedKey(firstStage?.key ?? null);
            setFrame(0);
            if (first) {
                setMessage({
                    kind: "info",
                    text: `${first.sourcePath} · ${first.stages.length} stage previews · choose _00 through _07`,
                });
            }
        }).catch(cause => {
            if (!mountedRef.current || !lifetime.isCurrent()
                    || catalogTokenRef.current !== catalogToken
                    || sessionRef.current !== currentSession || storeRef.current !== store) return;
            setCatalogLoading(false);
            setProgress(null);
            setMessage({ kind: "error", text: friendlyError(cause) });
        });
        const unregister = lifetime.register(() => catalogOperation);
        void catalogOperation.then(unregister, unregister);
    }, [active, attaching, lifetime, retryVersion, session, store]);

    const selectArchive = useCallback((nextSourcePath: string): void => {
        if (exportingRef.current || !catalog) return;
        const nextArchive = catalog.archives.find(candidate => candidate.sourcePath === nextSourcePath);
        if (!nextArchive) return;
        const nextSelectedKey = nextArchive.stages.some(stage => stage.key === selectedKey)
            ? selectedKey
            : nextArchive.stages[0]?.key ?? null;
        invalidateVisuals();
        setSourcePath(nextSourcePath);
        setSelectedKey(nextSelectedKey);
        setFrame(0);
        setMessage({
            kind: "info",
            text: `${nextArchive.sourcePath} · ${nextArchive.stages.length} stage previews · choose _00 through _07`,
        });
    }, [catalog, invalidateVisuals, selectedKey]);

    const selectStage = useCallback((stageId: string): void => {
        if (exportingRef.current || !archive) return;
        const next = archive.stages.find(candidate => candidate.id === stageId);
        if (!next) return;
        invalidateVisuals();
        setSelectedKey(next.key);
        setFrame(0);
    }, [archive, invalidateVisuals]);

    const selectFrame = useCallback((nextFrame: number): void => {
        if (exportingRef.current || !selected || !Number.isInteger(nextFrame)
                || nextFrame < 0 || nextFrame >= selected.frames.length) return;
        invalidateVisuals();
        setFrame(nextFrame);
    }, [invalidateVisuals, selected]);

    const toggleTitle = useCallback((): void => {
        if (exportingRef.current || !titleAvailable) return;
        setTitleVisible(value => !value);
    }, [titleAvailable]);

    useEffect(() => {
        const generation = generationRef.current + 1;
        generationRef.current = generation;
        resources.clear();
        if (!active || !selected || !archive) return;
        const frameInfo: StagePreviewFrame | undefined = selected.frames[frame];
        if (!frameInfo) return;
        const currentStore = store;
        const currentStage = selected;
        const currentFrame = frame;
        const isCurrent = (): boolean => mountedRef.current
            && lifetime.isCurrent()
            && generationRef.current === generation
            && active
            && currentStore === session.stagePreviews
            && archive.stages.includes(currentStage)
            && currentStage.frames[currentFrame] === frameInfo;
        let decoder: StagePreviewDecoder;
        try {
            decoder = new StagePreviewDecoder();
        } catch (cause) {
            if (mountedRef.current && lifetime.isCurrent()
                    && generationRef.current === generation) {
                publishMessage({ kind: "error", text: friendlyError(cause) });
            }
            return;
        }
        const titlePending = currentStore.decodeTitle(currentStage.title).then(image => {
            if (!isCurrent()) return;
            resources.setImage("title", image);
            setImageRevision(value => value + 1);
        });
        const framePending = currentStore.readFrame(frameInfo)
            .then(ipc => decoder.decode(ipc, frameInfo.member.name))
            .then(image => {
                if (!isCurrent()) return;
                resources.setImage("preview", image);
                setImageRevision(value => value + 1);
            });
        const decodeOperation = Promise.all([titlePending, framePending]).then(() => {
            if (!isCurrent()) return;
            setMessage({
                kind: "info",
                text: `${currentStage.sourcePath} · ${frameInfo.member.name}.ipc · 256×256 · IPU control ${hex(frameInfo.ipc.control, 4)}`,
            });
        }).catch(cause => {
            if (!isCurrent() || cause instanceof StagePreviewDecodeCancelledError) return;
            setMessage({ kind: "error", text: friendlyError(cause) });
        });
        const unregister = lifetime.register(async () => {
            decoder.dispose();
            await decodeOperation;
        });
        return () => {
            generationRef.current++;
            unregister();
            decoder.dispose();
            resources.clear();
        };
    }, [active, archive, frame, lifetime, publishMessage, resources, selected, session, store]);

    const reconnect = useCallback(async (file: File): Promise<void> => {
        if (attaching || exportingRef.current) return;
        const attachToken = ++attachTokenRef.current;
        catalogTokenRef.current++;
        invalidateVisuals();
        setCatalog(null);
        setSourcePath(null);
        setSelectedKey(null);
        setFrame(0);
        setCatalogLoading(false);
        setAttaching(true);
        setProgress({ done: 0, total: 0, label: "Reading disc identity…" });
        setMessage({ kind: "info", text: "Reading disc identity…" });
        const drain = Promise.withResolvers<void>();
        const unregister = lifetime.register(() => drain.promise);
        try {
            await store.attachIso(file);
            if (!mountedRef.current || !lifetime.isCurrent()
                    || attachTokenRef.current !== attachToken || storeRef.current !== store) return;
            catalogAttemptRef.current = null;
            setCatalog(null);
            setSourcePath(null);
            setSelectedKey(null);
            setFrame(0);
            setMessage(null);
            setRetryVersion(value => value + 1);
        } catch (cause) {
            if (!mountedRef.current || !lifetime.isCurrent()
                    || attachTokenRef.current !== attachToken || storeRef.current !== store) return;
            setProgress(null);
            setMessage({ kind: "error", text: friendlyError(cause) });
        } finally {
            drain.resolve();
            unregister();
            if (mountedRef.current && lifetime.isCurrent()
                    && attachTokenRef.current === attachToken && storeRef.current === store) {
                setAttaching(false);
                setProgress(null);
            }
        }
    }, [attaching, invalidateVisuals, lifetime, store]);

    const retryCatalog = useCallback((): void => {
        if (catalogLoading || attaching || exportingRef.current) return;
        catalogAttemptRef.current = null;
        setCatalogLoading(true);
        setMessage(null);
        setRetryVersion(value => value + 1);
    }, [attaching, catalogLoading]);
    const exportAsset = useCallback(async (kind: StagePreviewExportKind): Promise<void> => {
        const archiveInfo = archive;
        const stage = selected;
        const frameInfo = stage?.frames[frame];
        if (!archiveInfo || !catalog) return;
        if (kind !== "archive" && (!stage || !frameInfo)) return;
        const preview = resources.getImage("preview");
        const title = resources.getImage("title");
        const needsPreview = kind === "png" || kind === "compositePng";
        const needsTitle = kind === "titlePng" || kind === "compositePng";
        if ((needsPreview && !preview) || (needsTitle && !title)) return;
        const capturedPreview = needsPreview && preview ? cloneImage(preview) : null;
        const capturedTitle = needsTitle && title ? cloneImage(title) : null;
        const capturedArchive = archiveInfo;
        const capturedStage = stage;
        const capturedFrame = frameInfo;
        const sourcePrefix = catalog.archives.length > 1
            ? `${encodeURIComponent(capturedArchive.sourcePath)}_` : "";
        const drain = Promise.withResolvers<void>();
        const unregister = lifetime.register(() => drain.promise);
        exportingRef.current = true;
        setExporting(true);
        try {
            let filename: string;
            let output: Uint8Array | Blob;
            if (kind === "archive") {
                filename = catalog.archives.length > 1
                    ? encodeURIComponent(capturedArchive.sourcePath) : "stages.bin";
                const bytes = await store.readArchive(capturedArchive.sourcePath);
                if (!bytes) throw new Error("stage-preview archive is unavailable");
                output = bytes;
            } else if (kind === "ipc") {
                filename = `${sourcePrefix}${capturedFrame!.member.name}.ipc`;
                output = await store.readFrame(capturedFrame!);
            } else if (kind === "tm2") {
                filename = `${sourcePrefix}${capturedStage!.title.member.name}.tm2`;
                output = await store.readTitle(capturedStage!.title);
            } else if (kind === "titlePng") {
                filename = `${sourcePrefix}${capturedStage!.title.member.name}.png`;
                output = await pngBlob(capturedTitle!);
            } else if (kind === "compositePng") {
                filename = `${sourcePrefix}${capturedFrame!.member.name}_composite.png`;
                output = await compositePngBlob(capturedPreview!, capturedTitle!);
            } else {
                filename = `${sourcePrefix}${capturedFrame!.member.name}.png`;
                output = await pngBlob(capturedPreview!);
            }
            if (!mountedRef.current || !lifetime.isCurrent()) return;
            download(output, filename, kind.endsWith("Png") || kind === "png"
                ? "image/png" : "application/octet-stream");
            setMessage({ kind: "info", text: `Exported ${filename}` });
        } catch (cause) {
            if (!mountedRef.current || !lifetime.isCurrent()) return;
            setMessage({ kind: "error", text: friendlyError(cause) });
        } finally {
            drain.resolve();
            unregister();
            exportingRef.current = false;
            if (mountedRef.current)
                setExporting(false);
        }
    }, [archive, catalog, frame, lifetime, resources, selected, store]);

    const diagnosticsRef = useRef<StagePreviewsDiagnostics>({
        catalog: null,
        selected: null,
        sourcePath: null,
        frame: 0,
        decoded: false,
        titleVisible: true,
        exporting: false,
    });
    useEffect(() => {
        diagnosticsRef.current = {
            catalog,
            selected: selected?.id ?? null,
            sourcePath: archive?.sourcePath ?? null,
            frame,
            decoded: titleAvailable && frameAvailable,
            titleVisible,
            exporting,
        };
    }, [
        archive,
        catalog,
        exporting,
        frame,
        frameAvailable,
        selected,
        titleAvailable,
        titleVisible,
    ]);
    const snapshot = useCallback((): StagePreviewsDiagnostics => diagnosticsRef.current, []);
    useEffect(() => onDiagnostics?.(snapshot), [onDiagnostics, snapshot]);

    const value = useMemo<StagePreviewsContextValue>(() => ({
        session,
        store,
        active,
        catalog,
        archive,
        selected,
        frame,
        titleVisible,
        titleAvailable,
        frameAvailable,
        imageRevision,
        catalogLoading,
        attaching,
        exporting,
        message,
        progress,
        resources,
        hasIso,
        selectArchive,
        selectStage,
        selectFrame,
        toggleTitle,
        reconnect,
        retryCatalog,
        exportAsset,
        snapshot,
    }), [
        active,
        archive,
        attaching,
        catalog,
        catalogLoading,
        exportAsset,
        exporting,
        frame,
        frameAvailable,
        hasIso,
        imageRevision,
        message,
        progress,
        reconnect,
        retryCatalog,
        selectArchive,
        selectFrame,
        selectStage,
        selected,
        session,
        snapshot,
        store,
        resources,
        titleAvailable,
        titleVisible,
        toggleTitle,
    ]);

    return (
        <StagePreviewsContext.Provider value={value}>
            {children}
        </StagePreviewsContext.Provider>
    );
}

