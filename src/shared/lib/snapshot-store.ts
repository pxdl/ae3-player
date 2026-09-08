export interface ReadableStore<T> {
    getSnapshot(): T;
    subscribe(listener: () => void): () => void;
}

export interface SnapshotStore<T> extends ReadableStore<T> {
    publish(next: T): void;
}

export function createSnapshotStore<T>(initial: T): SnapshotStore<T> {
    let snapshot = initial;
    const listeners = new Set<() => void>();
    return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        publish(next) {
            if (Object.is(snapshot, next)) return;
            snapshot = next;
            for (const listener of listeners) listener();
        },
    };
}

export interface StatusMessage {
    readonly kind: "info" | "warning" | "error";
    readonly text: string;
}

export interface ProgressState {
    readonly done: number;
    readonly total: number;
    readonly label: string;
}
