import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import styles from "./FeatureErrorBoundary.module.css";

export interface FeatureErrorBoundaryProps {
    children: ReactNode;
    resetKey: string;
    onError: (error: unknown) => void;
}

interface FeatureErrorBoundaryState {
    failed: boolean;
    resetKey: string;
}

export class FeatureErrorBoundary extends Component<
    FeatureErrorBoundaryProps,
    FeatureErrorBoundaryState
> {
    state: FeatureErrorBoundaryState = { failed: false, resetKey: this.props.resetKey };

    static getDerivedStateFromError(): Pick<FeatureErrorBoundaryState, "failed"> {
        return { failed: true };
    }

    componentDidCatch(error: unknown, _info: ErrorInfo): void {
        this.props.onError(error);
    }

    static getDerivedStateFromProps(props: FeatureErrorBoundaryProps, state: FeatureErrorBoundaryState): FeatureErrorBoundaryState | null {
        return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
    }

    render(): ReactNode {
        if (this.state.failed) {
            return (
                <section className={styles.fallback} role="alert" aria-labelledby="feature-error-title">
                    <h2 id="feature-error-title">This tool could not load. Reload the app to try again.</h2>
                    <Button variant="primary" onClick={() => window.location.reload()}>
                        Reload app
                    </Button>
                </section>
            );
        }
        return this.props.children;
    }
}
