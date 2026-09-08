import { StrictMode, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import { DiscSessionController } from "../../src/core/disc/disc-session-controller.ts";
import { DiscProvider } from "../../src/features/disc/DiscProvider.tsx";
import { DiscPicker } from "../../src/features/disc/DiscPicker.tsx";
import { ClearDataDialog } from "../../src/features/disc/ClearDataDialog.tsx";

const dialogDescriptors = (["showModal", "close"] as const).map(name =>
    [name, Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name)] as const);

afterEach(() => {
    vi.restoreAllMocks();
    for (const [name, descriptor] of dialogDescriptors) {
        if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
        else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
    }
});
test("cancel and native dialog dismissal preserve the connected disc under Strict Mode", async () => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true, value(this: HTMLDialogElement) { this.setAttribute("open", ""); },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true, value(this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); },
    });
    const forget = vi.fn(async () => {});
    const source = { serial: "SCUS_975.01", persistenceWarning: null, forget } as unknown as DiscSession;
    const controller = new DiscSessionController({
        async resetResources() {},
        async connectSession() {},
    }, { restore: async () => source, reload: vi.fn() });
    await controller.start();
    function Workspace() {
        const [open, setOpen] = useState(false);
        return <DiscProvider controller={controller}>
            <button onClick={() => setOpen(true)}>Clear local data</button>
            <ClearDataDialog open={open} onClose={() => setOpen(false)} />
        </DiscProvider>;
    }
    const user = userEvent.setup();
    const view = render(<StrictMode><Workspace /></StrictMode>);
    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(controller.getSnapshot().session).toBe(source);
    expect(forget).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(controller.getSnapshot().session).toBe(source);
    expect(forget).not.toHaveBeenCalled();
    view.unmount();
    await controller.dispose();
});

test("failed restore stays actionable and a newly chosen ISO replaces its error", async () => {
    const source = { serial: "SCUS_975.01", persistenceWarning: null } as DiscSession;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new DiscSessionController({
        async resetResources() {},
        async connectSession() {},
    }, {
        restore: async () => { throw new Error("cached data cannot be read"); },
        open: async () => source,
    });
    await controller.start();
    const view = render(<StrictMode><DiscProvider controller={controller}><DiscPicker /></DiscProvider></StrictMode>);
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    const input = screen.getByLabelText("Choose ISO", { selector: "input" });
    await userEvent.upload(input, new File(["iso"], "replacement.iso"));
    await vi.waitFor(() => expect(controller.getSnapshot().session).toBe(source));
    expect(controller.getSnapshot().failedOperation).toBeNull();
    view.unmount();
    await controller.dispose();
});
