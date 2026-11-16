import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  envDir: "..",
  plugins: [react(), tailwindcss()],
  // Crystal Toolkit's browser bundle uses the Node-style `global` identifier.
  // Map it to the browser's global object so that bundle can initialize.
  define: {
    global: "globalThis",
  },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
