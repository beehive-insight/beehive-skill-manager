import { defineConfig } from "vite";
import path from "node:path";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";

const wipRoot = process.cwd();

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    //
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss()
  ],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:7711",
        changeOrigin: true
      }
    }
  },
  resolve: {
    alias: [
      //
      { find: "@", replacement: path.resolve(wipRoot, "src") }
    ]
  }
});
