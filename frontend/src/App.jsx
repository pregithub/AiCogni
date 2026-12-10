import React, { useEffect, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import SchemaForm from './components/SchemaForm'
import DiffView from './components/DiffView'

const STAGES = ['inspiration', 'design', 'test']
const STAGE_META = {
  inspiration: { name: 'AI 灵感卡', desc: '从发现问题，到设计你的第一个 AI 作品。' },
  design: { name: 'AI 设计卡', desc: '把想法告诉 AI，让 AI 帮助你创造。公共信息会自动复用。' },
  test: { name: 'AI 测试卡', desc: '路演前检查作品是否可用，请实际操作一遍。' },
}
const SHARED_KEYS = ['project_name', 'creator_name', 'project_date', 'project_type']

function mergeShared(shared, payload) {
  const out = { ...(payload || {}) }
  for (const k of SHARED_KEYS) if (shared[k] && !out[k]) out[k] = shared[k]
  return out
}
function pickShared(payload) {
  const out = {}
  for (const k of SHARED_KEYS) if (payload?.[k]) out[k] = payload[k]
  return out
}

export default function App() {
  const qc = useQueryClient()
  const [projectId, setProjectId] = useState(() => localStorage.getItem('aicogni_project_id') || '')
  const [step, setStep] = useState(0)
  const [shared, setShared] = useState({ project_name:'', creator_name:'', project_date:'', project_type:'' })
  const [toast, setToast] = useState('')
  const [localDrafts, setLocalDrafts] = useState({}) // stage -> payload

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 1800) }

  // create project if missing
  useEffect(() => {
    if (projectId) return
    api.createProject({}).then(p => {
      localStorage.setItem('aicogni_project_id', p.id)
      setProjectId(p.id)
    }).catch(e => showToast('创建项目失败: ' + e.message))
  }, [projectId])

  const projectQ = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.getProject(projectId),
    enabled: !!projectId,
    refetchInterval: (q) => {
      const subs = q.state.data?.submissions || {}
      return Object.values(subs).some(s => s?.polish_status === 'pending') ? 1500 : false
    }
  })

  const schemas = {
    inspiration: useQuery({ queryKey: ['schema','inspiration'], queryFn: () => api.getSchema('inspiration') }),
    design: useQuery({ queryKey: ['schema','design'], queryFn: () => api.getSchema('design') }),
    test: useQuery({ queryKey: ['schema','test'], queryFn: () => api.getSchema('test') }),
  }

  // hydrate shared from server
  useEffect(() => {
    const subs = projectQ.data?.submissions
    if (!subs) return
    const next = { ...shared }
    for (const s of STAGES) {
      const p = subs[s]?.payload_raw || {}
      for (const k of SHARED_KEYS) if (p[k] && !next[k]) next[k] = p[k]
    }
    setShared(prev => ({ ...prev, ...next }))
  }, [projectQ.data])

  const stage = STAGES[step]
  const schema = schemas[stage].data
  const submission = projectQ.data?.submissions?.[stage]
  const serverPayload = submission?.payload_raw || {}
  const defaults = useMemo(() => mergeShared(shared, localDrafts[stage] || serverPayload), [shared, stage, submission?.updated_at, localDrafts[stage]])

  const saveDraftMut = useMutation({
    mutationFn: (payload) => api.saveDraft(projectId, stage, payload),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['project', projectId] }); showToast('草稿已保存') },
    onError: (e) => showToast('保存失败: ' + e.message)
  })
  const submitMut = useMutation({
    mutationFn: (payload) => api.submit(projectId, stage, payload),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['project', projectId] }); showToast('已提交，正在生成润色提示词…') },
    onError: (e) => {
      const errs = e?.data?.detail?.errors
      if (errs?.length) showToast('校验失败：' + errs[0].path + ' ' + errs[0].message)
      else showToast('提交失败: ' + e.message)
    }
  })
  const retryMut = useMutation({
    mutationFn: (id) => api.retryPolish(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['project', projectId] }); showToast('已触发重试生成') },
  })
  const acceptMut = useMutation({
    mutationFn: (id) => api.acceptPolish(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['project', projectId] }); showToast('已采纳润色结果') },
    onError: (e) => showToast('采纳失败: ' + e.message)
  })

  function onSaveDraft(payload) {
    const nextShared = { ...shared, ...pickShared(payload) }
    setShared(nextShared)
    setLocalDrafts(d => ({ ...d, [stage]: payload }))
    saveDraftMut.mutate(payload)
  }
  function onSubmit(payload) {
    const nextShared = { ...shared, ...pickShared(payload) }
    setShared(nextShared)
    setLocalDrafts(d => ({ ...d, [stage]: payload }))
    submitMut.mutate(payload)
  }

  const sub = submission
  const polishStatus = sub?.polish_status || 'idle'
  const polishBadge = {
    idle: ['muted-status','未触发'],
    pending: ['pending','润色中'],
    done: ['ok','已完成'],
    failed: ['err','失败'],
  }[polishStatus] || ['muted-status', polishStatus]

  return (
    <div className="app">
      <header className="top">
        <div className="brand">AiCogni <span>AI 作品提交表单</span></div>
        <p className="sub">灵感 → 设计 → 测试三阶段提交；提交后自动生成可复制到百度秒答的润色提示词。</p>
        <div className="stepper">
          {STAGES.map((s, i) => (
            <button key={s} className={`step ${i===step?'active':''} ${projectQ.data?.submissions?.[s]?.status==='submitted' && i!==step ? 'done':''}`} onClick={() => setStep(i)} type="button">
              <span className="n">{projectQ.data?.submissions?.[s]?.status==='submitted' && i!==step ? '✓' : i+1}</span>{STAGE_META[s].name}
            </button>
          ))}
        </div>
      </header>

      <div className="layout">
        <main className="main">
          <div className="panel">
            <h2 className="panel-title">{STAGE_META[stage].name}</h2>
            <p className="panel-desc">{STAGE_META[stage].desc}</p>
            {!schema ? <div className="muted">加载表单 schema…</div> :
              <SchemaForm key={stage + ':' + (sub?.updated_at || 'new')} schema={schema} defaultValues={defaults} onSubmit={onSubmit} onSaveDraft={onSaveDraft} />}
            {submitMut.isError && submitMut.error?.data?.detail?.errors && (
              <div className="err-box">
                <b>校验失败</b>
                <ul>{submitMut.error.data.detail.errors.map((e,i)=><li key={i}><code>{e.path}</code>：{e.message}</li>)}</ul>
              </div>
            )}
          </div>

          <div className="panel">
            <h2 className="panel-title">润色后的百度秒答提示词</h2>
            <p className="panel-desc">提交后自动生成。复制后可直接粘贴到百度秒答，让它继续做产品/设计/测试。</p>
            {polishStatus==='pending' && <div className="pending-box"><span className="spinner"></span>正在生成润色提示词…</div>}
            {sub?.polished_prompt ? (
              <>
                <textarea className="prompt-output" readOnly value={sub.polished_prompt} />
                <div className="btns mt-10">
                  <button className="primary" type="button" onClick={async ()=>{ try { await navigator.clipboard.writeText(sub.polished_prompt); showToast('提示词已复制，可粘贴到百度秒答'); } catch { const ta=document.createElement('textarea'); ta.value=sub.polished_prompt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); showToast('提示词已复制，可粘贴到百度秒答'); } }}>一键复制提示词</button>
                  {polishStatus==='failed' && <span className="muted">生成过程有异常，已给出可用版本，可重试。</span>}
                </div>
              </>
            ) : (polishStatus!=='pending' && <div className="muted">提交本卡后，这里会显示润色后的提示词。</div>)}
          </div>
        </main>

        <aside className="side">
          <div className="panel">
            <h2 className="panel-title side-title">提交状态</h2>
            <div className="meta-row"><span className="meta-k">当前阶段</span><span className="meta-v">{STAGE_META[stage].name}</span></div>
            <div className="meta-row"><span className="meta-k">提交</span><span className="meta-v"><span className={`status ${sub?.status==='submitted'?'ok':'draft'}`}><span className="dot"></span>{sub?.status==='submitted'?'已提交':'未提交'}</span></span></div>
            <div className="meta-row"><span className="meta-k">提示词生成</span><span className="meta-v"><span className={`status ${polishBadge[0]}`}><span className="dot"></span>{polishBadge[1]}</span></span></div>
            <div className="meta-row"><span className="meta-k">项目 ID</span><span className="meta-v mono">{projectId || '...'}</span></div>
            {sub?.polish_error && <div className="err-box small"><b>润色失败（已保留原文）</b><div>{sub.polish_error}</div></div>}
            <div className="btns mt-10">
              <button className="secondary small" type="button" disabled={!sub?.id || polishStatus==='pending'} onClick={()=>retryMut.mutate(sub.id)}>重试生成</button>
            </div>
          </div>

          <div className="panel">
            <h2 className="panel-title side-title">使用说明</h2>
            <div className="note">
              <b>百度秒答用法</b><br/>
              1. 填写并提交当前卡片<br/>
              2. 等待“润色后的提示词”生成<br/>
              3. 点击“一键复制提示词”<br/>
              4. 粘贴到百度秒答输入框，直接生成结果
            </div>
          </div>

          <div className="panel">
            <h2 className="panel-title side-title">字段差异（可选查看）</h2>
            {polishStatus==='done' && schema ? (
              <>
                <div className="muted mb-8">以下为字段级润色差异（原文不会自动覆盖）。</div>
                <DiffView schema={schema} raw={sub?.payload_raw||{}} polished={sub?.payload_polished||{}} />
                <div className="btns mt-10">
                  <button className="secondary small" type="button" disabled={polishStatus!=='done'} onClick={()=>acceptMut.mutate(sub.id)}>采纳字段润色</button>
                </div>
              </>
            ) : <div className="muted">提交并完成润色后显示。</div>}
          </div>

          <div className="panel">
            <h2 className="panel-title side-title">说明</h2>
            <div className="note">
              <b>本地 MVP</b><br/>
              · 前端：React + TanStack Query + React Hook Form<br/>
              · 后端：FastAPI + Pydantic/SQLAlchemy + SQLite<br/>
              · 校验：同一份 JSON Schema（前后端共用）<br/>
              · 润色：提交后后台任务；未配置 LLM_API_KEY 时使用本地规则润色兜底
            </div>
          </div>
        </aside>
      </div>

      {toast && <div className="toast show">{toast}</div>}
    </div>
  )
}
