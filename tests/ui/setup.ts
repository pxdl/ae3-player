import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

afterEach(cleanup);

// jsdom has no native popover selector support; exercise that API in Chromium.
if (typeof CSS !== "undefined" && typeof CSS.supports !== "function") {
    Object.defineProperty(CSS, "supports", { configurable: true, value: () => false });
}
