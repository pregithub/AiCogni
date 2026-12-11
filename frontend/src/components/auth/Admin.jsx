import React, { useState, useEffect } from 'react'
import { api } from '../../api'

export default function Admin() {
  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [submissions, setSubmissions] = useState([])
  const [activeTab, setActiveTab] = useState('submissions')
  const [selectedSubmission, setSelectedSubmission] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    try {
      setLoading(true)
      const [statsData, usersData, submissionsData] = await Promise.all([
        api.adminStats(),
        api.adminUsers(),
        api.adminSubmissions()
      ])
      setStats(statsData)
      setUsers(usersData.users || [])
      setSubmissions(submissionsData.submissions || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleDeleteUser(userId) {
    if (!confirm('确定删除该用户？此操作不可恢复。')) return
    try {
      await api.adminDeleteUser(userId)
      loadData()
    } catch (err) {
      alert('删除失败: ' + err.message)
    }
  }

  function viewSubmission(sub) {
    setSelectedSubmission(sub)
  }

  function formatDate(dateStr) {
    if (!dateStr) return '-'
    return new Date(dateStr).toLocaleString('zh-CN')
  }

  if (loading) return <div className="admin-loading">加载中...</div>
  if (error) return <div className="admin-error">错误: {error}</div>

  return (
    <div className="admin">
      <header className="admin-header">
        <h1>管理员后台</h1>
        <div className="admin-user">
          <span>管理员</span>
          <button onClick={() => { localStorage.removeItem('aicogni_token'); window.location.reload() }} className="secondary small">登出</button>
        </div>
      </header>

      <div className="admin-stats">
        <div className="stat-card">
          <div className="stat-label">用户数</div>
          <div className="stat-value">{stats?.users || 0}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">项目数</div>
          <div className="stat-value">{stats?.projects || 0}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">提交数</div>
          <div className="stat-value">{stats?.submissions || 0}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">已提交</div>
          <div className="stat-value">{stats?.submitted || 0}</div>
        </div>
      </div>

      <div className="admin-tabs">
        <button className={activeTab === 'submissions' ? 'active' : ''} onClick={() => setActiveTab('submissions')}>
          所有提交
        </button>
        <button className={activeTab === 'users' ? 'active' : ''} onClick={() => setActiveTab('users')}>
          用户管理
        </button>
      </div>

      <div className="admin-content">
        {activeTab === 'submissions' && (
          <div className="submissions-list">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>项目名称</th>
                  <th>阶段</th>
                  <th>状态</th>
                  <th>提交时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map(sub => (
                  <tr key={sub.id}>
                    <td>{sub.id?.slice(0, 8)}</td>
                    <td>{sub.project_name || '-'}</td>
                    <td>{sub.stage}</td>
                    <td><span className={`status-badge ${sub.status}`}>{sub.status}</span></td>
                    <td>{formatDate(sub.submitted_at)}</td>
                    <td>
                      <button onClick={() => viewSubmission(sub)} className="btn-small">查看</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'users' && (
          <div className="users-list">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>用户名</th>
                  <th>邮箱</th>
                  <th>角色</th>
                  <th>项目数</th>
                  <th>创建时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td>{u.id?.slice(0, 8)}</td>
                    <td>{u.username}</td>
                    <td>{u.email || '-'}</td>
                    <td><span className={`role-badge ${u.role}`}>{u.role}</span></td>
                    <td>{u.project_count}</td>
                    <td>{formatDate(u.created_at)}</td>
                    <td>
                      {u.role !== 'admin' && (
                        <button onClick={() => handleDeleteUser(u.id)} className="btn-small btn-danger">删除</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedSubmission && (
        <div className="modal-overlay" onClick={() => setSelectedSubmission(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>提交详情</h2>
              <button onClick={() => setSelectedSubmission(null)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <span className="detail-label">提交ID:</span>
                <span className="detail-value">{selectedSubmission.id}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">项目:</span>
                <span className="detail-value">{selectedSubmission.project_name || '-'}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">阶段:</span>
                <span className="detail-value">{selectedSubmission.stage}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">状态:</span>
                <span className="detail-value">{selectedSubmission.status}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">提交时间:</span>
                <span className="detail-value">{formatDate(selectedSubmission.submitted_at)}</span>
              </div>
              <div className="detail-section">
                <span className="detail-label">提示词内容:</span>
                <pre className="payload-display">
                  {JSON.stringify(selectedSubmission.payload_raw, null, 2)}
                </pre>
              </div>
              {selectedSubmission.polished_prompt && (
                <div className="detail-section">
                  <span className="detail-label">润色后提示词:</span>
                  <pre className="payload-display polished">
                    {selectedSubmission.polished_prompt}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
