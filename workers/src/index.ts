import { getDatabase } from './db';
import { hashPassword, verifyPassword, validateUsername, validatePassword } from './auth';
import { createSession, destroySession, extractToken, getCurrentUser } from './session';
import { handleForms, STAGES } from './forms';
import { handleProjects } from './projects';

export interface Env {
  DB: D1Database;
}

const HTML_LOGIN = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AiCogni - 登录</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
    .container { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); width: 100%; max-width: 400px; }
    h1 { text-align: center; margin-bottom: 1.5rem; color: #333; }
    .form-group { margin-bottom: 1rem; }
    label { display: block; margin-bottom: 0.5rem; color: #666; }
    input { width: 100%; padding: 0.75rem; border: 1px solid #ddd; border-radius: 4px; font-size: 1rem; }
    input:focus { outline: none; border-color: #0066ff; }
    button { width: 100%; padding: 0.75rem; background: #0066ff; color: white; border: none; border-radius: 4px; font-size: 1rem; cursor: pointer; }
    button:hover { background: #0052cc; }
    .error { color: #dc3545; font-size: 0.875rem; margin-top: 0.5rem; }
    .switch { text-align: center; margin-top: 1rem; }
    .switch a { color: #0066ff; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <h1>登录</h1>
    <form id="loginForm">
      <div class="form-group">
        <label>用户名</label>
        <input type="text" name="username" required>
      </div>
      <div class="form-group">
        <label>密码</label>
        <input type="password" name="password" required>
      </div>
      <div class="error" id="error"></div>
      <button type="submit">登录</button>
    </form>
    <div class="switch">
      还没有账号？ <a href="/register">注册</a>
    </div>
  </div>
  <script>
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.get('username'), password: form.get('password') })
      });
      if (!res.ok) {
        const data = await res.json();
        document.getElementById('error').textContent = data.detail || data.message || '登录失败';
        return;
      }
      const data = await res.json();
      localStorage.setItem('aicogni_token', data.token);
      window.location.href = '/';
    });
  </script>
</body>
</html>
`;

const HTML_REGISTER = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AiCogni - 注册</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
    .container { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); width: 100%; max-width: 400px; }
    h1 { text-align: center; margin-bottom: 1.5rem; color: #333; }
    .form-group { margin-bottom: 1rem; }
    label { display: block; margin-bottom: 0.5rem; color: #666; }
    input { width: 100%; padding: 0.75rem; border: 1px solid #ddd; border-radius: 4px; font-size: 1rem; }
    input:focus { outline: none; border-color: #0066ff; }
    button { width: 100%; padding: 0.75rem; background: #0066ff; color: white; border: none; border-radius: 4px; font-size: 1rem; cursor: pointer; }
    button:hover { background: #0052cc; }
    .error { color: #dc3545; font-size: 0.875rem; margin-top: 0.5rem; }
    .switch { text-align: center; margin-top: 1rem; }
    .switch a { color: #0066ff; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <h1>注册</h1>
    <form id="registerForm">
      <div class="form-group">
        <label>用户名</label>
        <input type="text" name="username" required minlength="3" maxlength="32">
      </div>
      <div class="form-group">
        <label>邮箱（可选）</label>
        <input type="email" name="email">
      </div>
      <div class="form-group">
        <label>密码</label>
        <input type="password" name="password" required minlength="6">
      </div>
      <div class="error" id="error"></div>
      <button type="submit">注册</button>
    </form>
    <div class="switch">
      已有账号？ <a href="/login">登录</a>
    </div>
  </div>
  <script>
    document.getElementById('registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.get('username'), email: form.get('email'), password: form.get('password') })
      });
      if (!res.ok) {
        const data = await res.json();
        document.getElementById('error').textContent = data.detail || data.message || '注册失败';
        return;
      }
      const data = await res.json();
      localStorage.setItem('aicogni_token', data.token);
      window.location.href = '/';
    });
  </script>
</body>
</html>
`;

const HTML_ADMIN = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>管理员后台 - AiCogni</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; }
    .header { background: #333; color: white; padding: 1rem 2rem; display: flex; justify-content: space-between; align-items: center; }
    .header h1 { font-size: 1.25rem; }
    .header a { color: #aaa; text-decoration: none; margin-left: 1rem; }
    .container { max-width: 1200px; margin: 0 auto; padding: 2rem; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
    .stat { background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .stat h3 { color: #666; font-size: 0.875rem; font-weight: normal; }
    .stat .value { font-size: 2rem; font-weight: bold; color: #333; }
    .card { background: white; padding: 1.5rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 1.5rem; }
    .card h2 { margin-bottom: 1rem; font-size: 1.25rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 0.75rem; text-align: left; border-bottom: 1px solid #eee; }
    th { font-weight: 600; color: #666; }
    .btn { padding: 0.5rem 1rem; border: none; border-radius: 4px; cursor: pointer; font-size: 0.875rem; }
    .btn-danger { background: #dc3545; color: white; }
    .tab-buttons { display: flex; gap: 0.5rem; margin-bottom: 1rem; }
    .tab-btn { padding: 0.5rem 1rem; border: 1px solid #ddd; background: white; cursor: pointer; }
    .tab-btn.active { background: #0066ff; color: white; border-color: #0066ff; }
    .tab-content { display: none; }
    .tab-content.active { display: block; }
  </style>
</head>
<body>
  <div class="header">
    <h1>管理员后台</h1>
    <div>
      <span id="userInfo"></span>
      <a href="#" id="logoutBtn">登出</a>
    </div>
  </div>
  <div class="container">
    <div class="stats">
      <div class="stat"><h3>用户数</h3><div class="value" id="userCount">-</div></div>
      <div class="stat"><h3>项目数</h3><div class="value" id="projectCount">-</div></div>
      <div class="stat"><h3>提交数</h3><div class="value" id="submissionCount">-</div></div>
    </div>
    <div class="card">
      <div class="tab-buttons">
        <button class="tab-btn active" data-tab="users">用户管理</button>
        <button class="tab-btn" data-tab="submissions">所有提交</button>
      </div>
      <div id="users" class="tab-content active">
        <table>
          <thead><tr><th>ID</th><th>用户名</th><th>邮箱</th><th>角色</th><th>创建时间</th><th>操作</th></tr></thead>
          <tbody id="usersTable"></tbody>
        </table>
      </div>
      <div id="submissions" class="tab-content">
        <table>
          <thead><tr><th>ID</th><th>项目</th><th>阶段</th><th>状态</th><th>提交时间</th><th>操作</th></tr></thead>
          <tbody id="submissionsTable"></tbody>
        </table>
      </div>
    </div>
  </div>
  <script>
    const token = localStorage.getItem('aicogni_token');
    if (!token) { window.location.href = '/login'; throw new Error('No token'); }
    
    async function api(path, opts = {}) {
      const res = await fetch('/api' + path, { ...opts, headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token, ...opts.headers } });
      if (res.status === 401) { localStorage.removeItem('aicogni_token'); window.location.href = '/login'; throw new Error('Unauthorized'); }
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    }
    
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.add('active');
      });
    });
    
    document.getElementById('logoutBtn').addEventListener('click', async (e) => {
      e.preventDefault();
      try { await api('/auth/logout', { method: 'POST' }); } catch {}
      localStorage.removeItem('aicogni_token');
      window.location.href = '/login';
    });
    
    async function loadStats() {
      const stats = await api('/admin/stats');
      document.getElementById('userCount').textContent = stats.users;
      document.getElementById('projectCount').textContent = stats.projects;
      document.getElementById('submissionCount').textContent = stats.submissions;
    }
    
    async function loadUsers() {
      const { users } = await api('/admin/users');
      document.getElementById('usersTable').innerHTML = users.map(u => \`
        <tr>
          <td>\${u.id.slice(0,8)}</td>
          <td>\${u.username}</td>
          <td>\${u.email || '-'}</td>
          <td>\${u.role}</td>
          <td>\${u.created_at ? new Date(u.created_at).toLocaleDateString() : '-'}</td>
          <td>\${u.role !== 'admin' ? \`<button class="btn btn-danger" onclick="deleteUser('\${u.id}')">删除</button>\` : ''}</td>
        </tr>
      \`).join('');
    }
    
    async function loadSubmissions() {
      const { submissions } = await api('/admin/submissions');
      document.getElementById('submissionsTable').innerHTML = submissions.map(s => \`
        <tr>
          <td>\${s.id.slice(0,8)}</td>
          <td>\${s.project_name || '-'}</td>
          <td>\${s.stage}</td>
          <td>\${s.status}</td>
          <td>\${s.submitted_at ? new Date(s.submitted_at).toLocaleString() : '-'}</td>
          <td><button class="btn" onclick="viewSubmission('\${s.id}')">查看</button></td>
        </tr>
      \`).join('');
    }
    
    async function deleteUser(id) {
      if (!confirm('确定删除该用户？')) return;
      await api('/admin/users/' + id, { method: 'DELETE' });
      loadUsers(); loadStats();
    }
    
    async function viewSubmission(id) {
      const sub = await api('/submissions/' + id);
      alert('提示词内容:\\n' + JSON.stringify(sub.payload_raw, null, 2));
    }
    
    (async () => {
      try {
        const { user } = await api('/auth/me');
        document.getElementById('userInfo').textContent = user.username + ' (' + user.role + ')';
        await loadStats();
        await loadUsers();
        await loadSubmissions();
      } catch (e) { console.error(e); alert('加载失败: ' + e.message); }
    })();
  </script>
</body>
</html>
`;

async function handleAuth(env: Env, path: string, method: string, body: any, request: Request) {
  const db = getDatabase(env.DB);
  
  if (path === '/api/auth/register' && method === 'POST') {
    const { username, email, password } = body;
    const uErr = validateUsername(username);
    if (uErr) return Response.json({ detail: uErr }, { status: 400 });
    const pErr = validatePassword(password);
    if (pErr) return Response.json({ detail: pErr }, { status: 400 });
    
    const existing = await db.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
    if (existing) return Response.json({ detail: '用户名已存在' }, { status: 409 });
    
    const countResult = await db.prepare('SELECT COUNT(*) as c FROM users').first() as any;
    const role = countResult.c === 0 ? 'admin' : 'user';
    const id = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    
    await db.prepare('INSERT INTO users (id, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')
      .bind(id, username, email || null, passwordHash, role).run();
    
    const token = await createSession(db, id);
    return Response.json({
      token,
      user: { id, username, email: email || '', role, created_at: new Date().toISOString() }
    }, { status: 201 });
  }
  
  if (path === '/api/auth/login' && method === 'POST') {
    const { username, password } = body;
    if (!username || !password) return Response.json({ detail: '请输入用户名和密码' }, { status: 400 });
    
    const user = await db.prepare('SELECT * FROM users WHERE username = ?').bind(username).first() as any;
    if (!user || !verifyPassword(password, user.password_hash)) {
      return Response.json({ detail: '用户名或密码错误' }, { status: 401 });
    }
    
    const token = await createSession(db, user.id);
    return Response.json({
      token,
      user: { id: user.id, username: user.username, email: user.email || '', role: user.role, created_at: user.created_at }
    });
  }
  
  if (path === '/api/auth/logout' && method === 'POST') {
    const token = extractToken(request);
    if (token) await destroySession(db, token);
    return Response.json({ ok: true });
  }
  
  if (path === '/api/auth/me' && method === 'GET') {
    const user = await getCurrentUser(db, request);
    if (!user) return Response.json({ detail: '未登录' }, { status: 401 });
    return Response.json({ user });
  }
  
  return null;
}

async function handleAdmin(env: Env, path: string, method: string, body: any, request: Request) {
  const db = getDatabase(env.DB);
  const user = await getCurrentUser(db, request);
  if (!user || user.role !== 'admin') return Response.json({ detail: '需要管理员权限' }, { status: 403 });
  
  if (path === '/api/admin/stats' && method === 'GET') {
    const users = await db.prepare('SELECT COUNT(*) as c FROM users').first() as any;
    const projects = await db.prepare('SELECT COUNT(*) as c FROM projects').first() as any;
    const submissions = await db.prepare('SELECT COUNT(*) as c FROM submissions').first() as any;
    const submitted = await db.prepare("SELECT COUNT(*) as c FROM submissions WHERE status = 'submitted'").first() as any;
    return Response.json({ users: users.c, projects: projects.c, submissions: submissions.c, submitted: submitted.c });
  }
  
  if (path === '/api/admin/users' && method === 'GET') {
    const users = await db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as any[];
    const result = [];
    for (const u of users) {
      const projCount = await db.prepare('SELECT COUNT(*) as c FROM projects WHERE user_id = ?').bind(u.id).first() as any;
      result.push({ id: u.id, username: u.username, email: u.email || '', role: u.role, created_at: u.created_at, project_count: projCount.c });
    }
    return Response.json({ users: result });
  }
  
  if (path === '/api/admin/submissions' && method === 'GET') {
    const subs = await db.prepare(`
      SELECT s.*, p.name as project_name 
      FROM submissions s 
      LEFT JOIN projects p ON s.project_id = p.id 
      ORDER BY s.updated_at DESC LIMIT 100
    `).all() as any[];
    return Response.json({ submissions: subs.map(s => ({ ...s, payload_raw: JSON.parse(s.payload_raw || '{}') })) });
  }
  
  if (path === '/api/admin/users' && method === 'POST') {
    const { username, email, password } = body;
    const uErr = validateUsername(username);
    if (uErr) return Response.json({ detail: uErr }, { status: 400 });
    const pErr = validatePassword(password);
    if (pErr) return Response.json({ detail: pErr }, { status: 400 });
    
    const id = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    await db.prepare('INSERT INTO users (id, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')
      .bind(id, username, email || null, passwordHash, 'user').run();
    
    return Response.json({ user: { id, username, email: email || '', role: 'user', created_at: new Date().toISOString() } }, { status: 201 });
  }
  
  const userMatch = path.match(/^\/api\/admin\/users\/(.+)$/);
  if (userMatch) {
    const userId = userMatch[1];
    
    if (method === 'DELETE') {
      if (userId === user.id) return Response.json({ detail: '不能删除自己' }, { status: 400 });
      await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
      await db.prepare('UPDATE projects SET user_id = NULL WHERE user_id = ?').bind(userId).run();
      await db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
      return Response.json({ ok: true });
    }
    
    if (method === 'PATCH') {
      const { role, email, password } = body;
      if (role !== undefined) {
        if (role !== 'admin' && role !== 'user') return Response.json({ detail: '无效角色' }, { status: 400 });
        if (userId === user.id && role !== 'admin') return Response.json({ detail: '不能取消自己的管理员权限' }, { status: 400 });
        await db.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, userId).run();
      }
      if (email !== undefined) await db.prepare('UPDATE users SET email = ? WHERE id = ?').bind(email, userId).run();
      if (password) {
        const pErr = validatePassword(password);
        if (pErr) return Response.json({ detail: pErr }, { status: 400 });
        const passwordHash = hashPassword(password);
        await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(passwordHash, userId).run();
        await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
      }
      const updated = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first() as any;
      return Response.json({ user: { id: updated.id, username: updated.username, email: updated.email || '', role: updated.role, created_at: updated.created_at } });
    }
  }
  
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    
    // Static HTML pages
    if (method === 'GET' && path === '/login') return new Response(HTML_LOGIN, { headers: { 'Content-Type': 'text/html' } });
    if (method === 'GET' && path === '/register') return new Response(HTML_REGISTER, { headers: { 'Content-Type': 'text/html' } });
    if (method === 'GET' && path === '/admin') return new Response(HTML_ADMIN, { headers: { 'Content-Type': 'text/html' } });
    
    // API routes
    if (path.startsWith('/api/')) {
      let body: any = null;
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        try { body = await request.json(); } catch { body = {}; }
      }
      
      // Auth routes
      if (path.startsWith('/api/auth/')) {
        const result = await handleAuth(env, path, method, body, request);
        if (result) return result;
      }
      
      // Admin routes
      if (path.startsWith('/api/admin/')) {
        const result = await handleAdmin(env, path, method, body, request);
        if (result) return result;
      }
      
      // Forms & Projects routes
      const formResult = await handleForms(env, path, method, body, request);
      if (formResult) return formResult;
      
      const projectResult = await handleProjects(env, path, method, body, request);
      if (projectResult) return projectResult;
    }
    
    return Response.json({ detail: 'Not found' }, { status: 404 });
  },
};
