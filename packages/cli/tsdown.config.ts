import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts"],
  minify: true,
  clean: true,
  deps: {
    alwaysBundle: ["@beehive-insight/skills-core"]
  },
  outExtensions: () => ({
    js: ".js"
  })
});
