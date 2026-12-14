# glm-quota — GLM Coding Plan 剩余额度查询

查询智谱 GLM Coding Plan（Lite / Pro / **Max**）API Key 的剩余额度。
零依赖，只需要 Node.js ≥ 18（ZCode 自带），无需安装任何包。

接口与智谱官方 [glm-plan-usage 插件](https://docs.bigmodel.cn/cn/coding-plan/extension/usage-query-plugin)使用的同一套：

```
GET https://open.bigmodel.cn/api/monitor/usage/quota/limit   # 国内（默认）
GET https://api.z.ai/api/monitor/usage/quota/limit           # 国际版（--base zai）
认证头: Authorization: <API Key>   （裸 key，不带 Bearer）
```

## 快速开始

```bash
# 1. 配置 key（一次即可，写到 ~/.glm-quota.key 文件里）
echo "你的APIKey" > ~/.glm-quota.key

# 2. 查询
node glm-quota.mjs
```

Windows 下也可以直接**双击 `glm-quota.cmd`**。

## 输出示例（Max 套餐实测）

```
GLM Coding Plan 额度查询
──────────────────────────────────────────────
平台: 智谱开放平台（国内）  (https://open.bigmodel.cn)
套餐: MAX

积分额度（5 小时窗口）
  ██░░░░░░░░░░░░░░░░░░░░░░░░  6.0% 已用
  已用: 1,899 / 28,000 积分，剩余 26,100
  重置时间: 2026-09-11 21:18:22（约 4 小时 47 分后）

积分额度（每周）
  ░░░░░░░░░░░░░░░░░░░░░░░░░░  1.0% 已用
  已用: 1,899 / 140,000 积分，剩余 138,100
  重置时间: 2026-09-18 16:06:06（约 7 天后）
```

## Key 的三种提供方式（优先级从高到低）

| 方式 | 说明 |
|---|---|
| `--key <KEY>` | 临时指定一次 |
| 环境变量 | `GLM_API_KEY` / `Z_AI_API_KEY` / `ZAI_API_KEY` / `BIGMODEL_API_KEY` / `ANTHROPIC_AUTH_TOKEN` 任一个 |
| `~/.glm-quota.key` | 纯文本文件，第一行写 key（推荐日常使用） |

> 注意：这里填的是 **bigmodel.cn 控制台里开通 Coding Plan 后拿到的 API Key**，
> 不是 ZCode 客户端的 OAuth 登录账号。

## 全部选项

| 选项 | 说明 |
|---|---|
| `--key <KEY>` | 指定 key |
| `--base cn` / `--base zai` | 国内 / 国际版（默认国内；设了 `ANTHROPIC_BASE_URL` 会自动识别） |
| `--json` | 输出接口原始 JSON（便于接其他脚本） |
| `--usage` | 额外显示近 24 小时模型 / 工具用量明细 |
| `--no-color` | 禁用颜色 |
| `-h, --help` | 帮助 |

## 退出码

| 码 | 含义 |
|---|---|
| 0 | 查询成功 |
| 1 | 配置错误 / 网络失败 / key 无效 |
| 3 | 查询成功但 **Token 额度已耗尽**（可用于脚本联动，如额度用尽自动切换 key） |

## 常见问题

- **HTTP 401/403**：key 无效、已删除，或该 key 未绑定 Coding Plan 套餐；国际版账号请加 `--base zai`。
- **额度怎么重置**：Max 套餐为积分制——5 小时窗口 28,000 积分 + 每周 140,000 积分，两项任一耗尽即限流；
  输出中的「重置时间」分别是当前窗口结束时间和每周重置时间。
