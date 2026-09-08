import { useState } from "react";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { IconButton } from "../../shared/ui/IconButton.tsx";
import { Icon } from "../../shared/ui/Icons.tsx";
import type { AssetTab } from "../navigation.ts";
import { AssetTabs } from "./AssetTabs.tsx";
import { SidebarResizer } from "./SidebarResizer.tsx";
import { readSidebarWidth } from "./sidebar-width.ts";
import styles from "./AppShell.module.css";

export interface AppShellProps {
    active: AssetTab;
    onActivate: (tab: AssetTab) => void;
    sidebar: ReactNode;
    children: ReactNode;
    footer: ReactNode;
    discLabel: string;
    onChooseDisc: () => void;
    onClearData: () => void;
    onHelp: () => void;
}

const SIDEBAR_ID = "asset-sidebar";

export function AppShell({
    active,
    onActivate,
    sidebar,
    children,
    footer,
    discLabel,
    onChooseDisc,
    onClearData,
    onHelp,
}: AppShellProps): ReactElement {
    const [sideWidth, setSideWidth] = useState(readSidebarWidth);
    const panelId = `asset-panel-${active}`;
    const shellStyle = { "--side-width": `${sideWidth}px` } as CSSProperties;
    return (
        <div className={styles.shell} style={shellStyle}>
            <a className={styles.skipLink} href={`#${panelId}`}>Skip to asset content</a>
            <aside
                id={SIDEBAR_ID}
                className={styles.sidebar}
                aria-labelledby={`asset-tab-${active}`}
            >
                <div className={styles.brand}>
                    <h1>AE3 Asset Lab</h1>
                    <IconButton aria-label="Open help" onClick={onHelp}>
                        <Icon name="help" size={17} />
                    </IconButton>
                </div>
                <AssetTabs active={active} onActivate={onActivate} />
                <div className={styles.sidebarActions}>
                    <Button onClick={onChooseDisc}>Choose ISO</Button>
                </div>
                <div className={styles.sidebarContent}>{sidebar}</div>
                <div className={styles.sidebarFoot}>
                    <span className={styles.discLabel} title={discLabel}>{discLabel}</span>
                    <Button variant="danger" onClick={onClearData}>Clear data</Button>
                </div>
            </aside>
            <SidebarResizer sidebarId={SIDEBAR_ID} width={sideWidth} onWidthChange={setSideWidth} />
            <section className={styles.workspace}>
                <main className={styles.main}>
                    <div
                        id={panelId}
                        className={styles.panel}
                        role="tabpanel"
                        aria-labelledby={`asset-tab-${active}`}
                        tabIndex={-1}
                    >
                        {children}
                    </div>
                </main>
                {footer}
            </section>
        </div>
    );
}
