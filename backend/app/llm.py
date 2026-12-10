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
