import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([".next/**", "next-env.d.ts", "coverage/**", ".agents/**", ".claude/**", ".codex/**"]),
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
]);
