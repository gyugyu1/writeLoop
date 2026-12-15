import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const apiTarget = env.VITE_DEV_API_TARGET || "http://localhost:8080";

  return {
    base: "/admin/",
    plugins: [react()],
    server: {
      port: 5174,
      proxy: {
        "/api": { target: apiTarget, changeOrigin: true }
      }
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./tests/setup.ts"],
      include: ["tests/**/*.test.{ts,tsx}"],
      restoreMocks: true
    }
  };
});
