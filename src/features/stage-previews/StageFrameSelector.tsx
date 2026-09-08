import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { useStagePreviews } from "./use-stage-previews.ts";
import styles from "./StageFrameSelector.module.css";

export function StageFrameSelector(): ReactElement {
    const { selected, frame, exporting, selectFrame } = useStagePreviews();
    return (
        <div className={styles.selector} aria-label="Stage preview frame">
            {Array.from({ length: 8 }, (_, index) => (
                <Button
                    key={index}
                    aria-label={`Frame ${index}`}
                    aria-pressed={index === frame}
                    disabled={!selected || exporting}
                    onClick={() => selectFrame(index)}
                >
                    _{index.toString().padStart(2, "0")}
                </Button>
            ))}
        </div>
    );
}
