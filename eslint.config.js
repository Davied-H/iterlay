import js from "@eslint/js";
import tseslint from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  {
    ignores: ["**/dist/**", "**/dist-electron/**", "**/node_modules/**", "**/release/**", "**/output/**", "public/code-sandbox/**", "tmp/**", ".superpowers/**"]
  },
  js.configs.recommended,
  {
    files: ["scripts/**/*.mjs", "website/**/*.mjs", "public/boot-theme.js"],
    rules: { "no-redeclare": ["error", { builtinGlobals: false }] },
    languageOptions: {
      globals: {
        Buffer: "readonly",
        Image: "readonly",
        console: "readonly",
        document: "readonly",
        window: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        location: "readonly",
        localStorage: "readonly",
        sessionStorage: "readonly",
        navigator: "readonly",
        getComputedStyle: "readonly",
        fetch: "readonly",
        performance: "readonly",
        AbortSignal: "readonly",
        process: "readonly",
        setTimeout: "readonly"
      }
    }
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module"
      }
    },
    plugins: {
      "@typescript-eslint": tseslint,
      "react-hooks": reactHooks
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      "no-undef": "off"
    }
  },
  {
    files: ["src/components/workbench/settings/**/*.tsx", "src/components/workbench/ProviderSettingsDialog.tsx"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "JSXOpeningElement[name.name='select']",
        message: "设置页请使用 NativeSelect 或统一 Select 组件，确保箭头距边框留白并为文字预留空间。"
      }]
    }
  }
];
