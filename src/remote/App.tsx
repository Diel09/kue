import { useCallback, useEffect, useState } from 'react'
import { OperatorPage } from './pages/OperatorPage'
import { PairPage } from './pages/PairPage'
import { PresenterPage } from './pages/PresenterPage'
import { StagePage } from './pages/StagePage'
import { useRemoteStore } from './store/remoteStore'

function currentPath(): string {
  return typeof window !== 'undefined' ? window.location.pathname : '/pair'
}

export function App() {
  const [path, setPath] = useState(currentPath)
  const token = useRemoteStore((s) => s.token)
  const role = useRemoteStore((s) => s.role)

  const navigate = useCallback((nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath)
    }
    setPath(nextPath)
  }, [])

  useEffect(() => {
    const handlePop = (): void => setPath(currentPath())
    window.addEventListener('popstate', handlePop)
    return () => window.removeEventListener('popstate', handlePop)
  }, [])

  if (!token || !role || path === '/pair' || path === '/') {
    if (token && role && (path === '/' || path === '/pair')) {
      return role === 'operator' ? (
        <OperatorPage onNavigate={navigate} />
      ) : (
        <PresenterPage onNavigate={navigate} />
      )
    }
    return (
      <PairPage
        onPaired={(assignedRole) => navigate(assignedRole === 'operator' ? '/operator' : '/presenter')}
      />
    )
  }

  if (path === '/stage') {
    return <StagePage onNavigate={navigate} />
  }

  if (path === '/operator' && role === 'operator') {
    return <OperatorPage onNavigate={navigate} />
  }

  return <PresenterPage onNavigate={navigate} />
}
