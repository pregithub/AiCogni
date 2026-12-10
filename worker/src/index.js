import { STAGES, STAGE_VERSION, loadSchema, validatePayload, getPromptVersion } from "./schemas"
import { polishPayload, buildBaiduPrompt } from "./polish"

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
    await env.DB.prepare("INSERT INTO projects (id, name, owner, project_type, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, body?.name || "", body?.owner || "", body?.project_type || "", ts).run()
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
