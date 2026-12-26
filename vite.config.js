import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync } from "node:fs";
export default defineConfig({
  plugins: [react()],
  define: {
    __PRIVATE_PREVIEW__: JSON.stringify(existsSync(".openai/hosting.json")),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/@supabase/")) return "supabase";
          if (id.includes("/recharts/") || id.includes("/d3-")) return "charts";
          if (id.includes("/react-dom/")) return "renderer";
        },
      },
    },
  },
});
