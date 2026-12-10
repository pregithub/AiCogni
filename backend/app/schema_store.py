import json
import os
from copy import deepcopy
from jsonschema import Draft202012Validator

BASE_DIR = os.path.dirname(__file__)
SCHEMA_DIR = os.path.join(BASE_DIR, "form_schemas")

STAGES = ("inspiration", "design", "test", "roadshow")
STAGE_VERSION = "v1"

_cache: dict[str, dict] = {}


def load_schema(stage: str) -> dict:
    if stage not in STAGES:
        raise KeyError(stage)
    if stage not in _cache:
        path = os.path.join(SCHEMA_DIR, f"{stage}.{STAGE_VERSION}.json")
        with open(path, "r", encoding="utf-8") as f:
            _cache[stage] = json.load(f)
    return deepcopy(_cache[stage])


def validate_payload(stage: str, payload: dict) -> list[dict]:
    schema = load_schema(stage)
    v = Draft202012Validator(schema)
    errors = []
    for e in sorted(v.iter_errors(payload), key=lambda x: list(x.path)):
        errors.append({
            "path": ".".join([str(p) for p in e.path]) or "(root)",
            "message": e.message,
        })
    # extra guard: trim empty strings not required? keep as-is; schema handles required.
    return errors


def get_prompt_version(stage: str) -> str:
    return f"{stage}-polish-{STAGE_VERSION}"
