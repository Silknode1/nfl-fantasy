import { Fragment, useMemo } from 'react'
import { useEngineCtx } from '../dataContext'
import { useNumbered } from '../focus'
import { fmt, pct } from '../components/bits'
import { GlassCard } from '../components/glass'
import { expectedPayout, PAYOUT } from '../engine/sim'
import { DRIVER_NOTE, SIM_ODDS_NOTE, simDrivers } from '../league/drivers'
import { LEAGUE_SECTION_ORDER, type LeagueSection } from '../league/sections'
import { rankCell } from '../league/shade'
import { seedsNow, STANDINGS_RULE, standingsOrder } from '../league/standings'

const KEYS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'BENCH', 'OVERALL'] as const
const LABEL: Record<(typeof KEYS)[number], string> = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'Flex', BENCH: 'Bench', OVERALL: 'Lineup' }

const recordOf = (t: { wins: number; losses: number; ties: number }) => `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`
const dollars = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

export function League() {
  const { d, ranks, sim, lab } = useEngineCtx()
  useNumbered([])
  const teams = useMemo(() => standingsOrder(d.teams), [d.teams])
  const drivers = useMemo(() => simDrivers(d, lab.baseOutlook), [d, lab])
  const seeds = useMemo(() => seedsNow(d.teams), [d.teams])
  const n = d.teams.length
  const blocks: Record<LeagueSection, JSX.Element> = {
    ranks: (
      <GlassCard>
        <h2>Position ranks</h2>
        <p className="muted small">
          Same order as the title board. Each cell is the league rank at that spot, from the rest-of-season value of the best starters. 1 is best. Brighter gold is closer to 1.
        </p>
        <div className="table-wrap">
          <table className="league-grid">
            <thead>
              <tr>
                <th className="league-name">Team</th>
                {KEYS.map((k) => <th key={k}>{LABEL[k]}</th>)}
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => {
                const r = ranks[t.id]
                const mine = t.id === d.meta.myTeamId
                return (
                  <tr key={t.id} className={mine ? 'mine' : undefined}>
                    <th className="league-name" scope="row">{t.name}</th>
                    {KEYS.map((k) => {
                      const shade = rankCell(r[k].rank, n)
                      return (
                        <td
                          key={k}
                          className={shade.dark ? 'league-cell dark' : 'league-cell'}
                          style={{ background: shade.background, color: shade.dark ? 'var(--accent-ink)' : undefined }}
                          title={`${t.name} ${LABEL[k]}: rank ${r[k].rank}, ${fmt(r[k].value)} projected pts/wk`}
                        >
                          {r[k].rank}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </GlassCard>
    ),
    title: (
      <GlassCard featured lean>
        <h2>Title board</h2>
        <p className="muted small">{STANDINGS_RULE} {SIM_ODDS_NOTE}</p>
        <p className="muted small">{DRIVER_NOTE}</p>
        <div className="table-wrap">
          <table className="title-board">
            <thead>
              <tr>
                <th className="league-name">Team</th>
                <th>Record</th>
                <th title="Whole percent from this run of simulate(). About ±2 points between runs.">Title</th>
                <th>PF</th>
                <th title="League points against. simulate() does not read this.">PA</th>
                <th title="Regular-season games from this week through the last regular week.">Games left</th>
                <th title="Mean projected lineup points in the games simulate() still plays.">Lineup</th>
                <th title="Mean weekly spread on those lineup scores.">Spread</th>
                <th title="Mean projected lineup points of the opponents in those same games.">Opponents</th>
                <th title="Current standings place: win percentage, then points for.">Seed</th>
                <th>Playoffs</th>
                <th>Bye</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => {
                const drv = drivers.get(t.id)
                const mine = t.id === d.meta.myTeamId
                return (
                  <tr key={t.id} className={mine ? 'title-team mine' : 'title-team'}>
                    <th className="league-name" scope="row">{t.name}</th>
                    <td>{recordOf(t)}</td>
                    <td>{pct(sim.title[t.id])}</td>
                    <td>{fmt(t.pf, 1)}</td>
                    <td>{fmt(t.pa, 1)}</td>
                    <td>{drv ? drv.gamesLeft : '–'}</td>
                    <td>{drv ? fmt(drv.projPerWeek) : '–'}</td>
                    <td>{drv ? fmt(drv.sdPerWeek) : '–'}</td>
                    <td>{drv ? fmt(drv.oppPerWeek) : '–'}</td>
                    <td>{seeds.get(t.id) ?? '–'}</td>
                    <td>{pct(sim.playoff[t.id])}</td>
                    <td>{pct(sim.bye[t.id])}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </GlassCard>
    ),
    payout: (
      <GlassCard>
        <h2>Payout odds</h2>
        <p className="muted small">
          Buy-in {dollars(PAYOUT.buyIn)}. Champion {dollars(PAYOUT.champion)}, second {dollars(PAYOUT.second)}, third {dollars(PAYOUT.third)}, most regular-season points {dollars(PAYOUT.mostPoints)}.
          Third is the winner of the Week {d.meta.lastWeek} game between the two semifinal losers. Most points is points for through Week {d.meta.regularWeeks}. Playoff games are not added.
          Expected is the probability-weighted prizes from this run of simulate(). Net subtracts the buy-in. These frequencies move about ±2 points between runs.
        </p>
        <div className="table-wrap">
          <table className="title-board">
            <thead>
              <tr>
                <th className="league-name">Team</th>
                <th>Champion</th>
                <th>2nd</th>
                <th>3rd</th>
                <th>Most points</th>
                <th>Expected</th>
                <th>Net</th>
              </tr>
            </thead>
            <tbody>
              {[...teams].sort((a, b) => expectedPayout({ title: sim.title[b.id], second: sim.second[b.id], third: sim.third[b.id], mostPoints: sim.mostPoints[b.id] }) - expectedPayout({ title: sim.title[a.id], second: sim.second[a.id], third: sim.third[a.id], mostPoints: sim.mostPoints[a.id] })).map((t) => {
                const gross = expectedPayout({ title: sim.title[t.id], second: sim.second[t.id], third: sim.third[t.id], mostPoints: sim.mostPoints[t.id] })
                const mine = t.id === d.meta.myTeamId
                return (
                  <tr key={t.id} className={mine ? 'title-team mine' : 'title-team'}>
                    <th className="league-name" scope="row">{t.name}</th>
                    <td>{pct(sim.title[t.id])}</td>
                    <td>{pct(sim.second[t.id])}</td>
                    <td>{pct(sim.third[t.id])}</td>
                    <td>{pct(sim.mostPoints[t.id])}</td>
                    <td>{dollars(gross)}</td>
                    <td>{dollars(gross - PAYOUT.buyIn)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </GlassCard>
    ),
  }
  return (
    <div className="screen" data-league-order={LEAGUE_SECTION_ORDER.join(',')}>
      {LEAGUE_SECTION_ORDER.map((id) => <Fragment key={id}>{blocks[id]}</Fragment>)}
    </div>
  )
}
