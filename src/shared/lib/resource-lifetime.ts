export interface ResourceLifetime {
    isCurrent(): boolean;
    register(dispose: () => void | Promise<void>): () => void;
}
