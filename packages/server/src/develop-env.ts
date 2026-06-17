/**
 * develop-env.ts — 开发环境 dotenv 加载。
 *
 * 行为：
 * - NODE_ENV === "production" → no-op
 * - 其它模式 → 加载 <src>/../.env.local（仅当文件存在时静默忽略）
 *
 * 用法：import "./develop-env.js"（副作用导入）。
 * 与在 index.ts 内联相比，好处：
 * 1. 业务入口（index.ts）只关心 server 启动，不混 env 加载细节
 * 2. 测试套件想要"干净 env"时，可以选择不 import 这个模块
 * 3. 后续切换 dotenv → dotenvx / 自研 loader，只改这一个文件
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { config as loadDotenv } from "dotenv";

/** 默认 .env.local 路径（相对项目根的 dev-only 文件） */
const DEFAULT_ENV_LOCAL = fileURLToPath(new URL("../.env.local", import.meta.url));

/**
 * 加载开发环境变量。生产模式下 no-op。
 *
 * @param envFile 可选：自定义 env 文件路径；不传则用 <src>/../.env.local。
 * @returns true 表示加载了一个文件；false 表示跳过（生产 / 文件不存在 / 解析失败）
 */
export function loadDevelopEnv(envFile: string = DEFAULT_ENV_LOCAL): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (!fs.existsSync(envFile)) return false;

  const result = loadDotenv({ path: envFile });

  if (result.error) {
    // 解析失败：保持原状，不阻塞启动（开发者本地 .env.local 错了一般不致命）
    return false;
  }
  return true;
}

// 模块顶层副作用：被 import 即加载
loadDevelopEnv();
