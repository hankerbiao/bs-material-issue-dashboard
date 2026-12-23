import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"

function normalizeBase(raw?: string): string {
  const trimmed = (raw || "/").trim()
  if (!trimmed || trimmed === "/") return "/"
  const withLead = trimmed.startsWith("/") ? trimmed : `/${trimmed}`
  return withLead.endsWith("/") ? withLead : `${withLead}/`
}

export default defineConfig({
  base: normalizeBase(process.env.VITE_BASE_PATH),
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8080",
        changeOrigin: true,
      },
    },
  },
})
