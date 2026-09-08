import { useEffect, useId, useRef } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { Icon } from "./Icons.tsx";
import styles from "./Dialog.module.css";

export interface DialogProps {
    open: boolean;
    title: string;
    children: ReactNode;
    onClose: () => void;
    initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Dialog({
    open,
    title,
    children,
    onClose,
    initialFocusRef,
}: DialogProps): ReactElement {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = `dialog-title-${useId().replace(/:/g, "")}`;
    const restoreFocusRef = useRef<HTMLElement | null>(null);
    const openRef = useRef(false);
    const closingRef = useRef(false);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const handleCancel = (event: Event): void => {
            event.preventDefault();
            onClose();
        };
        const handleClose = (): void => {
            const wasProgrammatic = closingRef.current;
            closingRef.current = false;
            openRef.current = false;
            if (!wasProgrammatic) onClose();
            const element = restoreFocusRef.current;
            restoreFocusRef.current = null;
            if (element?.isConnected) queueMicrotask(() => element.focus());
        };
        dialog.addEventListener("cancel", handleCancel);
        dialog.addEventListener("close", handleClose);

        if (open && !openRef.current) {
            const active = document.activeElement;
            restoreFocusRef.current = active instanceof HTMLElement ? active : null;
            dialog.showModal();
            openRef.current = true;
            queueMicrotask(() => {
                const target = initialFocusRef?.current
                    ?? dialog.querySelector<HTMLElement>(
                        "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
                    )
                    ?? dialog;
                target.focus();
            });
        } else if (!open && openRef.current) {
            closingRef.current = true;
            openRef.current = false;
            dialog.close();
        }

        return () => {
            dialog.removeEventListener("cancel", handleCancel);
            dialog.removeEventListener("close", handleClose);
        };
    }, [initialFocusRef, onClose, open]);

    return (
        <dialog
            ref={dialogRef}
            className={styles.dialog}
            aria-labelledby={titleId}
            aria-modal="true"
            tabIndex={-1}
        >
            <div className={styles.surface}>
                <header className={styles.header}>
                    <h2 id={titleId}>{title}</h2>
                    <button
                        className={styles.close}
                        type="button"
                        aria-label="Close dialog"
                        onClick={onClose}
                    >
                        <Icon name="close" size={18} />
                    </button>
                </header>
                <div className={styles.body}>{children}</div>
            </div>
        </dialog>
    );
}
