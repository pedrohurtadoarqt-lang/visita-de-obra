import { useEffect, useState } from 'react'
import { Home } from './screens/Home'
import { Recording } from './screens/Recording'
import { Settings } from './screens/Settings'
import { VisitDetail } from './screens/VisitDetail'
import { processVisit, startAutoSync } from './lib/process'

type Route = { name: 'home' } | { name: 'record' } | { name: 'visit'; id: string } | { name: 'settings' }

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
          onCancel={home}
          onFinished={(id) => {
            setRoute({ name: 'visit', id })
            processVisit(id)
          }}
        />
      )
    case 'visit':
      return <VisitDetail id={route.id} onBack={home} onSettings={() => go({ name: 'settings' })} />
    case 'settings':
      return <Settings onBack={home} />
    default:
      return (
        <Home
          activeRecording={false}
          onStart={() => go({ name: 'record' })}
          onOpen={(id) => go({ name: 'visit', id })}
          onSettings={() => go({ name: 'settings' })}
        />
      )
  }
}
