import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  css: {
    // Node tests do not need Tailwind/PostCSS
    postcss: { plugins: [] },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    sequence: { concurrent: false },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
