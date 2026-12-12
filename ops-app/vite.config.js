import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Ops app runs on 3001 and talks to the shared backend on 8000.
// The /api proxy keeps the browser same-origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3001,
    strictPort: true,
    proxy: {
      "/api": { target: "http://localhost:8000", changeOrigin: true },
    },
  },
});
