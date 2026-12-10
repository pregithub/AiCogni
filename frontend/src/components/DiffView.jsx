import React from 'react'

function normalize(v) {
  if (Array.isArray(v)) return v.join('、')
  if (v === null || v === undefined) return ''
  return String(v)
}

export default function DiffView({ schema, raw, polished }) {
  if (!polished) return null
  const props = schema?.properties || {}
  const keys = Object.keys(props)
  const changed = keys.filter(k => normalize(raw?.[k]) !== normalize(polished?.[k]))
  if (changed.length === 0) {
    return <div className="muted">润色后无字段变化（或仅格式微调）。</div>
  }
  return (
    <div className="diff-list">
      {changed.map(k => (
        <div className="diff-item" key={k}>
          <div className="diff-key">{props[k].title || k}</div>
          <div className="diff-cols">
            <div className="diff-col">
              <div className="diff-label">原文</div>
              <div className="diff-val">{normalize(raw?.[k]) || <span className="muted">（空）</span>}</div>
            </div>
            <div className="diff-col polished">
              <div className="diff-label">润色后</div>
              <div className="diff-val">{normalize(polished?.[k]) || <span className="muted">（空）</span>}</div>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
