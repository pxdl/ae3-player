import { decodeTim2, type Tim2Image } from "../../vendor/extract/tim2.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ImageEntry } from "../../core/images/images.ts";

interface ThumbnailJob {
    readonly canvas: HTMLCanvasElement;
    readonly entry: ImageEntry;
    readonly session: DiscSession;
    readonly generation: number;
    readonly isCurrent: () => boolean;
    readonly onError: (error: unknown) => void;
}

interface PreviewJob {
    readonly canvas: HTMLCanvasElement;
    readonly entry: ImageEntry;
    readonly session: DiscSession;
    readonly generation: number;
    readonly isCurrent: () => boolean;
    readonly onReady: (image: Tim2Image) => void;
    readonly onError: (error: unknown) => void;
}

export interface ImageResourceStats {
    readonly thumbnails: number;
    readonly thumbnailActive: number;
    readonly thumbnailQueued: number;
}

const THUMBNAIL_CACHE_LIMIT = 256;
const THUMBNAIL_ROOT_MARGIN = "240px 0px";
const THUMBNAIL_CONCURRENCY = 4;

function imageDataFrom(decoded: Tim2Image): ImageData {
    return new ImageData(
        new Uint8ClampedArray(
            decoded.rgba.buffer as ArrayBuffer,
            decoded.rgba.byteOffset,
            decoded.rgba.byteLength,
        ),
        decoded.width,
        decoded.height,
    );
}

function drawImage(canvas: HTMLCanvasElement, image: ImageData): void {
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");
    context.putImageData(image, 0, 0);
}

export class ImageResourceManager {
    private readonly thumbnailCache = new Map<string, ImageData>();
    private readonly trackedCanvases = new Set<HTMLCanvasElement>();
    private readonly queuedIds = new Set<string>();
    private thumbnailQueue: ThumbnailJob[] = [];
    private thumbnailActive = 0;
    private thumbnailGeneration = 0;
    private thumbnailObserver: IntersectionObserver | null = null;
    private thumbnailRoot: HTMLElement | null = null;
    private thumbnailEntries = new Map<string, ImageEntry>();
    private thumbnailSession: DiscSession | null = null;
    private thumbnailCurrent: (() => boolean) | null = null;
    private thumbnailError: ((error: unknown) => void) | null = null;
    private previewPending: PreviewJob | null = null;
    private previewRunning = false;
    private previewGeneration = 0;
    private disposed = false;
    private readonly pendingTasks = new Set<Promise<unknown>>();


    get stats(): ImageResourceStats {
        return {
            thumbnails: this.thumbnailCache.size,
            thumbnailActive: this.thumbnailActive,
            thumbnailQueued: this.thumbnailQueue.length,
        };
    }

    revive(): void {
        this.disposed = false;
    }
    private track(task: Promise<unknown>): void {
        this.pendingTasks.add(task);
        void task.then(
            () => this.pendingTasks.delete(task),
            () => this.pendingTasks.delete(task),
        );
    }


    private validThumbnail(job: ThumbnailJob): boolean {
        return !this.disposed
            && job.generation === this.thumbnailGeneration
            && job.canvas.isConnected
            && job.isCurrent();
    }

    private cacheThumbnail(id: string, image: ImageData): void {
        this.thumbnailCache.delete(id);
        this.thumbnailCache.set(id, image);
        while (this.thumbnailCache.size > THUMBNAIL_CACHE_LIMIT) {
            const oldest = this.thumbnailCache.keys().next().value as string | undefined;
            if (oldest === undefined) break;
            this.thumbnailCache.delete(oldest);
        }
    }

    private enqueueThumbnail(job: ThumbnailJob): void {
        if (!this.validThumbnail(job) || this.queuedIds.has(job.entry.id)) return;
        this.trackedCanvases.add(job.canvas);
        const cached = this.thumbnailCache.get(job.entry.id);
        if (cached) {
            this.thumbnailCache.delete(job.entry.id);
            this.thumbnailCache.set(job.entry.id, cached);
            try {
                drawImage(job.canvas, cached);
                job.canvas.dataset.imageState = "ready";
            } catch (error) {
                job.onError(error);
            }
            return;
        }
        this.queuedIds.add(job.entry.id);
        this.thumbnailQueue.push(job);
        this.pumpThumbnails();
    }

    private pumpThumbnails(): void {
        while (!this.disposed && this.thumbnailActive < THUMBNAIL_CONCURRENCY
                && this.thumbnailQueue.length > 0) {
            const job = this.thumbnailQueue.shift();
            if (!job) break;
            this.queuedIds.delete(job.entry.id);
            if (!this.validThumbnail(job)) continue;
            this.thumbnailActive++;
            const task = this.renderThumbnail(job)
                .catch(error => {
                    if (this.validThumbnail(job)) {
                        job.canvas.dataset.imageState = "failed";
                        job.onError(error);
                    }
                })
                .finally(() => {
                    this.thumbnailActive--;
                    this.pumpThumbnails();
                });
            this.track(task);
        }
    }

    private async renderThumbnail(job: ThumbnailJob): Promise<void> {
        const source = await job.session.images.read(job.entry.texture);
        if (!this.validThumbnail(job)) return;
        if (!source) throw new Error(`${job.entry.texture.fileName}: source texture is unavailable`);
        const decoded = decodeTim2(source, job.entry.pictureIndex, job.entry.texture.fileName);
        if (!this.validThumbnail(job)) return;
        const scale = Math.min(112 / decoded.width, 84 / decoded.height, 1);
        const width = Math.max(1, Math.round(decoded.width * scale));
        const height = Math.max(1, Math.round(decoded.height * scale));
        const sourceCanvas = document.createElement("canvas");
        sourceCanvas.width = decoded.width;
        sourceCanvas.height = decoded.height;
        try {
            const sourceContext = sourceCanvas.getContext("2d");
            const context = job.canvas.getContext("2d");
            if (!sourceContext || !context) throw new Error("2D canvas is unavailable");
            sourceContext.putImageData(imageDataFrom(decoded), 0, 0);
            job.canvas.width = width;
            job.canvas.height = height;
            context.imageSmoothingEnabled = false;
            context.drawImage(sourceCanvas, 0, 0, width, height);
            const image = context.getImageData(0, 0, width, height);
            if (!this.validThumbnail(job)) return;
            this.cacheThumbnail(job.entry.id, image);
            job.canvas.dataset.imageState = "ready";
        } finally {
            sourceCanvas.width = 1;
            sourceCanvas.height = 1;
        }
    }

    private ensureThumbnailObserver(): IntersectionObserver | null {
        if (typeof IntersectionObserver === "undefined") return null;
        if (this.thumbnailObserver) return this.thumbnailObserver;
        this.thumbnailObserver = new IntersectionObserver(records => {
            for (const record of records) {
                const canvas = record.target as HTMLCanvasElement;
                if (!record.isIntersecting || !canvas.isConnected) continue;
                this.thumbnailObserver?.unobserve(canvas);
                const id = canvas.dataset.imageThumbnail ?? "";
                const entry = this.thumbnailEntries.get(id);
                const session = this.thumbnailSession;
                const isCurrent = this.thumbnailCurrent;
                const onError = this.thumbnailError;
                if (!entry || !session || !isCurrent || !onError) continue;
                this.enqueueThumbnail({
                    canvas,
                    entry,
                    session,
                    generation: this.thumbnailGeneration,
                    isCurrent,
                    onError,
                });
            }
            this.pumpThumbnails();
        }, { root: this.thumbnailRoot, rootMargin: THUMBNAIL_ROOT_MARGIN });
        return this.thumbnailObserver;
    }

    observeThumbnails(
        root: HTMLElement,
        entries: ReadonlyMap<string, ImageEntry>,
        session: DiscSession,
        isCurrent: () => boolean,
        onError: (error: unknown) => void,
    ): void {
        if (this.disposed) return;
        if (this.thumbnailRoot !== null && this.thumbnailRoot !== root) {
            this.thumbnailObserver?.disconnect();
            this.thumbnailObserver = null;
        }
        this.thumbnailRoot = root;
        for (const canvas of this.trackedCanvases) {
            if (!root.contains(canvas)) this.trackedCanvases.delete(canvas);
        }
        this.thumbnailEntries = new Map(entries);
        this.thumbnailSession = session;
        this.thumbnailCurrent = isCurrent;
        this.thumbnailError = onError;
        const observer = this.ensureThumbnailObserver();
        const canvases = root.querySelectorAll<HTMLCanvasElement>("[data-image-thumbnail]");
        for (const canvas of canvases) {
            this.trackedCanvases.add(canvas);
            if (observer) {
                observer.observe(canvas);
            } else {
                const entry = this.thumbnailEntries.get(canvas.dataset.imageThumbnail ?? "");
                if (entry) this.enqueueThumbnail({

                    canvas,
                    entry,
                    session,
                    generation: this.thumbnailGeneration,
                    isCurrent,
                    onError,
                });
            }
        }
        this.pumpThumbnails();
    }

    private startPreviewPump(): void {
        if (this.previewRunning || this.disposed) return;
        this.track(this.pumpPreview());
    }

    requestPreview(
        canvas: HTMLCanvasElement,
        entry: ImageEntry,
        session: DiscSession,
        isCurrent: () => boolean,
        onReady: (image: Tim2Image) => void,
        onError: (error: unknown) => void,
    ): () => void {
        if (this.disposed) return () => {};
        const generation = ++this.previewGeneration;
        this.previewPending = { canvas, entry, session, generation, isCurrent, onReady, onError };
        this.startPreviewPump();
        return () => {
            if (this.previewPending?.generation === generation)
                this.previewPending = null;
            if (this.previewGeneration === generation) this.previewGeneration++;
        };
    }

    private async pumpPreview(): Promise<void> {
        if (this.previewRunning || this.disposed) return;
        this.previewRunning = true;
        try {
            while (this.previewPending && !this.disposed) {
                const job = this.previewPending;
                this.previewPending = null;
                if (job.generation !== this.previewGeneration || !job.isCurrent()
                        || !job.canvas.isConnected) continue;
                try {
                    const source = await job.session.images.read(job.entry.texture);
                    if (job.generation !== this.previewGeneration || !job.isCurrent()
                            || !job.canvas.isConnected) continue;
                    if (!source) throw new Error("source texture is not cached; reconnect the disc");
                    const decoded = decodeTim2(source, job.entry.pictureIndex, job.entry.texture.fileName);
                    if (job.generation !== this.previewGeneration || !job.isCurrent()
                            || !job.canvas.isConnected) continue;
                    drawImage(job.canvas, imageDataFrom(decoded));
                    job.canvas.dataset.imageState = "ready";
                    job.onReady(decoded);
                } catch (error) {
                    if (job.generation === this.previewGeneration && job.isCurrent()) {
                        job.canvas.dataset.imageState = "failed";
                        job.onError(error);
                    }
                }
            }
        } finally {
            this.previewRunning = false;
            if (this.previewPending && !this.disposed) this.startPreviewPump();
        }
    }

    invalidatePreview(): void {
        this.previewGeneration++;
        this.previewPending = null;
    }

    suspend(clearCache = false): void {
        this.thumbnailGeneration++;
        this.thumbnailQueue = [];
        this.queuedIds.clear();
        this.thumbnailObserver?.disconnect();
        this.thumbnailObserver = null;
        this.thumbnailRoot = null;
        this.thumbnailEntries.clear();
        this.thumbnailSession = null;
        this.thumbnailCurrent = null;
        this.thumbnailError = null;
        this.invalidatePreview();
        for (const canvas of this.trackedCanvases) {
            canvas.width = 1;
            canvas.height = 1;
            delete canvas.dataset.imageState;
        }
        this.trackedCanvases.clear();
        if (clearCache) this.thumbnailCache.clear();
    }

    async dispose(): Promise<void> {
        if (!this.disposed) {
            this.disposed = true;
            this.suspend(true);
        }
        while (this.pendingTasks.size > 0) {
            await Promise.allSettled([...this.pendingTasks]);
        }
    }
}
