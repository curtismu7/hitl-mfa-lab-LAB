import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// Dev: the API runs on PORT (default 5150, npm start) and Vite on VITE_PORT (default 5151). /api is proxied, so the browser only ever
// talks to one origin (same-origin writes). Ports stay inside 5150-5199.
const api = { target: `http://127.0.0.1:${Number(process.env.PORT) || 5150}` };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } }, // shadcn/ui imports from "@/components/ui" and "@/lib/utils"
  server: { host: "127.0.0.1", port: Number(process.env.VITE_PORT) || 5151, strictPort: true, proxy: { "/api": api } },
  test: { environment: "jsdom", globals: true, setupFiles: "./src/testSetup.js" },
});
