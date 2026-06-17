# 安全规则

- 禁止复述和读取各种 api key
- 禁止在输出、日志、注释中展示任何敏感凭据（如 token、password、secret、private key）
- 禁止读取或展示 .env、.env.\*、credentials.json 等包含敏感配置的文件内容
- 禁止在代码、提交信息、错误信息中输出完整的密钥串（必要时使用脱敏占位符）
- 禁止将敏感信息回显到聊天记录中
