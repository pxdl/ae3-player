import type { ReactElement, ReactNode } from "react";
import { Button } from "./Button.tsx";
import styles from "./EmptyState.module.css";

export interface EmptyStateProps {
    title: string;
    text?: string;
    action?: {
        label: string;
        onClick: () => void;
        disabled?: boolean;
    };
    children?: ReactNode;
}

export function EmptyState({ title, text, action, children }: EmptyStateProps): ReactElement {
    return (
        <section className={styles.empty} aria-labelledby={`empty-${title.replace(/[^a-z0-9]+/gi, "-")}`}>
            <h2 id={`empty-${title.replace(/[^a-z0-9]+/gi, "-")}`}>{title}</h2>
            {text && <p>{text}</p>}
            {children}
            {action && (
                <Button onClick={action.onClick} disabled={action.disabled}>
                    {action.label}
                </Button>
            )}
        </section>
    );
}
