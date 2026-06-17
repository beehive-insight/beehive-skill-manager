# Tasks · 任务总览

> "现在该做什么 / 怎么算做完"的入口。
> 所有任务卡片遵循 [./templates/task-template.md](./templates/task-template.md)。
>
> ## 文档地图
>
> | 入口 | 作用 |
> |---|---|
> | [current-sprint.md](./current-sprint.md) | 当前 sprint 任务清单（P0/P1/P2） |
> | [backlog.md](./backlog.md) | 候补任务（来自 [../design/03-roadmap.md](../design/03-roadmap.md)） |
> | [done/](./done/) | 已完成任务归档（按月） |
> | [templates/task-template.md](./templates/task-template.md) | 任务卡片模板 |
>
> ## 使用方式
>
> 1. **新任务**：复制 [templates/task-template.md](./templates/task-template.md) → 命名 `TASK-YYYY-MM-DD-XXX-<slug>.md` → 放当前 sprint 或 backlog
> 2. **接手者**：从 [current-sprint.md](./current-sprint.md) 选 P0 任务 → 读任务卡片 → 完成后归档
> 3. **完成**：把状态改为 ✅，归档到 `done/YYYY-MM/`，更新 sprint 索引
>
> ## 任务命名规范
>
> ```
> TASK-YYYY-MM-DD-NNN-<slug>.md
>
> YYYY-MM-DD：创建日期
> NNN：当日序号（001 起）
> slug：kebab-case 简短描述
> ```
>
> 示例：`TASK-2026-07-08-001-fix-server-tsc.md`
