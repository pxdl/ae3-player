import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";
import styles from "./IconButton.module.css";

export interface IconButtonProps
    extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
    "aria-label": string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({
    type = "button",
    className,
    children,
    ...props
}, ref) {
    const classes = [styles.button, className].filter(Boolean).join(" ");
    return (
        <button {...props} ref={ref} type={type} className={classes}>
            {children}
        </button>
    );
});
