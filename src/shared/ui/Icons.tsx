import type { ReactElement, ReactNode, SVGProps } from "react";
import styles from "./Icons.module.css";

export type IconName =
    | "play"
    | "pause"
    | "previous"
    | "next"
    | "close"
    | "help"
    | "search"
    | "download"
    | "chevron-right"
    | "chevron-down"
    | "frame"
    | "wireframe"
    | "grid"
    | "skeleton"
    | "rotate"
    | "fullscreen";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
    name: IconName;
    size?: number;
}

const strokeProps = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
};

export function Icon({ name, size = 18, className, ...props }: IconProps): ReactElement {
    const common = {
        ...strokeProps,
        strokeWidth: 1.7,
    };
    let content: ReactNode;
    switch (name) {
        case "play":
            content = <path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none" />;
            break;
        case "pause":
            content = <><path d="M8 5v14M16 5v14" {...common} /></>;
            break;
        case "previous":
            content = <><path d="m17 5-8 7 8 7" {...common} /><path d="M7 5v14" {...common} /></>;
            break;
        case "next":
            content = <><path d="m7 5 8 7-8 7" {...common} /><path d="M17 5v14" {...common} /></>;
            break;
        case "close":
            content = <><path d="m6 6 12 12M18 6 6 18" {...common} /></>;
            break;
        case "help":
            content = <><circle cx="12" cy="12" r="9" {...common} /><path d="M9.8 9a2.3 2.3 0 1 1 3.65 1.84c-.92.7-1.45 1.06-1.45 2.4" {...common} /><path d="M12 16.8h.01" {...common} /></>;
            break;
        case "search":
            content = <><circle cx="10.5" cy="10.5" r="5.8" {...common} /><path d="m15 15 4 4" {...common} /></>;
            break;
        case "download":
            content = <><path d="M12 4v10" {...common} /><path d="m8 11 4 4 4-4M5 19h14" {...common} /></>;
            break;
        case "chevron-right":
            content = <path d="m9 5 7 7-7 7" {...common} />;
            break;
        case "chevron-down":
            content = <path d="m5 9 7 7 7-7" {...common} />;
            break;
        case "frame":
            content = <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" {...common} /><rect x="9" y="9" width="6" height="6" rx="1" {...common} /></>;
            break;
        case "wireframe":
            content = <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" {...common} /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" {...common} /></>;
            break;
        case "grid":
            content = <path d="m4 7 8-4 8 4-8 4-8-4Zm0 5 8 4 8-4M4 17l8 4 8-4" {...common} />;
            break;
        case "skeleton":
            content = <><circle cx="12" cy="5" r="2" {...common} /><path d="M12 7v6m-4-3h8m-4 3-4 7m4-7 4 7" {...common} /></>;
            break;
        case "rotate":
            content = <><path d="M20 11a8 8 0 1 1-2.34-5.66L20 7.68" {...common} /><path d="M20 3v4.68h-4.68" {...common} /><circle cx="12" cy="12" r="2.5" {...common} /></>;
            break;
        case "fullscreen":
            content = <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" {...common} /></>;
            break;
    }
    const iconClass = [styles.icon, className].filter(Boolean).join(" ");
    return (
        <svg
            {...props}
            className={iconClass}
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            width={size}
            height={size}
        >
            {content}
        </svg>
    );
}
