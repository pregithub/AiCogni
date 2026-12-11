import { STAGES, STAGE_VERSION, loadSchema, validatePayload, getPromptVersion } from "./schemas"
import { polishPayload, buildBaiduPrompt } from "./polish"
import {
  hashPassword, verifyPassword, getUserByToken, extractToken,
  createSession, destroySession, destroyUserSessions, rowToUser,
  countUsers, validateUsername, validatePassword,
} from "./auth"

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  })
}

function err(status, message, extra) {
  return json({ detail: extra ? { message, ...extra } : message }, status)
}

function now() {
  return new Date().toISOString()
}

function uid() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12)
}

function rowToProject(r) {
  if (!r) return null
  return {
    id: r.id,
    name: r.name || "",
    owner: r.owner || "",
    project_type: r.project_type || "",
    created_at: r.created_at,
  }
}

function parseJson(s) {
  if (!s) return null
  try { return JSON.parse(s) } catch { return null }
}

function rowToSubmission(r) {
  if (!r) return null
  return {
    id: r.id,
    project_id: r.project_id,
    stage: r.stage,
    schema_version: r.schema_version,
    status: r.status,
    payload_raw: parseJson(r.payload_raw) || {},
    payload_polished: parseJson(r.payload_polished),
    polish_status: r.polish_status,
    polish_error: r.polish_error || null,
    model: r.model || null,
    prompt_version: r.prompt_version || null,
    polished_prompt: r.polished_prompt || null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    submitted_at: r.submitted_at || null,
  }
}

async function getProjectRow(env, id) {
  return await env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first()
}

async function getSubmissionRow(env, id) {
  return await env.DB.prepare("SELECT * FROM submissions WHERE id = ?").bind(id).first()
}

async function getSubmissionRowByStage(env, projectId, stage) {
  return await env.DB.prepare("SELECT * FROM submissions WHERE project_id = ? AND stage = ?").bind(projectId, stage).first()
}

async function ensureSubmission(env, projectId, stage) {
  const existing = await getSubmissionRowByStage(env, projectId, stage)
  if (existing) return existing
  const id = uid()
  const ts = now()
  await env.DB.prepare(
    "INSERT INTO submissions (id, project_id, stage, schema_version, status, payload_raw, polish_status, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', '{}', 'idle', ?, ?)"
  ).bind(id, projectId, stage, STAGE_VERSION, ts, ts).run()
  return await getSubmissionRow(env, id)
}

async function runPolish(env, submissionId) {
  const row = await getSubmissionRow(env, submissionId)
  if (!row) return
  const stage = row.stage
  const raw = parseJson(row.payload_raw) || {}
  await env.DB.prepare(
    "UPDATE submissions SET polish_status='pending', polish_error=NULL, prompt_version=?, model=?, updated_at=? WHERE id=?"
  ).bind(getPromptVersion(stage), env.LLM_MODEL || "mock-local", now(), submissionId).run()

  let polished = null
  let status = "done"
  let error = null
  let prompt = null
  try {
    polished = await polishPayload(stage, raw, env)
    const errors = validatePayload(stage, polished)
    if (errors.length) {
      polished = mergeIntoRaw(raw, polished)
      const errors2 = validatePayload(stage, polished)
      if (errors2.length) throw new Error("Polished result failed schema validation: " + JSON.stringify(errors2.slice(0, 3)))
    }
    prompt = buildBaiduPrompt(stage, polished)
  } catch (e) {
    status = "failed"
    error = String(e).slice(0, 1000)
    prompt = buildBaiduPrompt(stage, raw)
    polished = null
  }

  await env.DB.prepare(
    "UPDATE submissions SET payload_polished=?, polished_prompt=?, polish_status=?, polish_error=?, updated_at=? WHERE id=?"
  ).bind(polished ? JSON.stringify(polished) : null, prompt, status, error, now(), submissionId).run()
}

function mergeIntoRaw(raw, polished) {
  const merged = { ...raw }
  for (const [k, v] of Object.entries(polished || {})) {
    if (!(k in merged)) continue
    if (Array.isArray(merged[k])) merged[k] = Array.isArray(v) ? v : merged[k]
    else if (typeof merged[k] === "string") merged[k] = typeof v === "string" ? v : merged[k]
    else merged[k] = v
  }
  return merged
}

async function handleApi(request, env, ctx, url) {
  const method = request.method
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean)

  if (method === "OPTIONS") return new Response(null, { headers: CORS })
  if (parts[0] === "health") return json({ ok: true })

  // ---- Auth ----
  if (parts[0] === "auth") {
    const token = extractToken(request)
    const currentUser = await getUserByToken(env, token)

    // POST /api/auth/register
    if (parts[1] === "register" && method === "POST") {
      let body = {}
      try { body = await request.json() } catch {}
      const username = String(body?.username || "").trim()
      const password = String(body?.password || "")
      const email = String(body?.email || "").trim()
      const uErr = validateUsername(username)
      if (uErr) return err(400, uErr)
      const pErr = validatePassword(password)
      if (pErr) return err(400, pErr)
      const existing = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first()
      if (existing) return err(409, "用户名已存在")
      const id = uid()
      const ts = now()
      const role = (await countUsers(env)) === 0 ? "admin" : "user"
      const pwHash = await hashPassword(password)
      await env.DB.prepare(
        "INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(id, username, email, pwHash, role, ts, ts).run()
      const sessionToken = await createSession(env, id)
      const user = rowToUser(await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first())
      return json({ token: sessionToken, user }, 201)
    }

    // POST /api/auth/login
    if (parts[1] === "login" && method === "POST") {
      let body = {}
      try { body = await request.json() } catch {}
      const username = String(body?.username || "").trim()
      const password = String(body?.password || "")
      if (!username || !password) return err(400, "请输入用户名和密码")
      const row = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(username).first()
      if (!row || !(await verifyPassword(password, row.password_hash))) {
        return err(401, "用户名或密码错误")
      }
      const sessionToken = await createSession(env, row.id)
      return json({ token: sessionToken, user: rowToUser(row) })
    }

    // POST /api/auth/logout
    if (parts[1] === "logout" && method === "POST") {
      if (!token) return err(401, "未登录")
      await destroySession(env, token)
      return json({ ok: true })
    }

    // GET /api/auth/me
    if (parts[1] === "me" && method === "GET") {
      if (!currentUser) return err(401, "未登录")
      return json({ user: currentUser })
    }

    return err(404, "Not found")
  }

  // ---- Admin ----
  if (parts[0] === "admin") {
    const token = extractToken(request)
    const currentUser = await getUserByToken(env, token)
    if (!currentUser) return err(401, "未登录")
    if (currentUser.role !== "admin") return err(403, "需要管理员权限")

    // GET /api/admin/stats
    if (parts[1] === "stats" && method === "GET") {
      const users = await env.DB.prepare("SELECT COUNT(*) AS c FROM users").first()
      const projects = await env.DB.prepare("SELECT COUNT(*) AS c FROM projects").first()
      const submissions = await env.DB.prepare("SELECT COUNT(*) AS c FROM submissions").first()
      const submitted = await env.DB.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'submitted'").first()
      return json({
        users: users?.c ?? 0,
        projects: projects?.c ?? 0,
        submissions: submissions?.c ?? 0,
        submitted: submitted?.c ?? 0,
      })
    }

    // GET /api/admin/users
    if (parts[1] === "users" && parts.length === 2 && method === "GET") {
      const rows = await env.DB.prepare(
        `SELECT u.id, u.username, u.email, u.role, u.created_at,
                (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS project_count
         FROM users u ORDER BY u.created_at ASC`
      ).all()
      return json({ users: (rows.results || []).map(r => ({
        id: r.id,
        username: r.username,
        email: r.email || "",
        role: r.role,
        created_at: r.created_at,
        project_count: r.project_count ?? 0,
      })) })
    }

    // PATCH /api/admin/users/:id
    if (parts[1] === "users" && parts[2] && method === "PATCH") {
      const targetId = parts[2]
      const target = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(targetId).first()
      if (!target) return err(404, "用户不存在")
      let body = {}
      try { body = await request.json() } catch {}

      if (body?.role !== undefined) {
        if (!["admin", "user"].includes(body.role)) return err(400, "无效角色")
        if (targetId === currentUser.id && body.role !== "admin") {
          return err(400, "不能取消自己的管理员权限")
        }
        await env.DB.prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?")
          .bind(body.role, now(), targetId).run()
      }
      if (body?.email !== undefined) {
        await env.DB.prepare("UPDATE users SET email = ?, updated_at = ? WHERE id = ?")
          .bind(String(body.email || "").trim(), now(), targetId).run()
      }
      if (body?.password) {
        const pErr = validatePassword(body.password)
        if (pErr) return err(400, pErr)
        const pwHash = await hashPassword(String(body.password))
        await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
          .bind(pwHash, now(), targetId).run()
        await destroyUserSessions(env, targetId)
      }
      const updated = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(targetId).first()
      return json({ user: rowToUser(updated) })
    }

    // DELETE /api/admin/users/:id
    if (parts[1] === "users" && parts[2] && method === "DELETE") {
      const targetId = parts[2]
      if (targetId === currentUser.id) return err(400, "不能删除自己")
      const target = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(targetId).first()
      if (!target) return err(404, "用户不存在")
      await destroyUserSessions(env, targetId)
      await env.DB.prepare("UPDATE projects SET user_id = NULL WHERE user_id = ?").bind(targetId).run()
      await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(targetId).run()
      return json({ ok: true })
    }

    return err(404, "Not found")
  }

  // GET /api/forms/:stage/schema
  if (parts[0] === "forms" && parts[1] && parts[2] === "schema" && method === "GET") {
    if (!STAGES.includes(parts[1])) return err(404, "Unknown stage")
    return json(loadSchema(parts[1]))
  }

  // POST /api/projects
  if (parts[0] === "projects" && parts.length === 1 && method === "POST") {
    let body = {}
    try { body = await request.json() } catch {}
    const id = uid()
    const ts = now()
    const token = extractToken(request)
    const currentUser = await getUserByToken(env, token)
    const userId = currentUser?.id || null
    await env.DB.prepare("INSERT INTO projects (id, name, owner, project_type, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, body?.name || "", body?.owner || "", body?.project_type || "", ts, userId).run()
    for (const stage of STAGES) await ensureSubmission(env, id, stage)
    return json(rowToProject(await getProjectRow(env, id)))
  }

  // /api/projects/:id
  if (parts[0] === "projects" && parts[1]) {
    const projectId = parts[1]
    const project = await getProjectRow(env, projectId)
    if (!project) return err(404, "Project not found")

    // GET /api/projects/:id
    if (parts.length === 2 && method === "GET") {
      const submissions = {}
      for (const stage of STAGES) submissions[stage] = rowToSubmission(await ensureSubmission(env, projectId, stage))
      return json({ project: rowToProject(project), submissions })
    }

    // /api/projects/:id/submissions/:stage/{draft,submit}
    if (parts[2] === "submissions" && parts[3]) {
      const stage = parts[3]
      if (!STAGES.includes(stage)) return err(404, "Unknown stage")
      const action = parts[4]
      let body = {}
      try { body = await request.json() } catch {}
      const sub = await ensureSubmission(env, projectId, stage)
      const ts = now()

      if (action === "draft" && method === "PUT") {
        const payload = body?.payload || {}
        await env.DB.prepare("UPDATE submissions SET payload_raw=?, updated_at=?, status=CASE WHEN status='submitted' THEN status ELSE 'draft' END WHERE id=?")
          .bind(JSON.stringify(payload), ts, sub.id).run()
        await syncProjectMeta(env, projectId, payload)
        return json(rowToSubmission(await getSubmissionRow(env, sub.id)))
      }

      if (action === "submit" && method === "POST") {
        const payload = body?.payload || {}
        const errors = validatePayload(stage, payload)
        if (errors.length) return err(422, "表单校验失败", { errors })
        await env.DB.prepare(
          "UPDATE submissions SET payload_raw=?, status='submitted', submitted_at=?, updated_at=?, polish_status='pending', polish_error=NULL, payload_polished=NULL, polished_prompt=NULL, prompt_version=?, model=? WHERE id=?"
        ).bind(JSON.stringify(payload), ts, ts, getPromptVersion(stage), env.LLM_MODEL || "mock-local", sub.id).run()
        await syncProjectMeta(env, projectId, payload)
        ctx.waitUntil(runPolish(env, sub.id))
        return json(rowToSubmission(await getSubmissionRow(env, sub.id)))
      }
    }
  }

  // /api/submissions/:id...
  if (parts[0] === "submissions" && parts[1]) {
    const subId = parts[1]
    const row = await getSubmissionRow(env, subId)
    if (!row) return err(404, "Submission not found")

    if (parts.length === 2 && method === "GET") return json(rowToSubmission(row))

    if (parts[2] === "polish" && method === "POST") {
      const raw = parseJson(row.payload_raw) || {}
      if (!Object.keys(raw).length) return err(400, "No raw payload to polish")
      await env.DB.prepare("UPDATE submissions SET polish_status='pending', polish_error=NULL, updated_at=? WHERE id=?").bind(now(), subId).run()
      ctx.waitUntil(runPolish(env, subId))
      return json(rowToSubmission(await getSubmissionRow(env, subId)))
    }

    if (parts[2] === "accept-polish" && method === "POST") {
      const polished = parseJson(row.payload_polished)
      if (row.polish_status !== "done" || !polished) return err(400, "No polished payload to accept")
      const errors = validatePayload(row.stage, polished)
      if (errors.length) return err(422, "Polished payload invalid", { errors })
      await env.DB.prepare("UPDATE submissions SET payload_raw=?, updated_at=? WHERE id=?").bind(JSON.stringify(polished), now(), subId).run()
      return json(rowToSubmission(await getSubmissionRow(env, subId)))
    }
  }

  return err(404, "Not found")
}

async function syncProjectMeta(env, projectId, payload) {
  const p = payload || {}
  if (!p.project_name && !p.creator_name && !p.project_type) return
  await env.DB.prepare("UPDATE projects SET name=?, owner=?, project_type=? WHERE id=?")
    .bind(p.project_name || "", p.creator_name || "", p.project_type || "", projectId).run()
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname.startsWith("/api")) {
      try {
        return await handleApi(request, env, ctx, url)
      } catch (e) {
        return err(500, String(e && e.message ? e.message : e))
      }
    }
    try {
      const res = await env.ASSETS.fetch(request)
      if (res.status !== 404) return res
    } catch (e) {
      // fall through to SPA shell
    }
    const indexUrl = new URL("/index.html", url)
    return env.ASSETS.fetch(new Request(indexUrl.toString(), request))
  },
}
