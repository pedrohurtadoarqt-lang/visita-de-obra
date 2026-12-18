import { useEffect, useState } from 'react'
import { Home } from './screens/Home'
import { Recording } from './screens/Recording'
import { Settings } from './screens/Settings'
import { VisitDetail } from './screens/VisitDetail'
import { processVisit, startAutoSync } from './lib/process'

type Route = { name: 'home' } | { name: 'record'; visitId?: string; kind?: 'acta' | 'parte' } | { name: 'visit'; id: string } | { name: 'settings' }

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' })

  useEffect(() => {
    startAutoSync()
    // Botón "atrás" de Android: volver al inicio (salvo durante la grabación).
    history.replaceState({ r: 'home' }, '')
    const onPop = () => setRoute((r) => (r.name === 'record' ? (history.pushState({ r: 'record' }, ''), r) : { name: 'home' }))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function go(r: Route) {
    if (r.name !== 'home') history.pushState({ r: r.name }, '')
    setRoute(r)
  }
  const home = () => {
    setRoute({ name: 'home' })
  }

  switch (route.name) {
    case 'record':
      return (
        <Recording
          existingVisitId={route.visitId}
          kind={route.kind}
          onCancel={() => (route.visitId ? setRoute({ name: 'visit', id: route.visitId }) : home())}
          onFinished={(id) => {
            setRoute({ name: 'visit', id })
            processVisit(id)
          }}
        />
      )
    case 'visit':
      return (
        <VisitDetail
          id={route.id}
          onBack={home}
          onSettings={() => go({ name: 'settings' })}
          onAddMore={() => setRoute({ name: 'record', visitId: route.id })}
        />
      )
    case 'settings':
      return <Settings onBack={home} />
    default:
      return (
        <Home
          activeRecording={false}
          onStart={(kind) => go({ name: 'record', kind })}
          onOpen={(id) => go({ name: 'visit', id })}
          onSettings={() => go({ name: 'settings' })}
        />
      )
  }
}
