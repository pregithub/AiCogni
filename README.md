# AiCogni

AI 作品提交表单 MVP：灵感卡 / 设计卡 / 测试卡 / 路演卡四阶段提交，提交后触发 LLM 润色并支持差异对比采纳。

## 结构
- `frontend/`：React + Vite + TanStack Query + React Hook Form（按 JSON Schema 渲染）
- `backend/`：FastAPI + Pydantic/SQLAlchemy + SQLite（同一份 JSON Schema 校验，可选本地运行时）
- `worker/`：Cloudflare Workers + D1 版 API（线上部署用，接口与 backend 等价，同时托管前端静态资源）
- `shared/form_schemas/`：三张卡的 schema 源文件（后端/前端/Worker 共用）
- `prototype/`：最初静态原型
- `docs/`：原始 Word 卡片

## 本地运行
### 1) 后端
```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # 可选，配置 LLM_API_KEY 启用真实润色
PYTHONPATH=. uvicorn app.main:app --reload --port 8000
```

### 2) 前端
```bash
cd frontend
npm install
npm run dev
```

浏览器打开：http://localhost:5173

## Cloudflare 部署（生产）
前端与 API 同源部署在一个 Worker 上，前端请求相对路径 `/api` 无需额外配置。

线上地址（推荐，国内可访问）：https://aicg.pages.dev
Worker 直连地址（部分网络会被拦截）：https://aicogni.patime.workers.dev

架构：`pages/functions/api/[[path]].js` 反向代理 `/api/*` 到 Worker，静态资源由 Cloudflare Pages 托管，
因此前端仍是同源请求。

首次部署：
```bash
cd frontend && npm run build && cd ..
cd worker && npm install
npx wrangler d1 execute aicogni-db --remote --file=migrations/0001_init.sql
npx wrangler deploy           # 部署 API Worker
cd ../pages
npx wrangler pages project create aicg --production-branch main   # 仅首次
npx wrangler pages deploy ../frontend/dist --project-name aicg --branch main
```

后续更新：
```bash
cd frontend && npm run build && cd ../pages
npx wrangler pages deploy ../frontend/dist --project-name aicg --branch main
```
若只改后端，`cd worker && npx wrangler deploy`。

`proxy/` 为可选的自定义域名反代 Worker（如 `a.okbots.cn`），需在持有 okbots.cn 的 Cloudflare 账号下部署。

配置项：`worker/wrangler.toml` 中的 `DB`（D1）与 `ASSETS`（前端静态资源）绑定。如需真实 LLM 润色：
```bash
cd worker && npx wrangler secret put LLM_API_KEY
# 可选：LLM_BASE_URL / LLM_MODEL / LLM_TIMEOUT / LLM_RETRIES
```
未配置密钥时自动使用本地规则润色兜底。

## LLM 润色
- 未配置 `LLM_API_KEY`：使用本地规则润色兜底（不改事实，仅规范表达）。
- 配置 `LLM_API_KEY` + `LLM_BASE_URL` + `LLM_MODEL`：调用 OpenAI-compatible 接口润色。
- 润色结果会再次做 JSON Schema 校验；失败则降级保留原文并标记失败，可重试。

## API
- `GET /api/forms/{stage}/schema`
- `POST /api/projects`
- `GET /api/projects/{id}`
- `PUT /api/projects/{id}/submissions/{stage}/draft`
- `POST /api/projects/{id}/submissions/{stage}/submit`
- `GET /api/submissions/{id}`
- `POST /api/submissions/{id}/polish`
- `POST /api/submissions/{id}/accept-polish`
