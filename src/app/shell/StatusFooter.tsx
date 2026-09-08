import type { ReactElement, ReactNode } from "react";
import { Icon } from "../../shared/ui/Icons.tsx";
import { shortcutHelp, type AssetTab } from "../navigation.ts";
import styles from "./StatusFooter.module.css";

export interface StatusFooterProps {
    active: AssetTab;
    children?: ReactNode;
    onHelp: () => void;
}

export function StatusFooter({ active, children, onHelp }: StatusFooterProps): ReactElement {
    return (
        <footer className={styles.footer}>
            <div className={styles.status}>{children}</div>
            <div className={styles.controls}>
                <p className={styles.shortcuts}>{shortcutHelp(active)}</p>
                <button className={styles.help} type="button" onClick={onHelp}>
                    <Icon name="help" size={16} />
                    <span>Help</span>
                </button>
            </div>
        </footer>
    );
}
