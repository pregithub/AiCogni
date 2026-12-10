import { loadSchema, getPromptVersion } from "./schemas"

function join(v) {
  if (!v) return ""
  if (Array.isArray(v)) return v.filter(Boolean).join("、")
  return String(v)
}

export function buildBaiduPrompt(stage, p) {
  p = p || {}
  const name = p.project_name || "未命名项目"
  const ptype = p.project_type || "AI作品"
  const creator = p.creator_name || "创作者"

  if (stage === "inspiration") {
    return `# 角色
你是一位资深AI产品顾问，擅长把早期想法打磨成可落地的产品方案。

# 任务
基于以下《AI灵感卡》信息，帮我把这个想法细化为一个可执行的MVP方案。

# 灵感卡信息
- 项目名称：${name}
- 创作者：${creator}
- 作品类型：${ptype}
- 灵感来源：${join(p.inspiration_source) || "未填写"}
- 灵感说明：${p.inspiration_detail || "未填写"}
- 核心问题（谁+遇到什么麻烦+需要什么帮助）：${p.problem || "未填写"}
- 为什么值得解决：${p.why || "未填写"}

# 输出要求
1. 一句话产品定义（给谁、解决什么问题、提供什么价值）
2. 目标用户画像与典型使用场景（2-3个）
3. MVP核心功能清单（不超过3个），每个说明：功能名/用户怎么用/预期结果
4. 建议的AI能力与实现思路（不编造不存在的事实）
5. 下一步7天可执行计划
请直接输出方案内容，结构清晰，可直接用于继续做产品设计。`
  }

  if (stage === "design") {
    const features = []
    for (const i of [1, 2, 3]) {
      const n = p[`feature${i}_name`]
      if (n) features.push(`${i}. ${n}\n   - 它可以：${p[`feature${i}_what`] || "未填写"}\n   - 用户如何使用：${p[`feature${i}_how`] || "未填写"}`)
    }
    const featuresText = features.join("\n") || "未填写"

    let spec
    if (ptype === "AI游戏") {
      spec = [`- 游戏目标：${p.game_goal || "未填写"}`, `- 游戏规则：${p.game_rules || "未填写"}`, `- 玩家角色：${p.game_player || "未填写"}`, `- AI角色：${p.game_ai || "未填写"}`]
    } else if (ptype === "AI智能体 Agent") {
      spec = [`- 智能体名称：${p.agent_name || "未填写"}`, `- 核心任务：${p.agent_task || "未填写"}`, `- 工作步骤：${p.agent_steps || "未填写"}`]
    } else {
      spec = [`- 首页：${p.page_home || "未填写"}`, `- 功能页：${p.page_feature || "未填写"}`, `- 结果页：${p.page_result || "未填写"}`]
    }

    return `# 角色
你是一位资深AI产品设计与原型实现专家。

# 任务
请根据以下《AI设计卡（AI创造说明书）》信息，直接产出一个可运行的MVP方案与实现结果（优先给出可直接使用的页面/代码/交互说明）。

# 设计卡信息
- 项目名称：${name}
- 创作者：${creator}
- 作品类型：${ptype}
- 一句话介绍：${p.one_liner || "未填写"}

## 目标用户
- 用户年龄：${p.user_age || "未填写"}
- 用户身份：${p.user_role || "未填写"}
- 使用场景：${p.user_scene || "未填写"}

## 核心功能（最多3个）
${featuresText}

## AI能力
- 选用能力：${join(p.ai_capability) || "未填写"}
- AI角色名：${p.ai_name || "未填写"}
- AI身份：${p.ai_role || "未填写"}
- AI会做什么：${p.ai_does || "未填写"}

## 用户使用流程
- 用户输入：${p.flow_input || "未填写"}
- AI处理：${p.flow_ai || "未填写"}
- 输出结果：${p.flow_output || "未填写"}

## 专项设计
${spec.join("\n")}

## 视觉风格
- 风格：${join(p.style) || "未填写"}
- 颜色偏好：${p.color_pref || "未填写"}
- 参考风格：${p.style_ref || "未填写"}

# 输出要求
1. 先给出MVP信息架构与页面/模块清单
2. 按核心功能给出可运行的实现（前端页面/交互/必要逻辑）
3. 异常与空状态处理
4. 运行说明与演示路径
5. 不要编造未提供的事实；信息缺失处用“待补充”标注并给出合理默认方案。
${p.ai_prompt ? "补充要求：" + p.ai_prompt : ""}`
  }

  if (stage === "roadshow") {
    return `# 角色
你是一位资深路演教练与 Demo Day 评委，擅长帮助创作者在 2–3 分钟内把作品讲清楚、讲动人。

# 任务
基于以下《AI路演卡》信息，输出一份可直接照读的 2–3 分钟路演稿，并附临场问答准备。

# 路演卡信息
- 作品名称：${name}
- 创作者：${creator}
- 作品类型：${ptype}
- 开场：${p.self_intro || "未填写"}
- 一句话介绍：${p.one_liner || "未填写"}

## 为什么做这个作品
- 发现的问题 / 想法：${p.problem_found || "未填写"}
- 通常发生在：${p.problem_scene || "未填写"}
- 希望帮助：${p.help_target || "未填写"}

## 作品怎么用
- 第一步：${p.step_first || "未填写"}
- 然后：${p.step_then || "未填写"}
- 最后可以得到：${p.final_result || "未填写"}

## 最重要的功能
- 核心功能：${p.core_feature || "未填写"}
- 帮助用户：${p.core_value || "未填写"}
- 当前状态：${p.feature_status || "未填写"}

## AI 使用
- 使用的 AI：${join(p.ai_tools) || "未填写"}
- AI 主要帮助：${join(p.ai_help) || "未填写"}
- 其他：${p.ai_other || "未填写"}
- 我自己的重要决定：${p.ai_decision || "未填写"}

## 最大困难
- 困难：${p.big_problem || "未填写"}
- 解决：${p.solution || "未填写"}

## 如果再给我一天
- 最想改进：${p.improvement || "未填写"}
- 因为：${p.improvement_reason || "未填写"}

## 路演前检查（供参考，不必念出）
- 已完成检查：${join(p.rehearsal_check) || "未填写"}
- 5 句话速记：${p.five_lines || "未填写"}

# 输出要求
1. 开场（约 10 秒）：打招呼 + 名字 + 作品名 + 一句话介绍
2. 问题与用户（约 20 秒）：谁在什么场景遇到什么问题
3. 现场演示（约 60–90 秒）：只讲最核心的一个功能，给出“第一步→然后→最后得到”的演示脚本
4. AI 如何帮助我（约 20 秒）：用了哪些 AI、帮了什么、我自己做了什么决定
5. 困难与解决（约 15 秒）
6. 下一步改进（约 10 秒）
7. 结束语（约 5 秒）：以上就是我的作品《${name}》，谢谢大家
8. 附：可能被问到的 3 个问题及简短回答
要求：口语化、短句、有节奏；控制在 2–3 分钟；不编造事实，信息缺失处标注“待补充”。`
  }

  const resultMap = { green: "🟢 可以展示", yellow: "🟡 修完再展示", red: "🔴 暂停展示" }
  const current = p.test_status || p.final_result
  return `# 角色
你是一位资深QA测试与产品验收专家。

# 任务
基于以下《AI测试卡（Demo Day）》信息，输出一份可执行的测试结论与修复建议。

# 测试卡信息
- 作品名称：${name}
- 测试人：${p.tester_name || "未填写"}
- 测试时间：${p.test_date || "未填写"}
- 当前状态：${resultMap[current] || current || "未填写"}
- 作品帮助谁：${p.helps_who || "未填写"}
- 用户最需要完成的一件事：${p.one_thing || "未填写"}

## 核心功能测试
- 已通过检查：${join(p.core_check) || "未填写"}
- 核心功能是否通过：${p.core_pass || "未填写"}
- 发现的问题：${p.core_issues || "未填写"}

## 用户操作测试
- 已通过检查：${join(p.ux_check) || "未填写"}
- 用户卡住的地方：${p.ux_stuck || "未填写"}

## 异常测试
- 尝试过的操作：${join(p.abnormal_try) || "未填写"}
- 出现的问题类型：${join(p.abnormal_seen) || "未填写"}
- 问题记录：${p.abnormal_issues || "未填写"}

## 展示前检查
- 已完成：${join(p.precheck) || "未填写"}
- 最终结论：${resultMap[p.final_result] || p.final_result || "未填写"}

# 输出要求
1. 测试结论（是否达到Demo Day展示标准）与理由
2. 按优先级P0/P1/P2列出问题清单（现象/影响/复现/建议修复）
3. 可直接执行的修复步骤（按先后顺序）
4. 回归测试清单（勾选项）
5. 给出路演前最后5分钟检查脚本
请基于提供信息，不要编造未出现的问题；信息不足处标注“待补充”。`
}

function tidy(s) {
  return typeof s === "string" ? s.trim().split(/\s+/).join(" ") : s
}

export function mockPolish(stage, payload) {
  const out = JSON.parse(JSON.stringify(payload || {}))
  for (const k of Object.keys(out)) if (typeof out[k] === "string") out[k] = tidy(out[k])
  if (stage === "inspiration" && out.problem && !out.why) {
    out.why = "建议补充：说明该问题的影响人数、发生频率，以及解决后带来的具体收益。"
  }
  if (stage === "roadshow") {
    if (out.one_liner && !out.one_liner.endsWith("。")) out.one_liner += "。"
    if (!out.five_lines) {
      out.five_lines = [
        `1. 我发现了：${out.problem_found || "待补充"}`,
        `2. 我做了：${out.project_name || "待补充"}`,
        `3. 使用方式：${out.step_first || "待补充"}`,
        `4. AI 帮助：${join(out.ai_help) || "待补充"}`,
        `5. 下一步：${out.improvement || "待补充"}`,
      ].join(" / ")
    }
  }
  if (stage === "design") {
    if (out.one_liner && !out.one_liner.endsWith("。")) out.one_liner += "。"
    if (!out.ai_prompt) {
      out.ai_prompt = `请根据以上AI创造说明书，帮助我创造一个完整的${out.project_type || "AI"}作品「${out.project_name || "该作品"}」。要求：1. 实现核心功能 2. 优先完成MVP版本 3. 保证作品可以运行 4. 界面简单易用 5. 符合目标用户需求。`
    }
  }
  out._polish_note = "mock-polish: LLM_API_KEY 未配置，已做本地规则润色；配置后可启用大模型润色。"
  return out
}

function buildMessages(stage, payload) {
  const schema = loadSchema(stage)
  const props = {}
  for (const [k, v] of Object.entries(schema.properties || {})) props[k] = { type: v.type, title: v.title }
  const system = "你是严谨的中文内容润色助手。你的任务是对用户提交的表单内容进行润色与补全表达，使其更清晰、具体、可执行，但不得编造事实、不得改变用户原意、不得虚构数据。若信息不足，保留原文并用‘建议补充：…’的方式给出简短建议。只输出JSON对象，不要输出markdown，不要输出解释。"
  const stageHint = {
    inspiration: "这是AI灵感卡，重点润色：问题定义、价值说明、表述清晰度。",
    design: "这是AI设计卡，重点润色：一句话定义、用户场景、功能描述、AI能力与流程一致性。",
    test: "这是AI测试卡，重点润色：问题记录、复现描述、结论表述的客观性。",
    roadshow: "这是AI路演卡，重点润色：口语化表达、路演节奏、核心功能聚焦，让 2–3 分钟讲清楚作品。",
  }[stage]
  const user = {
    task: "polish_form_payload",
    stage,
    prompt_version: getPromptVersion(stage),
    rules: ["保持字段结构不变，key必须与原payload一致", "只润色字符串字段；数组/枚举字段原样保留", "不要新增字段，不要删除字段", "不要编造用户没提到的事实"],
    field_schema: props,
    payload,
  }
  return [
    { role: "system", content: system + stageHint },
    { role: "user", content: JSON.stringify(user) },
  ]
}

function mergePreservingTypes(raw, polished) {
  const merged = {}
  for (const [k, rawV] of Object.entries(raw || {})) {
    const pv = polished?.[k]
    if (Array.isArray(rawV)) merged[k] = Array.isArray(pv) ? pv : rawV
    else if (typeof rawV === "string") merged[k] = typeof pv === "string" ? pv : rawV
    else merged[k] = pv === undefined ? rawV : pv
  }
  for (const [k, v] of Object.entries(raw || {})) if (!(k in merged)) merged[k] = v
  return merged
}

export async function polishPayload(stage, payload, env) {
  const apiKey = env.LLM_API_KEY
  if (!apiKey) return mockPolish(stage, payload)

  const baseUrl = (env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "")
  const model = env.LLM_MODEL || "gpt-4o-mini"
  const timeoutMs = Number(env.LLM_TIMEOUT || 20) * 1000
  const retries = Number(env.LLM_RETRIES || 2)
  let lastErr = null

  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, temperature: 0.2, response_format: { type: "json_object" }, messages: buildMessages(stage, payload) }),
        signal: ctrl.signal,
      })
      if (!resp.ok) throw new Error(`LLM HTTP ${resp.status}`)
      const data = await resp.json()
      const content = data?.choices?.[0]?.message?.content
      const polished = JSON.parse(content)
      if (!polished || typeof polished !== "object" || Array.isArray(polished)) throw new Error("LLM output is not a JSON object")
      return mergePreservingTypes(payload, polished)
    } catch (e) {
      lastErr = e
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(`LLM polish failed after retries: ${lastErr}`)
}
