import React, { useState, useEffect } from 'react'
import { api } from '../../api'
import PromptManager from './PromptManager'

export default function AdminDashboard() {
  const [user, setUser] = useState(null)
  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [activeTab, setActiveTab] = useState('prompts')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    try {
      const [meData, statsData, usersData] = await Promise.all([
        api.me(),
        api.adminStats(),
        api.adminUsers()
      ])
      setUser(meData.user)
      setStats(statsData)
      setUsers(usersData.users || [])
    } catch (e) {
      console.error(e)
      alert('加载失败: ' + e.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleDeleteUser(userId) {
    if (!confirm('确定删除该用户？此操作不可恢复。')) return
    try {
      await api.adminDeleteUser(userId)
      loadData()
    } catch (e) {
      alert('删除失败: ' + e.message)
    }
  }

  function handleLogout() {
    localStorage.removeItem('aicogni_token')
    window.location.href = '/'
  }

  if (loading) return <div className="admin-loading">加载中...</div>

  if (user?.role !== 'admin') {
    return (
      <div className="admin-error">
        <h2>需要管理员权限</h2>
        <p>您不是管理员，无法访问此页面。</p>
        <button onClick={handleLogout} className="secondary">返回首页</button>
      </div>
    )
  }

  return (
    <div className="admin-dashboard">
      <header className="admin-header">
        <div>
          <h1>管理员后台</h1>
          <span className="admin-subtitle">AiCogni 管理中心</span>
        </div>
        <div className="admin-user">
          <span>{user?.username} (管理员)</span>
          <button onClick={handleLogout} className="secondary small">登出</button>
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
        <button 
          className={activeTab === 'prompts' ? 'active' : ''} 
          onClick={() => setActiveTab('prompts')}
        >
          提示词管理
        </button>
        <button 
          className={activeTab === 'users' ? 'active' : ''} 
          onClick={() => setActiveTab('users')}
        >
          用户管理
        </button>
      </div>

      <div className="admin-content">
        {activeTab === 'prompts' && <PromptManager />}
        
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
                    <td><span className={`role-badge ${u.role}`}>{u.role === 'admin' ? '管理员' : '用户'}</span></td>
                    <td>{u.project_count}</td>
                    <td>{u.created_at ? new Date(u.created_at).toLocaleDateString() : '-'}</td>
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
    </div>
  )
}
