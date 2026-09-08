import { useId, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import styles from "./SeekSlider.module.css";

export interface SeekSliderProps {
    label: string;
    value: number;
    min?: number;
    max: number;
    step?: number;
    disabled?: boolean;
    valueText: string;
    onValueChange: (value: number) => void;
    onCommit: (value: number) => void;
    children?: ReactNode;
}

const COMMIT_KEYS: Record<string, true> = {
    ArrowLeft: true,
    ArrowRight: true,
    ArrowUp: true,
    ArrowDown: true,
    Home: true,
    End: true,
    PageUp: true,
    PageDown: true,
};

export function SeekSlider({
    label,
    value,
    min = 0,
    max,
    step = 1,
    disabled = false,
    valueText,
    onValueChange,
    onCommit,
    children,
}: SeekSliderProps): ReactElement {
    const inputId = `seek-${useId().replace(/:/g, "")}`;
    const [draft, setDraft] = useState<number | null>(null);
    const [interacting, setInteracting] = useState(false);
    const lastCommittedRef = useRef<number | null>(null);
    const shownValue = draft ?? value;

    const beginInteraction = (): void => {
        if (!interacting) {
            lastCommittedRef.current = null;
            setInteracting(true);
        }
    };

    const update = (next: number): void => {
        if (!Number.isFinite(next)) return;
        beginInteraction();
        setDraft(next);
        onValueChange(next);
    };

    const commit = (): void => {
        if (draft === null) {
            setInteracting(false);
            return;
        }
        if (lastCommittedRef.current !== draft) {
            lastCommittedRef.current = draft;
            onCommit(draft);
        }
        setDraft(null);
        setInteracting(false);
    };

    return (
        <div className={styles.slider}>
            <div className={styles.heading}>
                <label htmlFor={inputId}>{label}</label>
                <output htmlFor={inputId} aria-live="off">{valueText}</output>
            </div>
            <div className={styles.track}>
                <input
                    id={inputId}
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={shownValue}
                    disabled={disabled}
                    aria-label={label}
                    aria-valuetext={valueText}
                    onPointerDown={beginInteraction}
                    onPointerUp={commit}
                    onPointerCancel={commit}
                    onBlur={commit}
                    onKeyDown={event => {
                        if (COMMIT_KEYS[event.key]) beginInteraction();
                    }}
                    onKeyUp={event => {
                        if (COMMIT_KEYS[event.key]) commit();
                    }}
                    onChange={event => update(event.currentTarget.valueAsNumber)}
                />
                {children && <div className={styles.shading} aria-hidden="true">{children}</div>}
            </div>
        </div>
    );
}
