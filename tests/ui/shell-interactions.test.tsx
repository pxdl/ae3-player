import { StrictMode, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FeatureErrorBoundary } from "../../src/app/shell/FeatureErrorBoundary.tsx";
import { useWorkspaceShortcuts } from "../../src/shared/hooks/use-workspace-shortcuts.ts";
import { SeekSlider } from "../../src/shared/ui/SeekSlider.tsx";
import { Button } from "../../src/shared/ui/Button.tsx";
import { AssetTabs } from "../../src/app/shell/AssetTabs.tsx";

describe("shell interactions", () => {
    it("moves tab focus without activating until Enter", async () => {
        const user = userEvent.setup();
        const onActivate = vi.fn();
        render(<AssetTabs active="bgm" onActivate={onActivate} />);
        const bgm = screen.getByRole("tab", { name: "BGM" });
        const streams = screen.getByRole("tab", { name: "Streams" });

        bgm.focus();
        await user.keyboard("{ArrowRight}");
        expect(streams).toHaveFocus();
        expect(onActivate).not.toHaveBeenCalled();

        await user.keyboard("{Enter}");
        expect(onActivate).toHaveBeenCalledTimes(1);
        expect(onActivate).toHaveBeenCalledWith("streams");
    });

    it("native activation runs once and text input owns its shortcut keys", async () => {
        const user = userEvent.setup();
        function Workspace() {
            const [actions, setActions] = useState(0);
            useWorkspaceShortcuts(true, event => {
                if (event.key === "Enter" || event.key === " " || event.key === "e") {
                    event.preventDefault();
                    setActions(value => value + 1);
                }
            });
            return <>
                <Button onClick={() => setActions(value => value + 1)}>Play</Button>
                <input aria-label="Search" />
                <output aria-label="Actions">{actions}</output>
            </>;
        }
        render(<StrictMode><Workspace /></StrictMode>);
        const button = screen.getByRole("button", { name: "Play" });
        button.focus();
        await user.keyboard("{Enter}");
        expect(screen.getByLabelText("Actions")).toHaveTextContent("1");
        await user.click(screen.getByRole("textbox", { name: "Search" }));
        await user.keyboard("see ");
        expect(screen.getByLabelText("Actions")).toHaveTextContent("1");
        button.focus();
        await user.keyboard(" ");
        expect(screen.getByLabelText("Actions")).toHaveTextContent("2");
    });

    it("commits an expensive seek after a keyboard change", async () => {
        const onValueChange = vi.fn();
        const onCommit = vi.fn();
        render(
            <SeekSlider
                label="Timeline"
                value={0}
                max={100}
                valueText="0:00.0"
                onValueChange={onValueChange}
                onCommit={onCommit}
            />,
        );
        const slider = screen.getByRole("slider", { name: "Timeline" });

        slider.focus();
        fireEvent.keyDown(slider, { key: "ArrowRight" });
        // jsdom does not implement the native range keyboard default action.
        fireEvent.change(slider, { target: { value: "1" } });
        fireEvent.keyUp(slider, { key: "ArrowRight" });
        expect(onValueChange).toHaveBeenCalledWith(1);
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(1);
    });

    it("a captured render failure resets only when its feature key changes", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        function Content({ fail }: { fail: boolean }) {
            if (fail) throw null;
            return <p>Current disc metadata</p>;
        }
        const error = vi.fn();
        const view = render(<FeatureErrorBoundary resetKey="disc-one" onError={error}>
            <Content fail />
        </FeatureErrorBoundary>);
        expect(screen.getByRole("button", { name: "Reload app" })).toBeEnabled();
        view.rerender(<FeatureErrorBoundary resetKey="disc-one" onError={error}>
            <Content fail={false} />
        </FeatureErrorBoundary>);
        expect(screen.queryByText("Current disc metadata")).not.toBeInTheDocument();
        view.rerender(<FeatureErrorBoundary resetKey="disc-two" onError={error}>
            <Content fail={false} />
        </FeatureErrorBoundary>);
        expect(screen.getByText("Current disc metadata")).toBeInTheDocument();
    });

    it("commits a pointer seek on release", () => {
        const onValueChange = vi.fn();
        const onCommit = vi.fn();
        render(
            <SeekSlider
                label="Timeline"
                value={0}
                max={100}
                valueText="0:00.0"
                onValueChange={onValueChange}
                onCommit={onCommit}
            />,
        );
        const slider = screen.getByRole("slider", { name: "Timeline" });
        fireEvent.pointerDown(slider);
        fireEvent.change(slider, { target: { value: "25", valueAsNumber: 25 } });
        fireEvent.change(slider, { target: { value: "50" } });
        expect(onCommit).not.toHaveBeenCalled();
        fireEvent.pointerUp(slider);
        expect(onCommit).toHaveBeenCalledExactlyOnceWith(50);
    });
});
