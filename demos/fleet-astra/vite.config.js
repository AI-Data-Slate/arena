import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    modulePreload: false,
    rollupOptions: {
      output: { format: "iife", inlineDynamicImports: true },
    },
  },
  plugins: [
    {
      name: "standalone-entry",
      enforce: "post",
      transformIndexHtml(html) {
        // A deferred classic script also opens from disk without a module origin.
        return html
          .replace(/<script type="module" crossorigin/g, "<script defer")
          .replace(
            /<link rel="stylesheet" crossorigin/g,
            '<link rel="stylesheet"',
          );
      },
    },
  ],
});
