const PBKDF2_ITERATIONS = 100000
const SESSION_TTL_DAYS = 30

function b64url(bytes) {
  let s = ""
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function b64urlDecode(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/")
  while (s.length % 4) s += "="
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function fromHex(s) {
  const out = new Uint8Array(s.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16)
  return out
}

export async function hashPassword(password) {
  const enc = new TextEncoder()
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256
  )
  return `pbkdf2$${PBKDF2_ITERATIONS}$${hex(salt)}$${hex(new Uint8Array(bits))}`
}

export async function verifyPassword(password, stored) {
  try {
    const [algo, iterStr, saltHex, hashHex] = String(stored).split("$")
    if (algo !== "pbkdf2") return false
    const iterations = parseInt(iterStr, 10)
    if (!iterations || !saltHex || !hashHex) return false
    const enc = new TextEncoder()
    const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: fromHex(saltHex), iterations, hash: "SHA-256" },
      key,
      hashHex.length * 4
    )
    const calc = fromHex(hex(new Uint8Array(bits)))
    const expect = fromHex(hashHex)
    if (calc.length !== expect.length) return false
    let diff = 0
    for (let i = 0; i < calc.length; i++) diff |= calc[i] ^ expect[i]
    return diff === 0
  } catch {
    return false
  }
}

export function createSessionToken() {
  return b64url(crypto.getRandomValues(new Uint8Array(32)))
}

export function sessionExpiryDate() {
  const d = new Date()
  d.setDate(d.getDate() + SESSION_TTL_DAYS)
  return d.toISOString()
}

export function rowToUser(r) {
  if (!r) return null
  return {
    id: r.id,
    username: r.username,
    email: r.email || "",
    role: r.role || "user",
    created_at: r.created_at,
  }
}

export async function getUserByToken(env, token) {
  if (!token) return null
  const now = new Date().toISOString()
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ?`
  ).bind(token, now).first()
  return rowToUser(row)
}

export function extractToken(request) {
  const auth = request.headers.get("Authorization") || ""
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim()
  const cookie = request.headers.get("Cookie") || ""
  const m = cookie.match(/(?:^|;\s*)aicogni_token=([^;]+)/)
  if (m) return decodeURIComponent(m[1])
  const url = new URL(request.url)
  const q = url.searchParams.get("token")
  return q || null
}

export async function createSession(env, userId) {
  const token = createSessionToken()
  const ts = new Date().toISOString()
  await env.DB.prepare(
    "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).bind(token, userId, sessionExpiryDate(), ts).run()
  return token
}

export async function destroySession(env, token) {
  if (!token) return
  await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run()
}

export async function destroyUserSessions(env, userId) {
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run()
}

export async function countUsers(env) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS c FROM users").first()
  return r?.c ?? 0
}

export function validateUsername(username) {
  const u = String(username || "").trim()
  if (u.length < 3 || u.length > 32) return "用户名长度需为 3–32 个字符"
  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]+$/.test(u)) return "用户名只能包含字母、数字、下划线或中文"
  return null
}

export function validatePassword(password) {
  const p = String(password || "")
  if (p.length < 6) return "密码至少 6 位"
  if (p.length > 128) return "密码过长"
  return null
}
