import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:4318",
    },
  },
  build: {
    outDir: "dist/client",
  },
  test: {
    // .work/에는 git 밖 작업 트리와 새 클론이 들어간다. 그 안의 시험까지 실행하지 않는다.
    exclude: [...configDefaults.exclude, ".work/**"],
  },
});
