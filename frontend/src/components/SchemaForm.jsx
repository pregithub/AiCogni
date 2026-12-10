import React from 'react'
import { useForm } from 'react-hook-form'
import { validateWithSchema } from '../validate'

function isVisible(ui, values) {
  const cond = ui?.showIf
  if (!cond) return true
  const v = values?.[cond.field]
  if (cond.equals !== undefined) return v === cond.equals
  if (Array.isArray(cond.in)) return cond.in.includes(v)
  return true
}

function Field({ name, prop, register, errors, values }) {
  const ui = prop['x-ui'] || {}
  if (!isVisible(ui, values)) return null
  const err = errors?.[name]
  const title = prop.title || name
  const required = false // required handled at schema submit; keep visual minimal
  const common = { id: name, ...register(name) }

  if (ui.widget === 'textarea') {
    return (
      <div className="field full">
        <label htmlFor={name}>{title}</label>
        {ui.hint && <div className="hint">{ui.hint}</div>}
        <textarea {...common} data-dictate-button-on="" placeholder={ui.placeholder || ''} className={err ? 'invalid' : ''} />
        {err && <div className="err">{err.message}</div>}
      </div>
    )
  }
  if (ui.widget === 'select') {
    const opts = ui.options || (prop.enum || []).map(v => ({ value: v, label: v }))
    return (
      <div className="field">
        <label htmlFor={name}>{title}</label>
        <select {...common} className={err ? 'invalid' : ''}>
          <option value="">请选择</option>
          {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {err && <div className="err">{err.message}</div>}
      </div>
    )
  }
  if (ui.widget === 'checkboxes') {
    const opts = (prop.items?.enum || []).map(v => ({ value: v, label: v, desc: ui.descriptions?.[v] }))
    return (
      <div className="field full">
        <div className="label">{title}</div>
        <div className="checks">
          {opts.map(o => (
            <label className="check" key={o.value}>
              <input type="checkbox" value={o.value} {...register(name)} />
              <span>{o.label}{o.desc && <small>{o.desc}</small>}</span>
            </label>
          ))}
        </div>
        {err && <div className="err">{err.message}</div>}
      </div>
    )
  }
  if (ui.widget === 'radio') {
    const opts = ui.options || (prop.enum || []).map(v => ({ value: v, label: v }))
    return (
      <div className="field full">
        <div className="label">{title}</div>
        <div className="result-options">
          {opts.map(o => (
            <label className="r-opt" key={o.value}>
              <input type="radio" value={o.value} {...register(name)} />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
        {err && <div className="err">{err.message}</div>}
      </div>
    )
  }
  // default text/date
  return (
    <div className="field">
      <label htmlFor={name}>{title}</label>
      {ui.hint && <div className="hint">{ui.hint}</div>}
      <input {...common} type={ui.widget === 'date' ? 'date' : 'text'} {...(ui.widget === 'date' ? {} : { 'data-dictate-button-on': '' })} placeholder={ui.placeholder || ''} className={err ? 'invalid' : ''} />
      {err && <div className="err">{err.message}</div>}
    </div>
  )
}

export default function SchemaForm({ schema, defaultValues, onSubmit, onSaveDraft, formId }) {
  const { register, handleSubmit, watch, reset, setError, clearErrors, formState: { errors, isDirty } } = useForm({ defaultValues: defaultValues || {} })
  const values = watch()

  React.useEffect(() => { reset(defaultValues || {}) }, [JSON.stringify(defaultValues), reset])

  const groups = schema?.['x-ui']?.groups || []
  const props = schema?.properties || {}

  // group fields by group id, preserving order
  const byGroup = {}
  for (const [name, prop] of Object.entries(props)) {
    const g = prop['x-ui']?.group || 'other'
    if (!byGroup[g]) byGroup[g] = []
    byGroup[g].push([name, prop])
  }

  const submitWithValidate = (fn) => handleSubmit((data) => {
    clearErrors()
    const r = validateWithSchema(schema, data)
    if (!r.ok) {
      r.errors.forEach(e => setError(e.path === '(root)' ? 'root' : e.path, { type: 'schema', message: e.message }))
      return
    }
    fn(data)
  })

  return (
    <form id={formId} onSubmit={submitWithValidate(onSubmit)} noValidate>
      {groups.map(g => {
        const fields = (byGroup[g.id] || []).filter(([n,p]) => isVisible(p['x-ui'], values))
        if (fields.length === 0) return null
        // special rendering for features group: group by sub
        if (g.id === 'features') {
          const subs = []
          for (const [name, prop] of fields) {
            const sub = prop['x-ui']?.sub || '功能'
            let s = subs.find(x => x.name === sub)
            if (!s) { s = { name: sub, fields: [] }; subs.push(s) }
            s.fields.push([name, prop])
          }
          return (
            <section className="sec" key={g.id}>
              <div className="sec-h"><h3>{g.title}</h3>{g.badge && <span className="badge">{g.badge}</span>}</div>
              {subs.map(sub => (
                <div className="feature-box" key={sub.name}>
                  <div className="label">{sub.name}</div>
                  <div className="grid">
                    {sub.fields.map(([name, prop]) => <Field key={name} name={name} prop={prop} register={register} errors={errors} values={values} />)}
                  </div>
                </div>
              ))}
            </section>
          )
        }
        return (
          <section className="sec" key={g.id}>
            <div className="sec-h"><h3>{g.title}</h3>{g.badge && <span className="badge">{g.badge}</span>}</div>
            <div className="grid">
              {fields.map(([name, prop]) => <Field key={name} name={name} prop={prop} register={register} errors={errors} values={values} />)}
            </div>
          </section>
        )
      })}
      <div className="actions">
        <span className="muted">{isDirty ? '有未保存修改' : '已同步'} · 前后端共用 JSON Schema 校验</span>
        <div className="btns">
          <button type="button" className="secondary" onClick={handleSubmit(onSaveDraft)}>保存草稿</button>
          <button type="submit" className="primary">提交并生成提示词</button>
        </div>
      </div>
    </form>
  )
}
