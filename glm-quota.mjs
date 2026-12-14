#!/usr/bin/env node

/**
 * glm-quota — GLM Coding Plan（Lite/Pro/Max）剩余额度查询
 *
 * 零依赖，Node >= 18。接口与智谱官方 glm-plan-usage 插件一致：
 *   GET {base}/api/monitor/usage/quota/limit
 *   认证头：Authorization: <API Key>（不带 Bearer）
 *
 * 用法：
 *   node glm-quota.mjs [--key <KEY>] [--base cn|zai] [--json] [--usage] [--help]
 *
 * Key 读取顺序：
 *   1. --key 参数
 *   2. 环境变量 GLM_API_KEY / Z_AI_API_KEY / ZAI_API_KEY / BIGMODEL_API_KEY / ANTHROPIC_AUTH_TOKEN
 *   3. ~/.glm-quota.key 文件（纯文本，第一行为 key）
 *
 * 退出码：0 正常；1 配置/请求错误；3 Token 额度已耗尽（方便脚本判断）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASES = {
  cn: 'https://open.bigmodel.cn',
  zai: 'https://api.z.ai',
};

const argv = process.argv.slice(2);
const has = (n) => argv.includes(n);
const val = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};

// ---------- 颜色 ----------
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = (s) => c('1', s);
const dim = (s) => c('2', s);
const cyan = (s) => c('36', s);
const red = (s) => c('31', s);

const HELP = `GLM Coding Plan 剩余额度查询

用法: node glm-quota.mjs [选项]

选项:
  --key <KEY>    本次使用的 API Key（也可用环境变量或 ~/.glm-quota.key 文件）
  --base <B>     平台: cn = open.bigmodel.cn（国内，默认）
                       zai = api.z.ai（国际版）
                 也可直接传完整域名，如 --base https://api.z.ai
  --json         输出接口原始 JSON
  --usage        额外查询近 24 小时模型/工具用量明细
  --no-color     禁用颜色
  -h, --help     显示本帮助

Key 读取顺序: --key > 环境变量(GLM_API_KEY/Z_AI_API_KEY/ZAI_API_KEY/BIGMODEL_API_KEY/ANTHROPIC_AUTH_TOKEN) > ~/.glm-quota.key

示例:
  node glm-quota.mjs
  node glm-quota.mjs --key xxx.yyy
  node glm-quota.mjs --base zai
  echo 你的Key > ~/.glm-quota.key   # 配置一次，以后直接运行`;

// ---------- key / base 解析 ----------
function resolveKey() {
  const k = val('--key');
  if (k) return k.trim();
  for (const name of ['GLM_API_KEY', 'Z_AI_API_KEY', 'ZAI_API_KEY', 'BIGMODEL_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) {
    if (process.env[name]) return process.env[name].trim();
  }
  const f = path.join(os.homedir(), '.glm-quota.key');
  try {
    if (fs.existsSync(f)) {
      const first = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/)[0];
      if (first) return first.trim();
    }
  } catch { /* 忽略读取失败 */ }
  return '';
}

function resolveBase() {
  const b = val('--base');
  if (b) {
    if (BASES[b]) return BASES[b];
    if (/^https?:\/\//.test(b)) return b.replace(/\/+$/, '');
    console.error(red(`无法识别的 --base 值: ${b}（可用: cn | zai | 完整域名）`));
    process.exit(1);
  }
  const envBase = process.env.ANTHROPIC_BASE_URL || '';
  if (envBase.includes('api.z.ai')) return BASES.zai;
  return BASES.cn; // 默认国内
}

// ---------- 工具函数 ----------
function fmtTime(v) {
  if (v === null || v === undefined || v === '') return null;
  let n = v;
  if (typeof n === 'string' && /^\d+$/.test(n)) n = Number(n);
  if (typeof n === 'number' && n < 1e12) n *= 1000; // 秒级时间戳转毫秒
  const d = new Date(n);
  if (isNaN(d.getTime())) return String(v);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function colorByPct(pct) {
  if (pct >= 90) return (s) => c('31', s); // 红
  if (pct >= 70) return (s) => c('33', s); // 黄
  return (s) => c('32', s); // 绿
}

// CREDIT_LIMIT 的周期: unit 3=小时, 6=周
function periodLabel(item) {
  if (item.unit === 3 && item.number === 5) return '（5 小时窗口）';
  if (item.unit === 6 && item.number === 1) return '（每周）';
  if (item.unit === 3 && item.number === 1) return '（每小时）';
  if (item.unit === 2 && item.number === 1) return '（每天）';
  if (item.unit === 4 && item.number === 1) return '（每月）';
  return '';
}

function relTime(ts) {
  const diff = Number(ts) - Date.now();
  if (!(diff > 0)) return null;
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `${mins} 分钟后`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 48) return `${h} 小时 ${m} 分后`;
  return `${Math.round(h / 24)} 天后`;
}

const fmtNum = (x) => (typeof x === 'number' ? x.toLocaleString('zh-CN') : x);

function renderBar(pct, width = 26) {
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * width);
  return colorByPct(clamped)(`${'█'.repeat(filled)}${'░'.repeat(width - filled)}`);
}

async function apiGet(url, key, signal) {
  const res = await fetch(url, {
    headers: {
      Authorization: key, // 官方接口要求裸 key，不带 Bearer
      'Accept-Language': 'zh-CN,zh',
      'Content-Type': 'application/json',
    },
    signal,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON 响应 */ }
  return { res, text, json };
}

// ---------- 主流程 ----------
async function main() {
  if (has('-h') || has('--help')) {
    console.log(HELP);
    return;
  }

  const key = resolveKey();
  if (!key) {
    console.error(red('未找到 API Key。三种方式任选其一：'));
    console.error('');
    console.error('  1. 写入文件（推荐，一次配置长期使用）:');
    console.error('       echo 你的Key > ~/.glm-quota.key');
    console.error('  2. 环境变量: GLM_API_KEY / Z_AI_API_KEY / BIGMODEL_API_KEY / ANTHROPIC_AUTH_TOKEN');
    console.error('  3. 临时指定: node glm-quota.mjs --key 你的Key');
    console.error('');
    console.error(dim('注: 这里填的是 bigmodel.cn 控制台里 GLM Coding Plan 的 API Key，'));
    console.error(dim('    不是 ZCode 客户端的 OAuth 登录凭证。'));
    process.exit(1);
  }

  const base = resolveBase();
  const quotaUrl = `${base}/api/monitor/usage/quota/limit`;

  // 官方监控接口偶发 500/超时抖动，自动重试最多 3 次
  let out = null;
  let networkError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) {
      console.error(dim(`第 ${attempt - 1} 次尝试失败，${attempt * 2} 秒后重试...`));
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
    try {
      out = await apiGet(quotaUrl, key, AbortSignal.timeout(15000));
      const biz = out.json ? (out.json.code ?? out.json.status) : undefined;
      const transient = out.res.status >= 500 || [429, 500, 502, 503, 504].includes(biz);
      if (!transient) break; // 已拿到明确结果（成功，或 401 等确定性错误）
    } catch (e) {
      networkError = e; // 超时/网络错误，进入下一次重试
      out = null;
    }
  }
  if (!out) {
    console.error(red(`请求失败: ${networkError?.message || '未知错误'}`));
    console.error(dim(`接口: ${quotaUrl}`));
    process.exit(1);
  }

  const { res, text, json } = out;
  if (!res.ok) {
    const msg = (json && (json.msg || json.message)) || text.slice(0, 300) || '(空响应)';
    console.error(red(`查询失败: HTTP ${res.status} — ${msg}`));
    if (res.status === 401 || res.status === 403) {
      console.error(dim('Key 无效、已删除，或该 Key 未绑定 GLM Coding Plan 套餐。'));
      console.error(dim('若用的是国际版账号，请加 --base zai 重试。'));
    }
    process.exit(1);
  }

  // 该接口用 HTTP 200 包裹业务错误（如 {"code":401,"msg":"...","success":false}），
  // 成功时 code 为 200（也可能缺省），所以只认 success 标志位，不用 code 判断成败
  const bizCode = json ? (json.code ?? json.status) : undefined;
  const bizFailed = !json || json.success === false;
  if (bizFailed) {
    const code = bizCode ?? '无响应';
    const msg = (json && (json.msg || json.message)) || text.slice(0, 300) || '(空响应)';
    console.error(red(`查询失败: code ${code} — ${msg}`));
    if (code === 401 || code === 403) {
      console.error(dim('Key 无效、已过期，或该 Key 未绑定 GLM Coding Plan 套餐。'));
      console.error(dim('若用的是国际版账号，请加 --base zai 重试。'));
    } else if ([429, 500, 502, 503, 504].includes(code) || res.status >= 500) {
      console.error(dim('官方用量接口临时故障（不是 key 的问题），稍后再试；模型对话本身不受影响。'));
    }
    process.exit(1);
  }

  const data = (json && (json.data ?? json)) || {};
  const limits = Array.isArray(data.limits) ? data.limits : [];

  if (has('--json')) {
    console.log(JSON.stringify(json, null, 2));
  } else {
    const platformLabel = base.includes('api.z.ai') ? 'Z.ai 国际版' : '智谱开放平台（国内）';
    console.log('');
    console.log(bold('GLM Coding Plan 额度查询'));
    console.log(dim('─'.repeat(46)));
    console.log(`平台: ${platformLabel}  ${dim(`(${base})`)}`);
    console.log(`套餐: ${cyan(bold(String(data.level || '未知').toUpperCase()))}`);
    console.log('');

    for (const item of limits) {
      const pct = Number(item.percentage ?? 0);
      const remaining = Math.max(0, 100 - pct);

      if (item.type === 'TOKENS_LIMIT') {
        console.log(bold('Token 额度（5 小时滚动窗口）'));
        console.log(`  ${renderBar(pct)}  ${colorByPct(pct)(pct.toFixed(1) + '%')} 已用`);
        const reset = fmtTime(item.nextResetTime);
        console.log(`  剩余: ${colorByPct(pct)(bold(remaining.toFixed(1) + '%'))}${reset ? dim(`    重置时间: ${reset}`) : ''}`);
      } else if (item.type === 'CREDIT_LIMIT') {
        console.log(bold(`积分额度${periodLabel(item)}`));
        console.log(`  ${renderBar(pct)}  ${colorByPct(pct)(pct.toFixed(1) + '%')} 已用`);
        if (item.usage !== undefined) {
          const used = fmtNum(item.currentValue ?? 0);
          const total = fmtNum(item.usage);
          const rem = item.remaining !== undefined ? fmtNum(item.remaining) : null;
          console.log(`  已用: ${used} / ${total} 积分${rem !== null ? `，剩余 ${colorByPct(pct)(bold(rem))}` : ''}`);
        }
        const reset = fmtTime(item.nextResetTime);
        if (reset) {
          const rel = relTime(item.nextResetTime);
          console.log(dim(`  重置时间: ${reset}${rel ? `（约 ${rel}）` : ''}`));
        }
      } else if (item.type === 'TIME_LIMIT') {
        console.log(bold('MCP / 工具额度（自然月）'));
        console.log(`  ${renderBar(pct)}  ${colorByPct(pct)(pct.toFixed(1) + '%')} 已用`);
        console.log(`  剩余: ${colorByPct(pct)(bold(remaining.toFixed(1) + '%'))}`);
        if (item.currentValue !== undefined && item.usage !== undefined) {
          console.log(dim(`  本月用量: ${item.currentUsage ?? item.currentValue} / ${item.usage ?? '?'}`));
        }
        if (Array.isArray(item.usageDetails) && item.usageDetails.length > 0) {
          for (const d of item.usageDetails) {
            const name = d.toolName || d.name || d.model || JSON.stringify(Object.keys(d));
            console.log(dim(`    · ${name}: ${d.usage ?? d.count ?? d.value ?? ''}`));
          }
        }
      } else {
        console.log(bold(`额度项 (${item.type || '未知类型'})`));
        console.log(`  ${renderBar(pct)}  ${pct.toFixed(1)}% 已用`);
      }
      console.log('');
    }

    if (limits.length === 0) {
      console.log(dim('（接口未返回任何额度项）'));
    }
    console.log(dim(`查询时间: ${fmtTime(Date.now())}`));
    console.log('');
  }

  // --usage: 近 24 小时用量明细（模型 / 工具）
  if (has('--usage') && !has('--json')) {
    const now = new Date();
    const fmt = (d) => {
      const p = (x) => String(x).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    };
    const start = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, now.getHours(), 0, 0));
    const end = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 59, 59));
    const qs = `?startTime=${encodeURIComponent(start)}&endTime=${encodeURIComponent(end)}`;

    for (const [label, ep] of [['模型用量', 'model-usage'], ['工具用量', 'tool-usage']]) {
      try {
        const r = await apiGet(`${base}/api/monitor/usage/${ep}${qs}`, key, AbortSignal.timeout(15000));
        if (r.res.ok && r.json) {
          console.log(bold(`近 24 小时${label}`));
          console.log(JSON.stringify(r.json.data ?? r.json, null, 2));
          console.log('');
        } else {
          console.error(dim(`（${label}查询失败: HTTP ${r.res.status}）`));
        }
      } catch (e) {
        console.error(dim(`（${label}查询失败: ${e.message}）`));
      }
    }
  }

  // 额度耗尽时返回退出码 3，方便脚本/定时任务判断
  const tokenLimit = limits.find((x) => x.type === 'TOKENS_LIMIT');
  if (tokenLimit && Number(tokenLimit.percentage ?? 0) >= 100) process.exit(3);
}

main().catch((e) => {
  console.error(red(`发生错误: ${e.message}`));
  process.exit(1);
});
