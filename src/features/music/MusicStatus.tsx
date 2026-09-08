import type { ReactElement } from "react";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import type { StatusMessage } from "../../shared/lib/snapshot-store.ts";
import { useMusic, useMusicStructural } from "./use-music.ts";
import styles from "./MusicStatus.module.css";

export function MusicStatus(): ReactElement {
    const { controller, session } = useMusic();
    const snapshot = useMusicStructural();
    const additionalWarnings = [
        snapshot.durationWarning,
        session.persistenceWarning,
    ].filter((value): value is string => value !== null);
    let status: StatusMessage | null = snapshot.status;
    if (additionalWarnings.length > 0) {
        if (status) {
            status = {
                kind: status.kind === "error" ? "error" : "warning",
                text: [status.text, ...additionalWarnings].join(" · "),
            };
        } else {
            status = { kind: "warning", text: additionalWarnings.join(" · ") };
        }
    }
    const canRetry = status?.kind === "error"
        && snapshot.selectedIndex >= 0
        && snapshot.loadingIndex < 0;
    return (
        <div className={styles.status}>
            <StatusRegion
                message={status}
                progress={snapshot.loadingIndex >= 0
                    ? { done: 0, total: 0, label: "Loading song" }
                    : null}
                action={canRetry
                    ? { label: "Retry", onClick: () => void controller.loadSong(snapshot.selectedIndex, true) }
                    : undefined}
            />
        </div>
    );
}
