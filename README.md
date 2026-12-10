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

线上地址：https://aicogni.patime.workers.dev

首次部署：
```bash
cd frontend && npm run build && cd ..
cd worker && npm install
npx wrangler d1 execute aicogni-db --remote --file=migrations/0001_init.sql
npx wrangler deploy
```

后续更新：重新构建前端后 `cd worker && npx wrangler deploy` 即可。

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
