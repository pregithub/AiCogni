import React, { createContext, useContext, useState, useEffect } from 'react'
import { api, setToken, getToken } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = getToken()
    if (token) {
      api.me()
        .then(data => setUser(data.user))
        .catch(() => setToken(''))
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  function login(userData) {
    setUser(userData)
  }

  function logout() {
    setToken('')
    setUser(null)
    api.logout().catch(() => {})
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
