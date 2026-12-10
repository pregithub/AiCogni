const API = '/api'

async function req(path, opts = {}) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const msg = data?.detail?.message || data?.detail || data?.message || res.statusText
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const api = {
  getSchema: (stage) => req(`/forms/${stage}/schema`),
  createProject: (payload) => req('/projects', { method: 'POST', body: JSON.stringify(payload) }),
  getProject: (id) => req(`/projects/${id}`),
  saveDraft: (projectId, stage, payload) => req(`/projects/${projectId}/submissions/${stage}/draft`, { method: 'PUT', body: JSON.stringify({ payload }) }),
  submit: (projectId, stage, payload) => req(`/projects/${projectId}/submissions/${stage}/submit`, { method: 'POST', body: JSON.stringify({ payload }) }),
  getSubmission: (id) => req(`/submissions/${id}`),
  retryPolish: (id) => req(`/submissions/${id}/polish`, { method: 'POST' }),
  acceptPolish: (id) => req(`/submissions/${id}/accept-polish`, { method: 'POST' }),
}
