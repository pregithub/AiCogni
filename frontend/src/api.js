const API = '/api'

export function getToken() {
  return localStorage.getItem('aicogni_token') || ''
}

export function setToken(token) {
  if (token) localStorage.setItem('aicogni_token', token)
  else localStorage.removeItem('aicogni_token')
}

async function req(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`
  const res = await fetch(API + path, {
    ...opts,
    headers,
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const msg = data?.detail?.message || data?.detail || data?.message || res.statusText
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
    err.status = res.status
    err.data = data
    if (res.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
      setToken('')
      window.dispatchEvent(new CustomEvent('auth:logout'))
    }
    throw err
  }
  return data
}

export const api = {
  // auth
  register: (payload) => req('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => req('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => req('/auth/logout', { method: 'POST' }),
  me: () => req('/auth/me'),

  // admin
  adminStats: () => req('/admin/stats'),
  adminUsers: () => req('/admin/users'),
  adminSubmissions: () => req('/admin/submissions'),
  adminUpdateUser: (id, payload) => req(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adminDeleteUser: (id) => req(`/admin/users/${id}`, { method: 'DELETE' }),
  adminDeleteSubmission: (id) => req(`/admin/submissions/${id}`, { method: 'DELETE' }),

  // forms / projects
  getSchema: (stage) => req(`/forms/${stage}/schema`),
  createProject: (payload) => req('/projects', { method: 'POST', body: JSON.stringify(payload) }),
  getProject: (id) => req(`/projects/${id}`),
  saveDraft: (projectId, stage, payload) => req(`/projects/${projectId}/submissions/${stage}/draft`, { method: 'PUT', body: JSON.stringify({ payload }) }),
  submit: (projectId, stage, payload) => req(`/projects/${projectId}/submissions/${stage}/submit`, { method: 'POST', body: JSON.stringify({ payload }) }),
  getSubmission: (id) => req(`/submissions/${id}`),
  retryPolish: (id) => req(`/submissions/${id}/polish`, { method: 'POST' }),
  acceptPolish: (id) => req(`/submissions/${id}/accept-polish`, { method: 'POST' }),
}
