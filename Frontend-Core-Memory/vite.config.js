import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  // In development the browser talks to Vite only; Vite forwards API calls and uploaded
  // pictures to the Symfony server. That avoids CORS and self-signed certificate prompts.
  const backend = env.BACKEND_URL || "https://127.0.0.1:8000";
  const proxy = { target: backend, changeOrigin: true, secure: false };

  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: { "/api": proxy, "/uploads": proxy } },
    preview: { proxy: { "/api": proxy, "/uploads": proxy } },
  };
});
