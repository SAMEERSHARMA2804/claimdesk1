import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Customer app runs on 3000 and talks to the shared backend on 8000.
// The /api proxy keeps the browser same-origin, so no CORS worries.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      "/api": { target: "http://localhost:8000", changeOrigin: true },
    },
  },
});
