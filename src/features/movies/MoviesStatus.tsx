import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import type { StatusMessage } from "../../shared/lib/snapshot-store.ts";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useMovies } from "./use-movies.ts";
import styles from "./MoviesStatus.module.css";

export function MoviesStatus(): ReactElement {
    const { view, lifetime } = useMovies();
    const information = useStore(view.information);
    const message: StatusMessage | null = information.status
        ? { kind: information.error ? "error" : "info", text: information.status }
        : null;
    const progress = information.loading || information.exporting
        ? {
            done: information.progress,
            total: 1,
            label: information.exporting ? "Exporting movie…" : "Preparing movie…",
        }
        : null;
    const action = information.cancellable
        ? {
            label: "Cancel",
            onClick: (): void => {
                if (lifetime.isCurrent()) view.controller.cancel();
            },
        }
        : undefined;
    return (
        <div className={styles.status}>
            <StatusRegion message={message} progress={progress} action={action} />
        </div>
    );
}
