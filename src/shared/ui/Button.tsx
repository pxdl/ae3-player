import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "default" | "primary" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({
    variant = "default",
    type = "button",
    className,
    ...props
}, ref) {
    const classes = [styles.button, styles[variant], className]
        .filter(Boolean)
        .join(" ");
    return <button {...props} ref={ref} type={type} className={classes} />;
});
