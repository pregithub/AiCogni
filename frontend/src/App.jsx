import React, { useEffect, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import SchemaForm from './components/SchemaForm'
import DiffView from './components/DiffView'

const STAGES = ['inspiration', 'design', 'test', 'roadshow']
const STAGE_META = {
  inspiration: { name: 'AI 灵感卡', desc: '从发现问题，到设计你的第一个 AI 作品。' },
  design: { name: 'AI 设计卡', desc: '把想法告诉 AI，让 AI 帮助你创造。公共信息会自动复用。' },
  test: { name: 'AI 测试卡', desc: '路演前检查作品是否可用，请实际操作一遍。' },
  roadshow: { name: 'AI 路演卡', desc: '把作品讲给评委听：2–3 分钟说清做了什么、为什么做、怎么用。' },
}
const SHARED_KEYS = ['project_name', 'creator_name', 'project_date', 'project_type']

const TEST_DATA = {
  inspiration: {
    project_name: '错题本助手',
    creator_name: '张小明',
    project_date: '2026-12-10',
    project_type: 'AI工具',
    inspiration_source: ['真实问题', '观察他人'],
    inspiration_detail: '我和同学在刷题时经常反复做错同一类题目，但不知道问题出在哪，也不知道该补哪块知识。',
    problem: '高中生在日常刷题时，遇到错题反复出错、无法定位薄弱知识点的麻烦，需要一个能分析错因并给出针对性练习的工具。',
    why: '错题重复发生很常见，会浪费大量刷题时间；如果能精准定位薄弱点并推荐练习，可以明显提升学习效率和提分效果。'
  },
  design: {
    project_name: '错题本助手',
    creator_name: '张小明',
    project_date: '2026-12-10',
    project_type: 'AI工具',
    one_liner: '我想创造一个AI错题本助手，帮助高中生解决错题反复出错、找不到薄弱知识点的问题。',
    user_age: '15-18岁',
    user_role: '高中生',
    user_scene: '学生做完作业或练习后，把错题拍照或录入系统，系统分析错因并推荐同类练习题。',
    feature1_name: '错题分析',
    feature1_what: '识别错题内容，分析错误原因并归类到对应知识点。',
    feature1_how: '用户上传错题照片或输入题目与自己的答案，点击“分析错因”即可查看结果。',
    feature2_name: '针对性练习推荐',
    feature2_what: '根据薄弱知识点推荐难度合适的同类练习题。',
    feature2_how: '用户在错因报告页点击“生成练习”，系统返回5道针对性题目并支持在线作答。',
    feature3_name: '学习进度追踪',
    feature3_what: '统计错题类型、掌握情况和进步趋势。',
    feature3_how: '用户进入“我的报告”页面查看本周错题分布、已掌握知识点和待加强清单。',
    ai_capability: ['AI视觉识别', 'AI分析判断', 'AI内容生成'],
    ai_name: '小析老师',
    ai_role: '学习诊断助手',
    ai_does: '识别错题、分析错因、归类知识点，并生成针对性练习与学习建议。',
    flow_input: '用户上传错题图片或输入题目文本、自己的答案和年级学科信息。',
    flow_ai: 'AI识别题目内容，判断错误原因，匹配知识点并生成练习题与建议。',
    flow_output: '用户获得错因分析报告、薄弱知识点标签、针对性练习题和学习建议。',
    page_home: '展示产品介绍、上传错题入口、最近分析记录。',
    page_feature: '错题上传与分析页面，显示识别结果、错因和知识点。',
    page_result: '展示分析报告、推荐练习题和学习进度总结。',
    style: ['简洁高级', '科技未来'],
    color_pref: '蓝白色系',
    style_ref: 'Notion、夸克学习工具',
    ai_prompt: ''
  },
  roadshow: {
    project_name: '错题本助手',
    creator_name: '张小明',
    project_date: '2026-12-10',
    project_type: 'AI工具',
    self_intro: '大家好，我是张小明，今天带来的是一个帮高中生用好错题的小工具。',
    one_liner: '它是一个AI错题本助手，帮助高中生分析错因、找到薄弱知识点，并推荐针对性练习。',
    problem_found: '我和同学刷题时经常反复做错同一类题，但不知道问题出在哪，也不知道该补哪块知识。',
    problem_scene: '每天晚上做完作业、整理错题的时候',
    help_target: '想认真提分、但不知道怎么高效利用错题的高中生',
    step_first: '把错题拍照或输入题目和我的答案',
    step_then: '点击“分析错因”，AI识别题目、判断错因并归类知识点',
    final_result: '一份错因分析报告和5道针对性练习题',
    core_feature: '上传一道错题，马上得到清晰的错因分析和同类练习推荐。',
    core_value: '少刷重复题，把时间花在真正的薄弱点上。',
    feature_status: '基本可以使用，还有小问题',
    ai_tools: ['DeepSeek', '豆包'],
    ai_help: ['找灵感', '写代码', '修改 Bug'],
    ai_other: '',
    ai_decision: '我决定第一版只做“拍照识别错因”这一个功能，先把最核心的体验做好。',
    big_problem: '一开始上传模糊图片识别会失败，用户也不知道为什么。',
    solution: '我加了“分析中”状态提示和失败重试入口，并限制图片清晰度提示。',
    improvement: '把错因报告做得更直观，并支持一键生成一周练习计划。',
    improvement_reason: '这是用户最想要的下一步，也最能体现产品的长期价值。',
    rehearsal_check: ['作品已经提前打开', '核心功能可以正常运行', '演示数据已经准备好', '知道第一句话讲什么', '知道演示哪个功能', '不讲所有功能，只讲最重要的一个', '出现 Bug 也继续往下讲', '控制在 2–3 分钟内'],
    five_lines: '1. 我发现了刷题反复错同类题的问题 / 2. 我做了AI错题本助手 / 3. 拍照上传就能看错因 / 4. 我用AI写代码、找Bug / 5. 下一步做一周练习计划'
  },
  test: {
    project_name: '错题本助手',
    tester_name: '李同学',
    test_date: '2026-12-10',
    test_status: 'yellow',
    helps_who: '帮助高中生快速定位错题原因并获得针对性练习。',
    one_thing: '上传一道错题后，获得清晰的错因分析和推荐练习。',
    core_check: ['作品可以正常打开', '首页/开始页面可以正常使用', '按钮可以正常点击', '输入内容后可以正常提交', '核心功能可以正常运行', '从开始到结束可以完整走通一次'],
    core_pass: '有问题',
    core_issues: '偶尔上传模糊图片时识别失败，没有给出明确的重新上传提示。',
    ux_check: ['看得懂这是做什么的', '知道第一步点哪里', '知道下一步怎么操作', '最后能够看到结果'],
    ux_stuck: '用户在上传后不确定要等待多久，缺少“分析中”状态提示。',
    abnormal_try: ['空输入点击', '超长输入', '刷新重来'],
    abnormal_seen: ['按钮没反应'],
    abnormal_issues: '空输入点击“分析”时按钮无反馈，用户不知道需要先输入内容。',
    precheck: ['演示设备正常', '网络正常', '演示数据准备好', '完整跑通', '无明显错别字'],
    final_result: 'yellow'
  }
}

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
  const [formKey, setFormKey] = useState(0)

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
    retry: false,
    refetchInterval: (q) => {
      const subs = q.state.data?.submissions || {}
      return Object.values(subs).some(s => s?.polish_status === 'pending') ? 1500 : false
    }
  })

  useEffect(() => {
    const err = projectQ.error
    if (projectId && err && (err.status === 404 || String(err.message||'').includes('Project not found'))) {
      localStorage.removeItem('aicogni_project_id')
      qc.removeQueries({ queryKey: ['project', projectId] })
      setProjectId('')
      showToast('本地项目不存在，已自动创建新项目')
    }
  }, [projectQ.error, projectId])

  const schemas = {
    inspiration: useQuery({ queryKey: ['schema','inspiration'], queryFn: () => api.getSchema('inspiration') }),
    design: useQuery({ queryKey: ['schema','design'], queryFn: () => api.getSchema('design') }),
    test: useQuery({ queryKey: ['schema','test'], queryFn: () => api.getSchema('test') }),
    roadshow: useQuery({ queryKey: ['schema','roadshow'], queryFn: () => api.getSchema('roadshow') }),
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

  async function ensureProject() {
    if (!projectId) {
      const p = await api.createProject({})
      localStorage.setItem('aicogni_project_id', p.id)
      setProjectId(p.id)
      return p.id
    }
    return projectId
  }

  const saveDraftMut = useMutation({
    mutationFn: async (payload) => {
      let pid = await ensureProject()
      try { return await api.saveDraft(pid, stage, payload) }
      catch (e) {
        if (e.status === 404) {
          const p = await api.createProject({})
          localStorage.setItem('aicogni_project_id', p.id); setProjectId(p.id); pid = p.id
          return await api.saveDraft(pid, stage, payload)
        }
        throw e
      }
    },
    onSuccess: (data) => { setProjectId(data.project_id); qc.invalidateQueries({ queryKey: ['project', data.project_id] }); showToast('草稿已保存') },
    onError: (e) => showToast('保存失败: ' + e.message)
  })
  const submitMut = useMutation({
    mutationFn: async (payload) => {
      let pid = await ensureProject()
      try { return await api.submit(pid, stage, payload) }
      catch (e) {
        if (e.status === 404) {
          const p = await api.createProject({})
          localStorage.setItem('aicogni_project_id', p.id); setProjectId(p.id); pid = p.id
          return await api.submit(pid, stage, payload)
        }
        throw e
      }
    },
    onSuccess: (data) => { setProjectId(data.project_id); qc.invalidateQueries({ queryKey: ['project', data.project_id] }); showToast('已提交，正在生成润色提示词…') },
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

  function fillTestData() {
    const data = TEST_DATA[stage]
    setShared(prev => ({ ...prev, ...pickShared(data) }))
    setLocalDrafts(d => ({ ...d, [stage]: data }))
    setFormKey(k => k + 1)
    showToast('已填充测试数据')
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
        <p className="sub">灵感 → 设计 → 测试 → 路演四阶段提交；提交后自动生成可复制到百度秒答的润色提示词。</p>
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
            <div className="panel-head">
              <div>
                <h2 className="panel-title">{STAGE_META[stage].name}</h2>
                <p className="panel-desc">{STAGE_META[stage].desc}</p>
              </div>
              <button type="button" className="secondary small test-data-btn" onClick={fillTestData}>填充测试数据</button>
            </div>
            {!schema ? <div className="muted">加载表单 schema…</div> :
              <SchemaForm key={stage + ':' + (sub?.updated_at || 'new') + ':' + formKey} schema={schema} defaultValues={defaults} onSubmit={onSubmit} onSaveDraft={onSaveDraft} />}
            {submitMut.isError && submitMut.error?.data?.detail?.errors && (
              <div className="err-box">
                <b>校验失败</b>
                <ul>{submitMut.error.data.detail.errors.map((e,i)=><li key={i}><code>{e.path}</code>：{e.message}</li>)}</ul>
              </div>
            )}
          </div>

          <div className="panel">
            <h2 className="panel-title">润色后的百度秒答提示词</h2>
            <p className="panel-desc">提交后自动生成。复制后可直接粘贴到百度秒答，让它继续做产品/设计/测试/路演。</p>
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
              <b>语音输入</b><br/>
              不方便打字？点击输入框右侧（文本框右上角）的麦克风，说话即可自动转成文字。<br/>
              需使用 Chrome / Edge 并允许麦克风权限。<br/><br/>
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
