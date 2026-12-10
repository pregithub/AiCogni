import os
import json
import httpx
from typing import Any

from .schema_store import load_schema, get_prompt_version

# timeout / retry config
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "20"))
LLM_RETRIES = int(os.getenv("LLM_RETRIES", "2"))


def _base_system_prompt(stage: str) -> str:
    common = (
        "你是严谨的中文内容润色助手。你的任务是对用户提交的表单内容进行润色与补全表达，"
        "使其更清晰、具体、可执行，但不得编造事实、不得改变用户原意、不得虚构数据。"
        "若信息不足，保留原文并用‘建议补充：…’的方式给出简短建议。"
        "只输出JSON对象，不要输出markdown，不要输出解释。"
    )
    stage_hint = {
        "inspiration": "这是AI灵感卡，重点润色：问题定义、价值说明、表述清晰度。",
        "design": "这是AI设计卡，重点润色：一句话定义、用户场景、功能描述、AI能力与流程一致性。",
        "test": "这是AI测试卡，重点润色：问题记录、复现描述、结论表述的客观性。",
        "roadshow": "这是AI路演卡，重点润色：口语化表达、路演节奏、核心功能聚焦，让 2–3 分钟讲清楚作品。",
    }[stage]
    return common + stage_hint


def _build_messages(stage: str, payload: dict[str, Any]) -> list[dict]:
    schema = load_schema(stage)
    # Only pass property names/types summary to keep prompt compact.
    props = {k: {"type": v.get("type"), "title": v.get("title")} for k, v in schema.get("properties", {}).items()}
    user = {
        "task": "polish_form_payload",
        "stage": stage,
        "prompt_version": get_prompt_version(stage),
        "rules": [
            "保持字段结构不变，key必须与原payload一致",
            "只润色字符串字段；数组/枚举字段原样保留",
            "不要新增字段，不要删除字段",
            "不要编造用户没提到的事实"
        ],
        "field_schema": props,
        "payload": payload,
    }
    return [
        {"role": "system", "content": _base_system_prompt(stage)},
        {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
    ]


def _join(arr):
    if not arr: return ""
    if isinstance(arr, list): return "、".join([str(x) for x in arr if x])
    return str(arr)

def build_baidu_prompt(stage: str, p: dict[str, Any]) -> str:
    """Build a ready-to-paste prompt for 百度秒答 based on polished form payload."""
    p = p or {}
    name = p.get("project_name") or "未命名项目"
    ptype = p.get("project_type") or "AI作品"
    creator = p.get("creator_name") or "创作者"
    if stage == "inspiration":
        return f"""# 角色
你是一位资深AI产品顾问，擅长把早期想法打磨成可落地的产品方案。

# 任务
基于以下《AI灵感卡》信息，帮我把这个想法细化为一个可执行的MVP方案。

# 灵感卡信息
- 项目名称：{name}
- 创作者：{creator}
- 作品类型：{ptype}
- 灵感来源：{_join(p.get("inspiration_source")) or "未填写"}
- 灵感说明：{p.get("inspiration_detail") or "未填写"}
- 核心问题（谁+遇到什么麻烦+需要什么帮助）：{p.get("problem") or "未填写"}
- 为什么值得解决：{p.get("why") or "未填写"}

# 输出要求
1. 一句话产品定义（给谁、解决什么问题、提供什么价值）
2. 目标用户画像与典型使用场景（2-3个）
3. MVP核心功能清单（不超过3个），每个说明：功能名/用户怎么用/预期结果
4. 建议的AI能力与实现思路（不编造不存在的事实）
5. 下一步7天可执行计划
请直接输出方案内容，结构清晰，可直接用于继续做产品设计。"""

    if stage == "design":
        features = []
        for i in (1,2,3):
            n = p.get(f"feature{i}_name")
            if n:
                features.append(f"{i}. {n}\n   - 它可以：{p.get(f'feature{i}_what') or '未填写'}\n   - 用户如何使用：{p.get(f'feature{i}_how') or '未填写'}")
        features_text = "\n".join(features) or "未填写"

        spec = []
        if ptype == "AI游戏":
            spec = [f"- 游戏目标：{p.get('game_goal') or '未填写'}", f"- 游戏规则：{p.get('game_rules') or '未填写'}", f"- 玩家角色：{p.get('game_player') or '未填写'}", f"- AI角色：{p.get('game_ai') or '未填写'}"]
        elif ptype == "AI智能体 Agent":
            spec = [f"- 智能体名称：{p.get('agent_name') or '未填写'}", f"- 核心任务：{p.get('agent_task') or '未填写'}", f"- 工作步骤：{p.get('agent_steps') or '未填写'}"]
        else:
            spec = [f"- 首页：{p.get('page_home') or '未填写'}", f"- 功能页：{p.get('page_feature') or '未填写'}", f"- 结果页：{p.get('page_result') or '未填写'}"]
        spec_text = "\n".join(spec)

        return f"""# 角色
你是一位资深AI产品设计与原型实现专家。

# 任务
请根据以下《AI设计卡（AI创造说明书）》信息，直接产出一个可运行的MVP方案与实现结果（优先给出可直接使用的页面/代码/交互说明）。

# 设计卡信息
- 项目名称：{name}
- 创作者：{creator}
- 作品类型：{ptype}
- 一句话介绍：{p.get('one_liner') or '未填写'}

## 目标用户
- 用户年龄：{p.get('user_age') or '未填写'}
- 用户身份：{p.get('user_role') or '未填写'}
- 使用场景：{p.get('user_scene') or '未填写'}

## 核心功能（最多3个）
{features_text}

## AI能力
- 选用能力：{_join(p.get('ai_capability')) or '未填写'}
- AI角色名：{p.get('ai_name') or '未填写'}
- AI身份：{p.get('ai_role') or '未填写'}
- AI会做什么：{p.get('ai_does') or '未填写'}

## 用户使用流程
- 用户输入：{p.get('flow_input') or '未填写'}
- AI处理：{p.get('flow_ai') or '未填写'}
- 输出结果：{p.get('flow_output') or '未填写'}

## 专项设计
{spec_text}

## 视觉风格
- 风格：{_join(p.get('style')) or '未填写'}
- 颜色偏好：{p.get('color_pref') or '未填写'}
- 参考风格：{p.get('style_ref') or '未填写'}

# 输出要求
1. 先给出MVP信息架构与页面/模块清单
2. 按核心功能给出可运行的实现（前端页面/交互/必要逻辑）
3. 异常与空状态处理
4. 运行说明与演示路径
5. 不要编造未提供的事实；信息缺失处用“待补充”标注并给出合理默认方案。
{("补充要求：" + p.get("ai_prompt")) if p.get("ai_prompt") else ""}"""


    if stage == "roadshow":
        return f"""# 角色
你是一位资深路演教练与 Demo Day 评委，擅长帮助创作者在 2–3 分钟内把作品讲清楚、讲动人。

# 任务
基于以下《AI路演卡》信息，输出一份可直接照读的 2–3 分钟路演稿，并附临场问答准备。

# 路演卡信息
- 作品名称：{name}
- 创作者：{creator}
- 作品类型：{ptype}
- 开场：{p.get('self_intro') or '未填写'}
- 一句话介绍：{p.get('one_liner') or '未填写'}

## 为什么做这个作品
- 发现的问题 / 想法：{p.get('problem_found') or '未填写'}
- 通常发生在：{p.get('problem_scene') or '未填写'}
- 希望帮助：{p.get('help_target') or '未填写'}

## 作品怎么用
- 第一步：{p.get('step_first') or '未填写'}
- 然后：{p.get('step_then') or '未填写'}
- 最后可以得到：{p.get('final_result') or '未填写'}

## 最重要的功能
- 核心功能：{p.get('core_feature') or '未填写'}
- 帮助用户：{p.get('core_value') or '未填写'}
- 当前状态：{p.get('feature_status') or '未填写'}

## AI 使用
- 使用的 AI：{_join(p.get('ai_tools')) or '未填写'}
- AI 主要帮助：{_join(p.get('ai_help')) or '未填写'}
- 其他：{p.get('ai_other') or '未填写'}
- 我自己的重要决定：{p.get('ai_decision') or '未填写'}

## 最大困难
- 困难：{p.get('big_problem') or '未填写'}
- 解决：{p.get('solution') or '未填写'}

## 如果再给我一天
- 最想改进：{p.get('improvement') or '未填写'}
- 因为：{p.get('improvement_reason') or '未填写'}

## 路演前检查（供参考，不必念出）
- 已完成检查：{_join(p.get('rehearsal_check')) or '未填写'}
- 5 句话速记：{p.get('five_lines') or '未填写'}

# 输出要求
1. 开场（约 10 秒）：打招呼 + 名字 + 作品名 + 一句话介绍
2. 问题与用户（约 20 秒）：谁在什么场景遇到什么问题
3. 现场演示（约 60–90 秒）：只讲最核心的一个功能，给出“第一步→然后→最后得到”的演示脚本
4. AI 如何帮助我（约 20 秒）：用了哪些 AI、帮了什么、我自己做了什么决定
5. 困难与解决（约 15 秒）
6. 下一步改进（约 10 秒）
7. 结束语（约 5 秒）：以上就是我的作品《{name}》，谢谢大家
8. 附：可能被问到的 3 个问题及简短回答
要求：口语化、短句、有节奏；控制在 2–3 分钟；不编造事实，信息缺失处标注“待补充”。"""

    # test
    result_map = {"green":"🟢 可以展示","yellow":"🟡 修完再展示","red":"🔴 暂停展示"}
    return f"""# 角色
你是一位资深QA测试与产品验收专家。

# 任务
基于以下《AI测试卡（Demo Day）》信息，输出一份可执行的测试结论与修复建议。

# 测试卡信息
- 作品名称：{name}
- 测试人：{p.get('tester_name') or '未填写'}
- 测试时间：{p.get('test_date') or '未填写'}
- 当前状态：{result_map.get(p.get('test_status') or p.get('final_result'), p.get('test_status') or '未填写')}
- 作品帮助谁：{p.get('helps_who') or '未填写'}
- 用户最需要完成的一件事：{p.get('one_thing') or '未填写'}

## 核心功能测试
- 已通过检查：{_join(p.get('core_check')) or '未填写'}
- 核心功能是否通过：{p.get('core_pass') or '未填写'}
- 发现的问题：{p.get('core_issues') or '未填写'}

## 用户操作测试
- 已通过检查：{_join(p.get('ux_check')) or '未填写'}
- 用户卡住的地方：{p.get('ux_stuck') or '未填写'}

## 异常测试
- 尝试过的操作：{_join(p.get('abnormal_try')) or '未填写'}
- 出现的问题类型：{_join(p.get('abnormal_seen')) or '未填写'}
- 问题记录：{p.get('abnormal_issues') or '未填写'}

## 展示前检查
- 已完成：{_join(p.get('precheck')) or '未填写'}
- 最终结论：{result_map.get(p.get('final_result'), p.get('final_result') or '未填写')}

# 输出要求
1. 测试结论（是否达到Demo Day展示标准）与理由
2. 按优先级P0/P1/P2列出问题清单（现象/影响/复现/建议修复）
3. 可直接执行的修复步骤（按先后顺序）
4. 回归测试清单（勾选项）
5. 给出路演前最后5分钟检查脚本
请基于提供信息，不要编造未出现的问题；信息不足处标注“待补充”。"""


def _mock_polish(stage: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Deterministic local fallback when no LLM API key is configured."""
    out = json.loads(json.dumps(payload, ensure_ascii=False))
    def tidy(s: Any) -> Any:
        if not isinstance(s, str):
            return s
        t = " ".join(s.strip().split())
        return t
    for k, v in list(out.items()):
        if isinstance(v, str):
            out[k] = tidy(v)
    # light touch-ups
    if stage == "inspiration":
        if out.get("problem") and "建议补充" not in out.get("why", "") and not out.get("why"):
            out["why"] = "建议补充：说明该问题的影响人数、发生频率，以及解决后带来的具体收益。"
    if stage == "design":
        if out.get("one_liner") and not out["one_liner"].endswith("。"):
            out["one_liner"] = out["one_liner"] + "。"
        if not out.get("ai_prompt"):
            name = out.get("project_name") or "该"
            ptype = out.get("project_type") or "AI"
            out["ai_prompt"] = f"请根据以上AI创造说明书，帮助我创造一个完整的{ptype}作品「{name}」。要求：1. 实现核心功能 2. 优先完成MVP版本 3. 保证作品可以运行 4. 界面简单易用 5. 符合目标用户需求。"
    if stage == "test":
        if out.get("core_issues"):
            out["core_issues"] = tidy(out["core_issues"])
    if stage == "roadshow":
        if out.get("one_liner") and not out["one_liner"].endswith("。"):
            out["one_liner"] = out["one_liner"] + "。"
        if not out.get("five_lines"):
            lines = [
                f"1. 我发现了：{out.get('problem_found') or '待补充'}",
                f"2. 我做了：{out.get('project_name') or '待补充'}",
                f"3. 使用方式：{out.get('step_first') or '待补充'}",
                f"4. AI 帮助：{_join(out.get('ai_help')) or '待补充'}",
                f"5. 下一步：{out.get('improvement') or '待补充'}",
            ]
            out["five_lines"] = " / ".join(lines)
    out["_polish_note"] = "mock-polish: LLM_API_KEY 未配置，已做本地规则润色；配置后可启用大模型润色。"
    return out


def polish_payload(stage: str, payload: dict[str, Any]) -> dict[str, Any]:
    api_key = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY")
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")
    base_url = os.getenv("LLM_BASE_URL") or os.getenv("OPENAI_BASE_URL") or "https://api.openai.com/v1"
    if not api_key:
        return _mock_polish(stage, payload)

    url = base_url.rstrip("/") + "/chat/completions"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    body = {
        "model": model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": _build_messages(stage, payload),
    }

    last_err = None
    for attempt in range(LLM_RETRIES + 1):
        try:
            with httpx.Client(timeout=LLM_TIMEOUT) as client:
                resp = client.post(url, headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
                content = data["choices"][0]["message"]["content"]
                polished = json.loads(content)
                if not isinstance(polished, dict):
                    raise ValueError("LLM output is not a JSON object")
                # preserve keys/enum fields: only accept known keys, fallback to raw
                merged = {}
                for k, raw_v in payload.items():
                    pv = polished.get(k, raw_v)
                    # keep array/enum types stable
                    if isinstance(raw_v, list):
                        merged[k] = pv if isinstance(pv, list) else raw_v
                    elif isinstance(raw_v, str):
                        merged[k] = pv if isinstance(pv, str) else raw_v
                    else:
                        merged[k] = pv
                # carry over any missing keys from raw
                for k, v in payload.items():
                    merged.setdefault(k, v)
                return merged
        except Exception as e:
            last_err = e
    # fallback on failure: keep raw (caller marks failed)
    raise RuntimeError(f"LLM polish failed after retries: {last_err}")
