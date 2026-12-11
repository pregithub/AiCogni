import type { D1Database } from '@cloudflare/workers-types';
import { getCurrentUser } from './session';

// Form schemas - simplified for demo
const SCHEMAS: Record<string, any> = {
  'prompt-design': {
    stage: 'prompt-design',
    fields: [
      { name: 'project_name', label: '项目名称', type: 'text', required: true },
      { name: 'creator_name', label: '创作人/团队', type: 'text', required: true },
      { name: 'project_type', label: '项目类型', type: 'select', options: ['AI助手', '内容生成', '数据分析', '其他'], required: true },
      { name: 'core_task', label: '核心任务描述', type: 'textarea', required: true },
      { name: 'target_users', label: '目标用户', type: 'textarea', required: false },
    ]
  },
  'persona': {
    stage: 'persona',
    fields: [
      { name: 'persona_name', label: '人设名称', type: 'text', required: true },
      { name: 'persona_background', label: '背景故事', type: 'textarea', required: true },
      { name: 'persona_traits', label: '性格特点', type: 'textarea', required: true },
    ]
  },
  'capabilities': {
    stage: 'capabilities',
    fields: [
      { name: 'abilities', label: '能力列表', type: 'textarea', required: true },
      { name: 'limitations', label: '能力限制', type: 'textarea', required: false },
    ]
  },
  'response-style': {
    stage: 'response-style',
    fields: [
      { name: 'tone', label: '语气风格', type: 'select', options: ['专业', '亲切', '幽默', '简洁'], required: true },
      { name: 'format', label: '回复格式', type: 'textarea', required: false },
    ]
  }
};

export const STAGES = Object.keys(SCHEMAS);

export async function handleForms(env: any, path: string, method: string, body: any, request: Request): Promise<Response | null> {
  const db = env.DB;
  
  // Get form schema
  const schemaMatch = path.match(/^\/api\/forms\/(\w+)\/schema$/);
  if (schemaMatch && method === 'GET') {
    const stage = schemaMatch[1];
    if (!SCHEMAS[stage]) return Response.json({ detail: 'Unknown stage' }, { status: 404 });
    return Response.json(SCHEMAS[stage]);
  }
  
  // Get all stages
  if (path === '/api/forms/stages' && method === 'GET') {
    return Response.json({ stages: STAGES });
  }
  
  return null;
}
