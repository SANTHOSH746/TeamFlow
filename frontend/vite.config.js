import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    host: "0.0.0.0",
    proxy: {
      "/api": process.env.TEAMFLOW_API_TARGET || "http://127.0.0.1:8000",
    },
  },
  test: { environment: "jsdom" },
});
