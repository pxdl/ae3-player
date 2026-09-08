import type {
    KeyboardEventHandler,
    MouseEventHandler,
    ReactElement,
    ReactNode,
    Ref,
} from "react";
import styles from "./AssetRow.module.css";

export interface AssetRowProps {
    children: ReactNode;
    highlighted?: boolean;
    playing?: boolean;
    expanded?: boolean;
    disabled?: boolean;
    busy?: boolean;
    onClick?: MouseEventHandler<HTMLButtonElement>;
    onKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
    buttonRef?: Ref<HTMLButtonElement>;
    id?: string;
}

export function AssetRow({
    children,
    highlighted = false,
    playing = false,
    expanded,
    disabled = false,
    busy = false,
    onClick,
    onKeyDown,
    buttonRef,
    id,
}: AssetRowProps): ReactElement {
    const stateLabels = [
        highlighted ? "Selected" : "",
        playing ? "Playing" : "",
        expanded ? "Expanded" : "",
        busy ? "Busy" : "",
    ].filter(Boolean);
    const classes = [
        styles.item,
        highlighted ? styles.highlighted : "",
        playing ? styles.playing : "",
        expanded ? styles.expanded : "",
        disabled ? styles.disabled : "",
        busy ? styles.busy : "",
    ].filter(Boolean).join(" ");
    return (
        <li className={classes} data-highlighted={highlighted || undefined}>
            <button
                ref={buttonRef}
                id={id}
                type="button"
                data-asset-row="true"
                disabled={disabled}
                aria-current={highlighted ? "true" : undefined}
                aria-expanded={expanded === undefined ? undefined : expanded}
                aria-busy={busy || undefined}
                onClick={onClick}
                onKeyDown={onKeyDown}
            >
                <span className={styles.content}>{children}</span>
                {stateLabels.length > 0 && (
                    <span className="srOnly">
                        {stateLabels.join(", ")}
                    </span>
                )}
            </button>
        </li>
    );
}
