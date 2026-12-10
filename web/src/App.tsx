import { useEffect, useMemo, useState } from 'react'
import type { FantasyData } from './types'
import { loadData } from './data'
import { useEngine } from './useEngine'
import { DataProvider } from './dataContext'
import { FocusProvider } from './focus'
import { StatRail } from './components/StatRail'
import { Roster } from './screens/Roster'
import { Trades } from './screens/Trades'
import { Waivers } from './screens/Waivers'
import { League } from './screens/League'
import { VsEspn } from './screens/VsEspn'
import { Plan } from './screens/Plan'
import { Pulse } from './screens/Pulse'
import { Board } from './screens/Board'
import { NewsPage } from './screens/NewsPage'
import { PlayerPage } from './screens/PlayerPage'
import { TeamPage } from './screens/TeamPage'
import { ClipProvider } from './clip'
import { pct } from './components/bits'
import { expectedPayout, PAYOUT } from './engine/sim'
import { EmptyState, ShortcutChip, Skeleton, StatGroup, useMagneticHover } from './components/glass'
import { LoreLine, QuietDot, useDeskLore } from './components/Lore'
import { noteHash } from './deskHistory'
import { navCurrent, parseRoute, type Route, type ScreenId } from './route'

const NAV: { id: ScreenId; label: string; key: string }[] = [
  { id: 'team', label: 'My team', key: '1' },
  { id: 'trades', label: 'Trades', key: '2' },
  { id: 'waivers', label: 'Waivers', key: '3' },
  { id: 'pulse', label: 'Waiver pulse', key: '4' },
  { id: 'league', label: 'League', key: '5' },
  { id: 'espn', label: 'Vs ESPN', key: '6' },
  { id: 'plan', label: 'Season plan', key: '7' },
  { id: 'news', label: 'News', key: '8' },
  { id: 'games', label: 'Games', key: '9' },
]

const LEAGUE_SCREENS: Partial<Record<ScreenId, JSX.Element>> = {
  team: <Roster />,
  trades: <Trades />,
  waivers: <Waivers />,
  pulse: <Pulse />,
  league: <League />,
  espn: <VsEspn />,
  plan: <Plan />,
}

type ProjMode = 'expected' | 'plays'

type Theme = 'dark' | 'light'

function readTheme(): Theme {
  try {
    return localStorage.getItem('deskTheme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function readMode(): ProjMode {
  try {
    return localStorage.getItem('projMode') === 'plays' ? 'plays' : 'expected'
  } catch {
    return 'expected'
  }
}

/** 'If he plays' view: swap each player's expected points for his points-if-he-plays. */
function withMode(d: FantasyData | null, mode: ProjMode): FantasyData | null {
  if (!d || mode === 'expected') return d
  const reg = d.meta.regularWeeks
  const cur = d.meta.week
  return {
    ...d,
    players: d.players.map((p) => {
      if (!p.projIf) return p
      let ros = 0
      let playoffs = 0
      for (const [wk, v] of Object.entries(p.projIf)) {
        const w = Number(wk)
        if (w > reg) playoffs += v
        else if (w > cur) ros += v
      }
      return { ...p, proj: p.projIf, ros: Math.round(ros * 10) / 10, playoffs: Math.round(playoffs * 10) / 10 }
    }),
  }
}

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  useEffect(() => {
    const sync = () => {
      noteHash(window.location.hash || '#team')
      setRoute(parseRoute(window.location.hash))
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return route
}

export function App() {
  const [rawData, setData] = useState<FantasyData | null>(null)
  const [theme, setTheme] = useState<Theme>(readTheme)
  const [mode, setModeState] = useState<ProjMode>(readMode)
  useMagneticHover()
  const setMode = (m: ProjMode) => {
    setModeState(m)
    try {
      localStorage.setItem('projMode', m)
    } catch {
      /* private mode: the choice just won't persist */
    }
  }
  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('deskTheme', next)
    } catch {
      /* private mode: the choice just won't persist */
    }
  }
  const data = useMemo(() => withMode(rawData, mode), [rawData, mode])
  const [error, setError] = useState<string | null>(null)
  const route = useRoute()
  const engine = useEngine(data)
  const current = navCurrent(route)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    loadData().then(setData).catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const target = e.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }
      const hit = NAV.find((item) => item.key === e.key)
      if (!hit) return
      e.preventDefault()
      window.location.hash = hit.id
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tradeIds = useMemo(
    () => (engine?.trades ?? []).flatMap((ev) => [...ev.trade.give, ...ev.trade.get].map((p) => p.id)),
    [engine?.trades],
  )
  const lore = useDeskLore(route.kind, route.kind === 'nfl' ? route.abbr : route.kind === 'screen' ? route.id : route.id, data, tradeIds)
  const onBoard = current === 'games'
  const bareTitle = route.kind === 'nfl' ? route.abbr : route.kind === 'player' ? 'Player' : route.kind === 'game' ? 'Game' : route.id === 'news' ? 'News' : route.id === 'games' ? 'Games' : 'My team'
  const showRail = Boolean(engine) && !onBoard && route.kind === 'screen' && route.id !== 'news'
  const desk = engine
    ? {
        me: engine.d.teams.find((t) => t.id === engine.d.meta.myTeamId)!,
        updated: new Date(engine.d.meta.generatedAt),
      }
    : null

  let main: JSX.Element
  if (route.kind === 'player') main = <PlayerPage id={route.id} />
  else if (route.kind === 'nfl') main = <TeamPage abbr={route.abbr} />
  else if (route.kind === 'game') main = <Board focusId={route.id} />
  else if (route.id === 'games') main = <Board focusId={null} />
  else if (route.id === 'news') main = <NewsPage />
  else if (error) main = (
    <EmptyState title="Couldn't load your league" body={error}>
      <p className="news-next"><a className="dest" href="#games">Games</a><a className="dest" href="#news">News</a></p>
    </EmptyState>
  )
  else if (!engine) main = <Skeleton variant="desk" label="Pulling your league onto the desk" />
  else main = LEAGUE_SCREENS[route.id] ?? <Roster />

  const shell = (
    <div className={`${showRail ? 'app' : 'app no-rail'}${onBoard ? ' games-desk' : ''}`}>
      <div className="atmosphere" aria-hidden="true">
        <span className="lava lava-a" />
        <span className="lava lava-b" />
        <span className="lava lava-c" />
        <span className="lava lava-d" />
        <span className="lava lava-e" />
      </div>
      <header className="masthead">
        {desk ? (
          <>
            <div className="team">
              <p className="kicker">
                <QuietDot open={lore.quietOpen} onToggle={lore.setQuietOpen} />
                <button type="button" className="mark-tap" onClick={lore.tapCoincidence}>Fantasy desk</button>
              </p>
              <h1>{desk.me.name}</h1>
              <p className="sub">
                {engine!.d.meta.leagueName}, {engine!.d.meta.scoring},{' '}
                <button type="button" className="week-mark" onClick={lore.tapCoincidence}>Week {engine!.d.meta.week}</button>
                <span className="model-tag">New model</span>
              </p>
              {lore.quietOpen && <LoreLine onClose={() => lore.setQuietOpen(false)}>{lore.quietText ?? 'No starter has a projection this week.'}</LoreLine>}
              {lore.coinOpen && <LoreLine onClose={() => lore.setCoinOpen(false)}>{lore.coinText ?? 'Nothing in the standings lines up this week.'}</LoreLine>}
            </div>
            <StatGroup
              label="Season snapshot"
              items={[
                { label: 'Record', value: `${desk.me.wins}-${desk.me.losses}${desk.me.ties ? `-${desk.me.ties}` : ''}` },
                { label: 'Points for', value: desk.me.pf.toFixed(0) },
                { label: 'Playoff odds', value: pct(engine!.sim.playoff[desk.me.id]) },
                { label: 'Bye odds', value: pct(engine!.sim.bye[desk.me.id]) },
                { label: 'Title odds', value: pct(engine!.sim.title[desk.me.id]), tone: 'up' },
                { label: 'Expected payout', value: `$${Math.round(expectedPayout({ title: engine!.sim.title[desk.me.id], second: engine!.sim.second[desk.me.id], third: engine!.sim.third[desk.me.id], mostPoints: engine!.sim.mostPoints[desk.me.id] }) - PAYOUT.buyIn).toLocaleString('en-US')}`, title: `Probability-weighted prizes minus the $${PAYOUT.buyIn} buy-in` },
              ]}
            />
          </>
        ) : (
          <div className="team">
            <p className="kicker"><span className="status-dot accent" aria-hidden />Fantasy desk</p>
            <h1>{bareTitle}</h1>
            <p className="sub">{error ? 'League file not loaded. Games and news still open.' : 'Setting the desk.'}</p>
          </div>
        )}
        <div className="mast-actions">
          <button type="button" className="theme-toggle magnetic" aria-pressed={theme === 'light'} onClick={toggleTheme}>
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <nav className="nav" aria-label="Sections">
        <div className="nav-scroll">
          {NAV.map((s) => (
            <a key={s.id} href={`#${s.id}`} className={current === s.id ? 'on' : ''} aria-current={current === s.id ? 'page' : undefined}>
              {s.label}
              <ShortcutChip keys={s.key} />
            </a>
          ))}
        </div>
        {desk && !onBoard && route.kind === 'screen' && route.id !== 'news' && (
          <div className="modebox" role="group" aria-label="Projection view">
            <span className="modebox-label">Projections</span>
            <button type="button" className={mode === 'expected' ? 'on magnetic' : 'magnetic'} aria-pressed={mode === 'expected'} onClick={() => setMode('expected')} title="Counts the chance an injured player sits (questionable about 63-75% to play)">Expected</button>
            <button type="button" className={mode === 'plays' ? 'on magnetic' : 'magnetic'} aria-pressed={mode === 'plays'} onClick={() => setMode('plays')} title="What a questionable or doubtful player scores if he plays (about 88% of usual)">If he plays</button>
          </div>
        )}
        {desk && (
          <p className="fresh">
            League updated {desk.updated.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </p>
        )}
      </nav>

      <main className="main" id="main">
        {main}
      </main>
      {showRail && <StatRail />}

      <footer className="foot">
        {lore.explored && (
          <div className="lore-foot">
            <button type="button" className="notebook" aria-expanded={lore.noteOpen} onClick={() => lore.setNoteOpen((v) => !v)}>
              <i className="status-dot accent" aria-hidden />
              Notebook
            </button>
            <p className="lore-hint">Keys <kbd className="hint-key">G</kbd> <kbd className="hint-key">A</kbd> <kbd className="hint-key">P</kbd></p>
          </div>
        )}
        {lore.noteOpen && lore.noteText && <LoreLine onClose={() => lore.setNoteOpen(false)}>{lore.noteText}</LoreLine>}
        {lore.gapOpen && lore.gapText && <LoreLine onClose={() => lore.setGapOpen(false)}>{lore.gapText}</LoreLine>}
        {onBoard
          ? 'Spread, total, and moneyline are one book (DraftKings) via ESPN. The price is the market. This page does not place a bet or name a side.'
          : engine
            ? `Sources: ${engine.d.meta.sources.join(', ')}. Projections, odds and acceptance chances are estimates from this app's model, not ESPN's.`
            : 'League file not loaded. Games, clubs, and news still come from the ESPN scoreboard.'}
      </footer>
    </div>
  )

  if (!engine) return <ClipProvider>{shell}</ClipProvider>
  return (
    <ClipProvider>
      <DataProvider engine={engine}>
        <FocusProvider>{shell}</FocusProvider>
      </DataProvider>
    </ClipProvider>
  )
}
