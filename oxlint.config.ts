import { defineConfig } from "oxlint";
import reactHooks from "eslint-plugin-react-hooks";

const featureNames = ["disc", "music", "streams", "effects", "movies", "images", "stage-previews", "models", "report"];
const restriction = (regex: string, message: string) => ({ regex, message });
const restrict = (patterns: { regex: string; message: string }[]): ["error", { patterns: { regex: string; message: string }[] }] => ["error", { patterns }];
const nativeCompilerRules = [
    "error-boundaries", "globals", "immutability", "incompatible-library",
    "preserve-manual-memoization", "purity", "refs", "set-state-in-effect",
    "set-state-in-render", "static-components", "unsupported-syntax", "use-memo",
];
const compilerRules = Object.fromEntries(Object.entries(reactHooks.configs.recommended.rules)
    .filter(([name]) => name !== "react-hooks/rules-of-hooks" && name !== "react-hooks/exhaustive-deps")
    .map(([name, severity]) => {
        const rule = name.slice("react-hooks/".length);
        return [`${nativeCompilerRules.includes(rule) ? "react" : "react-hooks-js"}/${rule}`, severity];
    }));

export default defineConfig({
    plugins: ["typescript", "react"],
    jsPlugins: [{ name: "react-hooks-js", specifier: "eslint-plugin-react-hooks" }],
    categories: { correctness: "error" },
    ignorePatterns: ["dist/**", "public/**", "vendor/**", "src/vendor/**", "node_modules/**"],
    overrides: [
        {
            files: ["src/app/**/*.{ts,tsx}", "src/features/**/*.{ts,tsx}", "src/shared/**/*.{ts,tsx}"],
            rules: {
                ...compilerRules,
                "typescript/no-explicit-any": "error",
                "typescript/ban-ts-comment": "error",
                "react/rules-of-hooks": "error",
                "react/exhaustive-deps": "error",
            },
        },
        {
            files: ["src/app/**/*.tsx", "src/features/**/*.tsx", "src/shared/**/*.tsx"],
            rules: { "react/only-export-components": "error" },
        },
        ...featureNames.map(feature => ({
            files: [`src/features/${feature}/**/*.{ts,tsx}`],
            rules: {
                "no-restricted-imports": restrict([
                    restriction("(^|/)app(/|$)", "Features receive application dependencies through props or providers."),
                    restriction(`^(?:\\.\\./)+(?:${featureNames.filter(name => name !== feature).join("|")})/`, "Features must not import sibling features."),
                    restriction(`(^|/)features/(?:${featureNames.filter(name => name !== feature).join("|")})/`, "Features must not import sibling features."),
                ]),
            },
        })),
        {
            files: ["src/core/**/*.ts"],
            rules: {
                "no-restricted-imports": restrict([
                    restriction("^(react|react-dom)(/|$)|\\.css$", "Core services must remain framework independent."),
                    restriction("(^|/)(app|features)(/|$)|(^|/)shared/(ui|hooks)/", "Core services cannot depend on presentation."),
                ]),
            },
        },
        {
            files: ["src/shared/{ui,hooks}/**/*.{ts,tsx}"],
            rules: { "no-restricted-imports": restrict([restriction("(^|/)(core|features|app|vendor)(/|$)", "Shared presentation is domain independent.")]) },
        },
        {
            files: ["src/shared/lib/**/*.ts"],
            rules: { "no-restricted-imports": restrict([restriction("^(react|react-dom)(/|$)|\\.css$|(^|/)(core|features|app|vendor)(/|$)|(^|/)shared/(ui|hooks)/|^(?:\\.\\./)+(?:ui|hooks)/", "Shared utilities must remain framework and domain independent.")]) },
        },
        {
            files: ["src/core/export/zip.ts"],
            // Archive paths deliberately reject C0/C1 control characters.
            rules: { "no-control-regex": "off" },
        },
    ],
});
