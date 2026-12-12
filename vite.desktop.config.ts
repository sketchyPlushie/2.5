import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": resolve("src") },
  },
  build: {
    outDir: "desktop/app",
    emptyOutDir: true,
    rollupOptions: {
      input: resolve("desktop/index.html"),
    },
  },
});
