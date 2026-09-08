import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(viteConfig, defineConfig({
    test: {
        environment: "jsdom",
        include: ["tests/ui/**/*.test.tsx"],
        setupFiles: ["./tests/ui/setup.ts"],
        clearMocks: true,
        restoreMocks: true,
    },
}));
