import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'

const ajv = new Ajv2020({ allErrors: true, strict: false })
addFormats(ajv)
const cache = new Map()

export function validateWithSchema(schema, data) {
  const key = schema.$id || JSON.stringify(schema)
  let validate = cache.get(key)
  if (!validate) { validate = ajv.compile(schema); cache.set(key, validate) }
  const ok = validate(data)
  return { ok: !!ok, errors: (validate.errors || []).map(e => ({
    path: (e.instancePath || '').replace(/^\//,'').replace(/\//g,'.') || e.params?.missingProperty || '(root)',
    message: e.message || 'invalid'
  })) }
}
