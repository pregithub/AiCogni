import inspiration from "../../shared/form_schemas/inspiration.v1.json"
import design from "../../shared/form_schemas/design.v1.json"
import test from "../../shared/form_schemas/test.v1.json"
import roadshow from "../../shared/form_schemas/roadshow.v1.json"
import Ajv2020 from "ajv/dist/2020"
import addFormats from "ajv-formats"

export const STAGES = ["inspiration", "design", "test", "roadshow"]
export const SCHEMAS = { inspiration, design, test, roadshow }
export const STAGE_VERSION = "v1"

const ajv = new Ajv2020({ allErrors: true, strict: false })
addFormats(ajv)
const validators = {}
for (const stage of STAGES) validators[stage] = ajv.compile(SCHEMAS[stage])

export function loadSchema(stage) {
  if (!SCHEMAS[stage]) throw new Error("Unknown stage")
  return SCHEMAS[stage]
}

export function validatePayload(stage, payload) {
  const v = validators[stage]
  const ok = v(payload)
  if (ok) return []
  return (v.errors || []).map((e) => ({
    path: (e.instancePath || "").replace(/^\//, "").replace(/\//g, ".") || e.params?.missingProperty || "(root)",
    message: e.message || "invalid",
  }))
}

export function getPromptVersion(stage) {
  return `${stage}-polish-${STAGE_VERSION}`
}
