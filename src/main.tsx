import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { AppRuntime } from "./app/app-runtime.ts";
import { installDiagnostics } from "./app/diagnostics.ts";
import { registerServiceWorker } from "./app/service-worker.ts";
import "./app/styles/tokens.css";
import "./app/styles/global.css";

const container = document.getElementById("root");
if (!container) throw new Error("The application root is missing. Reload the app to try again.");
const runtime = new AppRuntime(new URLSearchParams(location.search).has("selftest"));
const diagnostics = installDiagnostics(runtime);
const root = createRoot(container);
root.render(<StrictMode><App runtime={runtime} diagnostics={diagnostics} /></StrictMode>);
void runtime.start().catch(error => console.error("application startup failed", error));
const unregisterServiceWorker = registerServiceWorker();
let disposed = false;
import.meta.hot?.dispose(() => {
    if (disposed) return;
    disposed = true;
    const teardown = runtime.dispose();
    root.unmount();
    diagnostics.dispose();
    unregisterServiceWorker();
    void teardown.catch(error => console.error("application teardown failed", error));
});
