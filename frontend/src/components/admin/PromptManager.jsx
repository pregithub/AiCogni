import React, { useState, useEffect } from 'react'
import { api } from '../../api'

export default function PromptManager() {
  const [submissions, setSubmissions] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedSub, setSelectedSub] = useState(null)
  const [filter, setFilter] = useState('all') // all, submitted, draft
  const [search, setSearch] = useState('')

  useEffect(() => {
    loadSubmissions()
  }, [])

  async function loadSubmissions() {
    try {
      const data = await api.adminSubmissions()
      setSubmissions(data.submissions || [])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  async function deleteSubmission(id) {
    if (!confirm('确定删除此提交？此操作不可恢复。')) return
    try {
      await api.adminDeleteSubmission(id)
      loadSubmissions()
    } catch (e) {
      alert('删除失败: ' + e.message)
    }
  }

  const filtered = submissions.filter(s => {
    if (filter !== 'all' && s.status !== filter) return false
    if (search) {
      const content = JSON.stringify(s.payload_raw || {}).toLowerCase()
      return content.includes(search.toLowerCase()) ||
        (s.project_name || '').toLowerCase().includes(search.toLowerCase())
    }
    return true
  })

  function formatDate(dateStr) {
    if (!dateStr) return '-'
    return new Date(dateStr).toLocaleString('zh-CN')
  }

  function getStageName(stage) {
    const names = {
      inspiration: 'AI灵感卡',
      design: 'AI设计卡', 
      test: 'AI测试卡',
      roadshow: 'AI路演卡'
    }
    return names[stage] || stage
  }

  if (loading) return <div className="admin-loading">加载中...</div>

  return (
    <div className="prompt-manager">
      <div className="pm-header">
        <h2>提示词管理</h2>
        <button onClick={loadSubmissions} className="secondary small">刷新</button>
      </div>

      <div className="pm-filters">
        <input
          type="text"
          placeholder="搜索项目名或提示词内容..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pm-search"
        />
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">全部</option>
          <option value="submitted">已提交</option>
          <option value="draft">草稿</option>
        </select>
        <span className="pm-count">共 {filtered.length} 条</span>
      </div>

      <div className="pm-list">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>项目</th>
              <th>阶段</th>
              <th>状态</th>
              <th>提交时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(sub => (
              <tr key={sub.id}>
                <td className="pm-id">{sub.id?.slice(0, 8)}</td>
                <td>{sub.project_name || '-'}</td>
                <td>{getStageName(sub.stage)}</td>
                <td>
                  <span className={`status-badge ${sub.status}`}>
                    {sub.status === 'submitted' ? '已提交' : '草稿'}
                  </span>
                </td>
                <td>{formatDate(sub.submitted_at)}</td>
                <td>
                  <button onClick={() => setSelectedSub(sub)} className="btn-small">查看</button>
                  <button onClick={() => deleteSubmission(sub.id)} className="btn-small btn-danger">删除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedSub && (
        <div className="modal-overlay" onClick={() => setSelectedSub(null)}>
          <div className="modal pm-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>提示词详情</h2>
              <button onClick={() => setSelectedSub(null)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <div className="pm-detail-row">
                <span className="label">提交ID:</span>
                <span className="value">{selectedSub.id}</span>
              </div>
              <div className="pm-detail-row">
                <span className="label">项目名称:</span>
                <span className="value">{selectedSub.project_name || '-'}</span>
              </div>
              <div className="pm-detail-row">
                <span className="label">阶段:</span>
                <span className="value">{getStageName(selectedSub.stage)}</span>
              </div>
              <div className="pm-detail-row">
                <span className="label">状态:</span>
                <span className={`status-badge ${selectedSub.status}`}>{selectedSub.status}</span>
              </div>
              <div className="pm-detail-row">
                <span className="label">提交时间:</span>
                <span className="value">{formatDate(selectedSub.submitted_at)}</span>
              </div>
              <div className="pm-detail-row">
                <span className="label">版本:</span>
                <span className="value">{selectedSub.prompt_version || '-'}</span>
              </div>
              
              <div className="pm-section">
                <h3>提示词内容 (payload_raw)</h3>
                <pre className="pm-code">
                  {JSON.stringify(selectedSub.payload_raw, null, 2)}
                </pre>
              </div>

              {selectedSub.polished_prompt && (
                <div className="pm-section">
                  <h3>润色后提示词</h3>
                  <pre className="pm-code polished">
                    {selectedSub.polished_prompt}
                  </pre>
                </div>
              )}

              {selectedSub.polish_error && (
                <div className="pm-section error">
                  <h3>润色错误</h3>
                  <pre className="pm-code">{selectedSub.polish_error}</pre>
                </div>
              )}

              <div className="pm-actions">
                <button onClick={() => {
                  navigator.clipboard.writeText(JSON.stringify(selectedSub.payload_raw, null, 2))
                  alert('已复制原始提示词')
                }} className="secondary">复制原始提示词</button>
                {selectedSub.polished_prompt && (
                  <button onClick={() => {
                    navigator.clipboard.writeText(selectedSub.polished_prompt)
                    alert('已复制润色提示词')
                  }} className="secondary">复制润色提示词</button>
                )}
                <button onClick={() => deleteSubmission(selectedSub.id)} className="btn-danger">删除此提交</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
