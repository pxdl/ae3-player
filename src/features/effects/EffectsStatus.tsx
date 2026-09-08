import type { ReactElement } from "react";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useEffects } from "./use-effects.ts";
import styles from "./EffectsStatus.module.css";

export function EffectsStatus(): ReactElement | null {
    const effects = useEffects();
    const message = effects.status ?? effects.catalogMessage;
    const action = effects.catalogPhase === "error" && !effects.needsSource
        ? { label: "Retry", onClick: effects.extract, disabled: effects.loading }
        : undefined;
    if (!message && !effects.catalogProgress && !action) return null;
    return (
        <div className={styles.status}>
            <StatusRegion message={message} progress={effects.catalogProgress} action={action} />
        </div>
    );
}
