import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The image's node_modules is not writable by the user that runs the tests in Docker, so the
// Makefile points both caches at a writable folder. Without the variable, the defaults apply.
const cacheRoot = process.env.VITEST_CACHE_DIR;

export default defineConfig({
  plugins: [react()],
  ...(cacheRoot ? { cacheDir: `${cacheRoot}/vite` } : {}),
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    environment: "happy-dom",
    setupFiles: ["./tests/setup.ts"],
    ...(cacheRoot ? { fsModuleCachePath: `${cacheRoot}/modules` } : {}),
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      "tests/**/*.{test,spec}.{ts,tsx}",
    ],
    exclude: ["node_modules", "e2e/**", ".next/**"],
  },
});
