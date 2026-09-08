import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import styles from "./ActionPopover.module.css";

export interface ActionPopoverProps {
    label: string;
    children: ReactNode;
    disabled?: boolean;
}

export function ActionPopover({ label, children, disabled = false }: ActionPopoverProps): ReactElement {
    const id = `popover-${useId().replace(/:/g, "")}`;
    const trigger = useRef<HTMLButtonElement>(null);
    const popover = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (disabled && popover.current?.matches(":popover-open")) popover.current.hidePopover();
    }, [disabled]);
    return <div className={styles.wrapper} style={{ "--action-anchor": `--${id}` } as CSSProperties}>
        <button ref={trigger} className={styles.trigger} type="button"
            disabled={disabled} aria-expanded={open} aria-controls={id} popoverTarget={id}>
            {label}
        </button>
        <div ref={popover} id={id} className={styles.popover} popover="auto"
            onToggle={event => {
                const showing = event.newState === "open";
                setOpen(showing);
                if (!showing && document.activeElement === document.body) trigger.current?.focus();
            }}>
            {children}
        </div>
    </div>;
}
