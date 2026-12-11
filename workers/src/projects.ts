import type { D1Database } from '@cloudflare/workers-types';
import { getCurrentUser } from './session';
import { STAGES } from './forms';

const STAGE_VERSION = '1.0';

function getPromptVersion(stage: string): string {
  return `${stage}-v1`;
}

export async function handleProjects(env: any, path: string, method: string, body: any, request: Request): Promise<Response | null> {
  const db = env.DB;
  
  // Create project
  if (path === '/api/projects' && method === 'POST') {
    const user = await getCurrentUser(db, request);
    const { name, owner, project_type } = body;
    const id = crypto.randomUUID();
    
    await db.prepare(`
      INSERT INTO projects (id, name, owner, project_type, user_id)
      VALUES (?, ?, ?, ?, ?)
    `).bind(id, name, owner, project_type, user?.id || null).run();
    
    // Create submissions for all stages
    for (const stage of STAGES) {
      const subId = crypto.randomUUID();
      await db.prepare(`
        INSERT INTO submissions (id, project_id, stage, schema_version, status, payload_raw)
        VALUES (?, ?, ?, ?, 'draft', '{}')
      `).bind(subId, id, stage, STAGE_VERSION).run();
    }
    
    return Response.json({ id, name, owner, project_type, user_id: user?.id || null }, { status: 201 });
  }
  
  // Get project
  const projectMatch = path.match(/^\/api\/projects\/(.+)$/);
  if (projectMatch && method === 'GET') {
    const projectId = projectMatch[1];
    const project = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(projectId).first() as any;
    if (!project) return Response.json({ detail: 'Project not found' }, { status: 404 });
    
    const submissions = await db.prepare('SELECT * FROM submissions WHERE project_id = ?').bind(projectId).all() as any[];
    const byStage: any = {};
    for (const stage of STAGES) {
      const sub = submissions.find(s => s.stage === stage);
      byStage[stage] = sub || null;
    }
    
    return Response.json({ project, submissions: byStage });
  }
  
  // Save draft
  const draftMatch = path.match(/^\/api\/projects\/(.+)\/submissions\/(\w+)\/draft$/);
  if (draftMatch && method === 'PUT') {
    const [_, projectId, stage] = draftMatch;
    const { payload } = body;
    
    const existing = await db.prepare('SELECT id FROM submissions WHERE project_id = ? AND stage = ?')
      .bind(projectId, stage).first() as any;
    
    if (existing) {
      await db.prepare('UPDATE submissions SET payload_raw = ?, updated_at = datetime("now") WHERE id = ?')
        .bind(JSON.stringify(payload || {}), existing.id).run();
    } else {
      const subId = crypto.randomUUID();
      await db.prepare(`
        INSERT INTO submissions (id, project_id, stage, schema_version, status, payload_raw)
        VALUES (?, ?, ?, ?, 'draft', ?)
      `).bind(subId, projectId, stage, STAGE_VERSION, JSON.stringify(payload || {})).run();
    }
    
    // Update project meta from shared fields
    if (payload?.project_name || payload?.creator_name || payload?.project_type) {
      const updates: string[] = [];
      const values: any[] = [];
      if (payload.project_name) { updates.push('name = ?'); values.push(payload.project_name); }
      if (payload.creator_name) { updates.push('owner = ?'); values.push(payload.creator_name); }
      if (payload.project_type) { updates.push('project_type = ?'); values.push(payload.project_type); }
      if (updates.length > 0) {
        values.push(projectId);
        await db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).bind(...values).run();
      }
    }
    
    return Response.json({ ok: true });
  }
  
  // Submit
  const submitMatch = path.match(/^\/api\/projects\/(.+)\/submissions\/(\w+)\/submit$/);
  if (submitMatch && method === 'POST') {
    const [_, projectId, stage] = submitMatch;
    const { payload } = body;
    
    const existing = await db.prepare('SELECT id FROM submissions WHERE project_id = ? AND stage = ?')
      .bind(projectId, stage).first() as any;
    
    const subId = existing?.id || crypto.randomUUID();
    const submittedAt = new Date().toISOString();
    const promptVersion = getPromptVersion(stage);
    
    if (existing) {
      await db.prepare(`
        UPDATE submissions SET 
          payload_raw = ?, status = 'submitted', submitted_at = ?, 
          updated_at = datetime('now'), prompt_version = ?, polish_status = 'pending'
        WHERE id = ?
      `).bind(JSON.stringify(payload || {}), submittedAt, promptVersion, subId).run();
    } else {
      await db.prepare(`
        INSERT INTO submissions (id, project_id, stage, schema_version, status, payload_raw, submitted_at, prompt_version, polish_status)
        VALUES (?, ?, ?, ?, 'submitted', ?, ?, ?, 'pending')
      `).bind(subId, projectId, stage, STAGE_VERSION, JSON.stringify(payload || {}), submittedAt, promptVersion).run();
    }
    
    // Update project meta
    if (payload?.project_name || payload?.creator_name || payload?.project_type) {
      const updates: string[] = [];
      const values: any[] = [];
      if (payload.project_name) { updates.push('name = ?'); values.push(payload.project_name); }
      if (payload.creator_name) { updates.push('owner = ?'); values.push(payload.creator_name); }
      if (payload.project_type) { updates.push('project_type = ?'); values.push(payload.project_type); }
      if (updates.length > 0) {
        values.push(projectId);
        await db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).bind(...values).run();
      }
    }
    
    return Response.json({ id: subId, project_id: projectId, stage, status: 'submitted' });
  }
  
  // Get submission
  const subMatch = path.match(/^\/api\/submissions\/(.+)$/);
  if (subMatch && method === 'GET') {
    const subId = subMatch[1];
    const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
    if (!sub) return Response.json({ detail: 'Submission not found' }, { status: 404 });
    sub.payload_raw = JSON.parse(sub.payload_raw || '{}');
    sub.payload_polished = sub.payload_polished ? JSON.parse(sub.payload_polished) : null;
    return Response.json(sub);
  }
  
  return null;
}
