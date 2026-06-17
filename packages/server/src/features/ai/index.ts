/**
 * features/ai/index.ts — barrel（暴露给 app.ts 注册）。
 *
 * 内部按子领域分文件夹（chat/ / config/ / conversations/ / model-validate/ / tools/），
 * 这里只对外暴露 4 个 Router，避免把 service / store 暴露给上层。
 */
export { AIChatRouter } from "./chat/router.js";
export { AIConfigRouter } from "./config/router.js";
export { AIConversationsRouter } from "./conversations/router.js";
export { AIModelValidateRouter } from "./model-validate/router.js";