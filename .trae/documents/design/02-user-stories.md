# 02 · 核心用户场景

> 真实用户场景的工作流（不涉及实现细节）。
> 场景 → 任务卡片 → 验收 → 见 [../tasks/](../tasks/)。

---

## 场景 1：skill 作者 - 在 workspace 创作并发布

**人物**：Alice，团队 AI skill 作者
**背景**：她要写一个 `commit-message-helper` skill，让团队所有项目能用。

### 工作流

```
1. beehive init
   → 初始化 workspace（~/.beehive-insight/workspace）

2. beehive create commit-message-helper
   → 在 workspace 真源创建 packages/commit-message-helper/
   → 含 beehive-skill.json 模板 + SKILL.md 占位

3. 编辑 SKILL.md + 添加 references/
   → 编写 skill 内容

4. beehive publish commit-message-helper
   → 打包为 storage/commit-message-helper/commit-message-helper@1.0.0.tgz
   → 计算 sha256
   → 返回 { version, sha256, size, status: 'created' }
```

### 关键不变量

- ✅ artifact 不可变（带 sha256）
- ✅ 真源与 artifact 分离（dev vs published）
- ❌ 不需要任何"网络"操作

---

## 场景 2：skill 使用者 - 在 project 安装并升级

**人物**：Bob，项目维护者
**背景**：他要在自己项目里装 Alice 的 skill。

### 工作流

```
1. 在项目根写 beehive-manifest.yaml：
   skills:
     - "commit-message-helper@1.0.0"

2. beehive install
   → 自动向上查找 manifest（findUp）
   → 把 manifest 所在目录作为 projectDir
   → 从 workspace 拉取 skill
   → 写入 .trae/skills/commit-message-helper/
   → 写入 beehive-skill.meta.json（含基线 hash）
   → 更新 beehive-manifest.state.yaml

3. 项目中使用 skill：
   → AI 助手读取 .trae/skills/commit-message-helper/SKILL.md

4. Alice 发布 v1.1.0

5. Bob 升级 manifest：
   skills:
     - "commit-message-helper@1.1.0"

6. beehive upgrade
   → core 检测 drift（如有：返回 conflict 提示 push/discard/abort）
   → 无 drift：直接覆盖安装 + 更新 state
```

### 关键不变量

- ✅ drift 不静默覆盖
- ✅ manifest 找的是项目根（不是 cwd）
- ✅ 状态文件自动更新

---

## 场景 3：项目定制后回灌

**人物**：Bob
**背景**：他在项目里修改了 skill（加了项目特定说明），想回灌给 Alice。

### 工作流

```
1. Bob 编辑了 .trae/skills/commit-message-helper/SKILL.md
   （加了项目特定说明）

2. beehive status
   → 显示 commit-message-helper drift=true

3. beehive push commit-message-helper
   → core 备份 workspace 真源（push.bak）
   → 把 project 端内容覆盖 workspace packages/
   → workspace state 更新
   → Alice 收到提示（外部机制）

4. Alice 看到新内容，整合到 v1.1.1
   → beehive publish commit-message-helper → 1.1.1
```

### 关键不变量

- ✅ push 不丢工作（push.bak 备份）
- ✅ Alice 必须显式接收
- ❌ 不会"自动同步"（push 是显式触发）

---

## 场景 4：AI 辅助 - 查询状态并辅助决策

**人物**：Carol，Copilot 使用者
**背景**：她在 UI 里问 Copilot"我现在的项目状态怎么样"。

### 工作流

```
1. Carol 打开 Copilot，输入"列出所有项目的维护状态"

2. AI 调用 tool: getGlobalMaintenanceSummary
   → core 返回聚合数据（不暴露 absDir）
   → AI 整理成自然语言

3. Carol 看到"Project A 有 2 个 skill drift，Project B 全部 synced"

4. Carol 问"那 Project A 的 skill 1 现在是什么状态"

5. AI 调用 tool: listInstalledSkills + readSkillDoc
   → 读取 skill 详情
   → AI 给出建议："可以 push / discard / abort"

6. Carol 选择"push" → AI 返回 ActionCard
   → ActionCard 展示"将把 skill 1 从 Project A 推回 workspace"
   → Carol 点"确认"
   → 后端执行 push
```

### 关键不变量

- ✅ Tool 不暴露敏感路径
- ✅ 所有写操作经 ActionCard 确认
- ✅ AI 永远不替用户决定
- ✅ 流式响应有超时保护

---

## 场景 5：诊断环境

**人物**：Dave，新接手者
**背景**：他刚配好环境，不确定是否完整。

### 工作流

```
1. beehive doctor
   → 检查 workspace 目录
   → 检查 .trae/skills 目录
   → 检查 manifest 文件
   → 检查 drift 状态
   → 检查 AI 配置
   → 输出诊断报告
```

### 关键不变量

- ✅ doctor 不会"修改"任何东西（只读）
- ❌ 失败时不能"自动修复"（必须用户显式）

---

## 场景 6：AI 配置文件

**人物**：Eve
**背景**：她要给 Copilot 配 OpenAI 兼容服务。

### 工作流

```
1. 打开 UI "AI 配置"对话框

2. 填写：
   - provider: openai
   - baseURL: https://api.openai.com/v1
   - apiKey: sk-xxxx
   - modelName: gpt-4

3. 点击"测试" → POST /api/ai/model-validate
   → 只读验证当前生效配置
   → 返回 { ok, latencyMs, message }

4. 测试通过 → 点击"保存" → PUT /api/ai/config
   → apiKey 入库（脱敏存储）
   → 下次 GET 时回显 ***<last4>
```

### 关键不变量

- ✅ API key 永不回显原值
- ✅ dev/prod model-validate 行为一致
- ❌ 不允许 dev 模式"测试保存"（避免行为分叉）
