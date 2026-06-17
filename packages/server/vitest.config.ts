import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 30000,
    // 跟踪 packages/server/public/conversations 在测试期间新增的临时 .json 文件，
    // 在所有测试结束后只删除"测后新增"的文件，保留测试开始前已存在的真实会话。
    globalSetup: ["./test/global-conversations-cleanup.ts"]
  }
});
