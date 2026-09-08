import { useRef, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import { ASSET_TABS, type AssetTab } from "../navigation.ts";
import styles from "./AssetTabs.module.css";

export interface AssetTabsProps {
    active: AssetTab;
    onActivate: (tab: AssetTab) => void;
}

export function AssetTabs({ active, onActivate }: AssetTabsProps): ReactElement {
    const [focused, setFocused] = useState<AssetTab | null>(null);
    const buttonsRef = useRef<Partial<Record<AssetTab, HTMLButtonElement>>>({});


    const focusTab = (tab: AssetTab): void => {
        setFocused(tab);
        buttonsRef.current[tab]?.focus();
    };

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, tab: AssetTab): void => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        const index = ASSET_TABS.findIndex(item => item.id === tab);
        let nextIndex: number | null = null;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % ASSET_TABS.length;
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index - 1 + ASSET_TABS.length) % ASSET_TABS.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = ASSET_TABS.length - 1;
        if (nextIndex !== null) {
            event.preventDefault();
            focusTab(ASSET_TABS[nextIndex]!.id);
        }
        /* Enter and Space use the native button activation click exactly once. */
    };

    return (
        <div className={styles.tabs} role="tablist" aria-label="Asset tabs" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
        }}>
            {ASSET_TABS.map(item => (
                <button
                    key={item.id}
                    ref={button => { buttonsRef.current[item.id] = button ?? undefined; }}
                    id={`asset-tab-${item.id}`}
                    className={styles.tab}
                    type="button"
                    role="tab"
                    aria-selected={active === item.id}
                    aria-controls={`asset-panel-${item.id}`}
                    tabIndex={(focused ?? active) === item.id ? 0 : -1}
                    onFocus={() => setFocused(item.id)}
                    onClick={() => onActivate(item.id)}
                    onKeyDown={event => onKeyDown(event, item.id)}
                >
                    {item.label}
                </button>
            ))}
        </div>
    );
}
