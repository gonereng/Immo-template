'use client'
import Link from 'next/link'
import React, { useCallback, useEffect, useMemo, useState } from 'react'

type Lang = 'de' | 'en'
type Kpis = {
  activeListings: number
  newListings: number
  closed: number
  avgDaysOnMarketSale: number | null
  avgDaysOnMarketRent: number | null
  avgPriceReductionPct: number | null
  newLeads: number
  wonLeads: number
  conversionPct: number | null
  viewings: number
  revenueNet: number
  paidNet: number
  pipelineNet: number
}
type Data = {
  period: { from: string; to: string }
  kpis: Kpis
  funnel: { stage: string; count: number }[]
  sources: { source: string; label: string; leads: number; viewings: number; won: number; conversion: number | null }[]
  agents: { id: number; name: string; leads: number; won: number; closed: number; revenueNet: number }[]
  monthly: { month: string; leads: number; closings: number; revenueNet: number }[]
  channels: { channel: string; views: number; enquiries: number; favourites: number }[]
  priceReductions: { id: number; reference?: string | null; title: string; status?: string | null; first: number; current: number; changePct: number; daysOnMarket: number | null }[]
}

const T = {
  de: {
    title: 'Auswertungen',
    from: 'Von',
    to: 'Bis',
    agent: 'Makler',
    allAgents: 'Alle',
    presets: { '30': '30 Tage', '90': '90 Tage', '365': '12 Monate', ytd: 'Lfd. Jahr' },
    activeListings: 'Aktive Objekte',
    newListings: 'Neu veröffentlicht',
    closed: 'Abschlüsse',
    domSale: 'Ø Vermarktungsdauer Kauf',
    domRent: 'Ø Vermarktungsdauer Miete',
    reduction: 'Ø Preisänderung',
    newLeads: 'Neue Leads',
    conversion: 'Abschlussquote',
    viewings: 'Besichtigungen',
    revenue: 'Umsatz netto',
    paid: 'davon bezahlt',
    pipeline: 'Pipeline (offene Deals)',
    days: 'Tage',
    monthly: 'Letzte 12 Monate',
    leadsPerMonth: 'Leads pro Monat',
    closingsPerMonth: 'Abschlüsse pro Monat',
    revenuePerMonth: 'Umsatz netto pro Monat',
    funnel: 'Lead-Trichter',
    stages: { lead: 'Lead', viewing: 'Besichtigung', offer: 'Angebot', won: 'Gewonnen' } as Record<string, string>,
    sources: 'Lead-Quellen',
    source: 'Quelle',
    leads: 'Leads',
    won: 'Gewonnen',
    agents: 'Makler',
    name: 'Name',
    channels: 'Reichweite nach Kanal',
    channel: 'Kanal',
    views: 'Aufrufe',
    enquiries: 'Anfragen',
    favourites: 'Merkliste',
    reductions: 'Größte Preisänderungen',
    object: 'Objekt',
    firstPrice: 'Erster Preis',
    currentPrice: 'Aktuell',
    change: 'Änderung',
    dom: 'Tage am Markt',
    table: 'Als Tabelle',
    month: 'Monat',
    empty: 'Keine Daten im Zeitraum.',
    loading: 'Lädt …',
    error: 'Fehler beim Laden',
    ofLeads: 'der Leads',
  },
  en: {
    title: 'Analytics',
    from: 'From',
    to: 'To',
    agent: 'Agent',
    allAgents: 'All',
    presets: { '30': '30 days', '90': '90 days', '365': '12 months', ytd: 'Year to date' },
    activeListings: 'Active listings',
    newListings: 'Newly published',
    closed: 'Closings',
    domSale: 'Avg. days on market (sale)',
    domRent: 'Avg. days on market (rent)',
    reduction: 'Avg. price change',
    newLeads: 'New leads',
    conversion: 'Conversion',
    viewings: 'Viewings',
    revenue: 'Revenue (net)',
    paid: 'of which paid',
    pipeline: 'Pipeline (open deals)',
    days: 'days',
    monthly: 'Last 12 months',
    leadsPerMonth: 'Leads per month',
    closingsPerMonth: 'Closings per month',
    revenuePerMonth: 'Net revenue per month',
    funnel: 'Lead funnel',
    stages: { lead: 'Lead', viewing: 'Viewing', offer: 'Offer', won: 'Won' } as Record<string, string>,
    sources: 'Lead sources',
    source: 'Source',
    leads: 'Leads',
    won: 'Won',
    agents: 'Agents',
    name: 'Name',
    channels: 'Reach by channel',
    channel: 'Channel',
    views: 'Views',
    enquiries: 'Enquiries',
    favourites: 'Saved',
    reductions: 'Largest price changes',
    object: 'Listing',
    firstPrice: 'First price',
    currentPrice: 'Current',
    change: 'Change',
    dom: 'Days on market',
    table: 'Show as table',
    month: 'Month',
    empty: 'No data in this period.',
    loading: 'Loading …',
    error: 'Could not load',
    ofLeads: 'of leads',
  },
}

const CSS = `
.an { --an-series: #257de0; --an-grid: var(--theme-elevation-100); --an-muted: var(--theme-elevation-500); --an-card: var(--theme-elevation-50); padding-bottom: 48px; }
[data-theme=dark] .an { --an-series: #338ced; }
.an h1 { margin: 24px 0 12px; }
.an h2 { font-size: 16px; margin: 32px 0 12px; }
.an .filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; margin-bottom: 16px; }
.an .filters label { display: flex; flex-direction: column; font-size: 12px; color: var(--an-muted); gap: 2px; }
.an input, .an select { padding: 6px 8px; border: 1px solid var(--theme-elevation-250); border-radius: 4px; background: var(--theme-input-bg, var(--theme-elevation-0)); color: inherit; font: inherit; }
.an .preset { padding: 6px 10px; border-radius: 4px; border: 1px solid var(--theme-elevation-250); background: var(--an-card); color: inherit; cursor: pointer; font-size: 13px; }
.an .preset[aria-pressed=true] { border-color: var(--theme-text); font-weight: 600; }
.an .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }
.an .tile { background: var(--an-card); border-radius: 6px; padding: 12px 14px; }
.an .tile .v { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
.an .tile .l { font-size: 12px; color: var(--an-muted); margin-top: 2px; }
.an .tile .s { font-size: 12px; color: var(--an-muted); }
.an .charts { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
.an .chart { background: var(--an-card); border-radius: 6px; padding: 12px 14px; position: relative; }
.an .chart h3 { font-size: 13px; font-weight: 600; margin: 0 0 8px; }
.an svg text { fill: var(--an-muted); font-size: 10px; }
.an .bar { fill: var(--an-series); }
.an .hit { fill: transparent; cursor: default; }
.an .hit:hover + .bar, .an .bar.hover { opacity: .8; }
.an .tip { position: absolute; pointer-events: none; background: var(--theme-elevation-900); color: var(--theme-elevation-0); padding: 4px 8px; border-radius: 4px; font-size: 12px; white-space: nowrap; transform: translate(-50%, -100%); z-index: 2; }
.an details { margin-top: 6px; font-size: 12px; }
.an summary { cursor: pointer; color: var(--an-muted); }
.an table { border-collapse: collapse; width: 100%; font-size: 13px; }
.an th, .an td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--an-grid); }
.an td.n, .an th.n { text-align: right; font-variant-numeric: tabular-nums; }
.an .funnel .row { display: grid; grid-template-columns: 110px 1fr 120px; gap: 8px; align-items: center; margin: 4px 0; font-size: 13px; }
.an .funnel .track { height: 14px; }
.an .funnel .fill { height: 14px; background: var(--an-series); border-radius: 0 4px 4px 0; min-width: 2px; }
.an .funnel .num { font-variant-numeric: tabular-nums; color: var(--an-muted); }
.an .funnel .num b { color: var(--theme-text); }
.an .muted { color: var(--an-muted); }
`

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

function presetRange(p: string): { from: string; to: string } {
  const to = new Date()
  if (p === 'ytd') return { from: `${to.getFullYear()}-01-01`, to: isoDay(to) }
  return { from: isoDay(new Date(to.getTime() - Number(p) * 86_400_000)), to: isoDay(to) }
}

/** Single-series column chart: one y-axis, thin bars with 4px rounded top, hover tooltip, table view. */
function BarChart({ title, rows, fmt, lang, monthFmt }: { title: string; rows: { label: string; value: number }[]; fmt: (n: number) => string; lang: Lang; monthFmt: (m: string) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null)
  const W = 320
  const H = 150
  const padL = 40
  const padB = 18
  const padT = 6
  const max = Math.max(1, ...rows.map((r) => r.value))
  const min = Math.min(0, ...rows.map((r) => r.value))
  const nice = niceMax(max)
  const span = nice - min || 1
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - min) / span)
  const band = (W - padL) / rows.length
  const bw = Math.max(4, Math.min(18, band * 0.55))
  const ticks = [min, (nice + min) / 2, nice].filter((v, i, a) => a.indexOf(v) === i)
  return (
    <div className="chart">
      <h3>{title}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--an-grid)" strokeWidth={1} />
            <text x={padL - 4} y={y(t) + 3} textAnchor="end">
              {compact(t, lang)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x = padL + band * i + (band - bw) / 2
          const top = y(Math.max(0, r.value))
          const bottom = y(Math.min(0, r.value))
          const h = Math.max(r.value === 0 ? 0 : 1, bottom - top)
          const rad = Math.min(4, h, bw / 2)
          const up = r.value >= 0
          return (
            <g
              key={r.label}
              onMouseEnter={(e) => {
                const svg = (e.currentTarget as SVGGElement).ownerSVGElement!
                const box = svg.getBoundingClientRect()
                const host = (svg.parentElement as HTMLElement).getBoundingClientRect()
                const k = box.width / W
                setHover(i)
                setTip({ x: box.left - host.left + (padL + band * i + band / 2) * k, y: box.top - host.top + y(Math.max(0, r.value)) * k - 6 })
              }}
            >
              <rect className="hit" x={padL + band * i} y={padT} width={band} height={H - padT - padB} />
              {h > 0 && <path className={`bar${hover === i ? ' hover' : ''}`} d={roundedBar(x, top, bw, h, rad, up)} />}
              {((rows.length - 1 - i) % 2 === 0 || rows.length <= 6) && (
                <text x={x + bw / 2} y={H - 4} textAnchor="middle">
                  {monthFmt(r.label)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {hover !== null && tip && rows[hover] && (
        <div className="tip" style={{ left: tip.x, top: tip.y }}>
          {monthFmt(rows[hover].label)}: <b>{fmt(rows[hover].value)}</b>
        </div>
      )}
      <details>
        <summary>{T[lang].table}</summary>
        <table>
          <thead>
            <tr>
              <th>{T[lang].month}</th>
              <th className="n">{title}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td>{monthFmt(r.label)}</td>
                <td className="n">{fmt(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

function roundedBar(x: number, top: number, w: number, h: number, r: number, up: boolean) {
  // rounded data-end (top for positive bars, bottom for negative), square at the baseline
  if (up) return `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + h}Z`
  const b = top + h
  return `M${x},${top}V${b - r}Q${x},${b} ${x + r},${b}H${x + w - r}Q${x + w},${b} ${x + w},${b - r}V${top}Z`
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}

const compact = (n: number, lang: Lang) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'de-DE', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

export default function AnalyticsClient({ lang, agents, isAgent }: { lang: Lang; agents: { id: number; name: string }[]; isAgent: boolean }) {
  const t = T[lang]
  const loc = lang === 'en' ? 'en-GB' : 'de-DE'
  const [preset, setPreset] = useState<string | null>('90')
  const [range, setRange] = useState(() => presetRange('90'))
  const [agent, setAgent] = useState('')
  const [data, setData] = useState<Data | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')

  const money = useMemo(() => new Intl.NumberFormat(loc, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }), [loc])
  const num = useMemo(() => new Intl.NumberFormat(loc, { maximumFractionDigits: 1 }), [loc])
  const pct = useCallback((n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${num.format(n)} %`), [num])
  const monthFmt = useCallback((m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(loc, { month: 'short', timeZone: 'UTC' }), [loc])

  useEffect(() => {
    let alive = true
    const q = new URLSearchParams({ from: range.from, to: range.to, locale: lang })
    if (agent) q.set('agent', agent)
    fetch(`/api/analytics?${q}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Data) => {
        if (!alive) return
        setData(d)
        setState('ok')
      })
      .catch(() => alive && setState('error'))
    return () => {
      alive = false
    }
  }, [range, agent, lang])

  const pick = (p: string) => {
    setPreset(p)
    setState('loading')
    setRange(presetRange(p))
  }
  const k = data?.kpis
  const funnelMax = Math.max(1, ...(data?.funnel.map((f) => f.count) ?? [1]))

  return (
    <div className="an">
      <style>{CSS}</style>
      <h1>📊 {t.title}</h1>
      <div className="filters">
        {(Object.keys(t.presets) as (keyof typeof t.presets)[]).map((p) => (
          <button key={p} type="button" className="preset" aria-pressed={preset === p} onClick={() => pick(p)}>
            {t.presets[p]}
          </button>
        ))}
        <label>
          {t.from}
          <input
            type="date"
            value={range.from}
            max={range.to}
            onChange={(e) => {
              setPreset(null)
              setState('loading')
              setRange((r) => ({ ...r, from: e.target.value }))
            }}
          />
        </label>
        <label>
          {t.to}
          <input
            type="date"
            value={range.to}
            min={range.from}
            onChange={(e) => {
              setPreset(null)
              setState('loading')
              setRange((r) => ({ ...r, to: e.target.value }))
            }}
          />
        </label>
        {!isAgent && agents.length > 0 && (
          <label>
            {t.agent}
            <select
              value={agent}
              onChange={(e) => {
                setState('loading')
                setAgent(e.target.value)
              }}
            >
              <option value="">{t.allAgents}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {state === 'loading' && <span className="muted">{t.loading}</span>}
        {state === 'error' && <span>⚠️ {t.error}</span>}
      </div>

      {k && data && (
        <>
          <div className="tiles">
            <Tile v={num.format(k.activeListings)} l={t.activeListings} />
            <Tile v={num.format(k.newListings)} l={t.newListings} />
            <Tile v={num.format(k.closed)} l={t.closed} />
            <Tile v={k.avgDaysOnMarketSale === null ? '—' : `${num.format(k.avgDaysOnMarketSale)}`} l={t.domSale} s={t.days} />
            <Tile v={k.avgDaysOnMarketRent === null ? '—' : `${num.format(k.avgDaysOnMarketRent)}`} l={t.domRent} s={t.days} />
            <Tile v={pct(k.avgPriceReductionPct)} l={t.reduction} />
            <Tile v={num.format(k.newLeads)} l={t.newLeads} />
            <Tile v={k.conversionPct === null ? '—' : `${num.format(k.conversionPct)} %`} l={t.conversion} s={`${k.wonLeads} / ${k.newLeads}`} />
            <Tile v={num.format(k.viewings)} l={t.viewings} />
            <Tile v={money.format(k.revenueNet)} l={t.revenue} s={`${t.paid}: ${money.format(k.paidNet)}`} />
            <Tile v={money.format(k.pipelineNet)} l={t.pipeline} />
          </div>

          <h2>{t.monthly}</h2>
          <div className="charts">
            <BarChart title={t.leadsPerMonth} rows={data.monthly.map((m) => ({ label: m.month, value: m.leads }))} fmt={(n) => num.format(n)} lang={lang} monthFmt={monthFmt} />
            <BarChart title={t.closingsPerMonth} rows={data.monthly.map((m) => ({ label: m.month, value: m.closings }))} fmt={(n) => num.format(n)} lang={lang} monthFmt={monthFmt} />
            <BarChart title={t.revenuePerMonth} rows={data.monthly.map((m) => ({ label: m.month, value: m.revenueNet }))} fmt={(n) => money.format(n)} lang={lang} monthFmt={monthFmt} />
          </div>

          <h2>{t.funnel}</h2>
          <div className="funnel" role="table" aria-label={t.funnel}>
            {data.funnel.map((f) => (
              <div className="row" role="row" key={f.stage}>
                <span role="cell">{t.stages[f.stage] ?? f.stage}</span>
                <div className="track" role="cell">
                  <div className="fill" style={{ width: `${(f.count / funnelMax) * 100}%` }} title={`${f.count}`} />
                </div>
                <span className="num" role="cell">
                  <b>{num.format(f.count)}</b>
                  {f.stage !== 'lead' && data.funnel[0].count > 0 && ` · ${num.format(Math.round((f.count / data.funnel[0].count) * 1000) / 10)} %`}
                </span>
              </div>
            ))}
          </div>

          <h2>{t.sources}</h2>
          {data.sources.length === 0 ? (
            <p className="muted">{t.empty}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>{t.source}</th>
                  <th className="n">{t.leads}</th>
                  <th className="n">{t.viewings}</th>
                  <th className="n">{t.won}</th>
                  <th className="n">{t.conversion}</th>
                </tr>
              </thead>
              <tbody>
                {data.sources.map((s) => (
                  <tr key={s.source}>
                    <td>{s.label}</td>
                    <td className="n">{s.leads}</td>
                    <td className="n">{s.viewings}</td>
                    <td className="n">{s.won}</td>
                    <td className="n">{s.conversion === null ? '—' : `${num.format(s.conversion)} %`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {!isAgent && !agent && data.agents.length > 0 && (
            <>
              <h2>{t.agents}</h2>
              <table>
                <thead>
                  <tr>
                    <th>{t.name}</th>
                    <th className="n">{t.leads}</th>
                    <th className="n">{t.won}</th>
                    <th className="n">{t.closed}</th>
                    <th className="n">{t.revenue}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.agents.map((a) => (
                    <tr key={a.id}>
                      <td>{a.name}</td>
                      <td className="n">{a.leads}</td>
                      <td className="n">{a.won}</td>
                      <td className="n">{a.closed}</td>
                      <td className="n">{money.format(a.revenueNet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <h2>{t.channels}</h2>
          {data.channels.length === 0 ? (
            <p className="muted">{t.empty}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>{t.channel}</th>
                  <th className="n">{t.views}</th>
                  <th className="n">{t.enquiries}</th>
                  <th className="n">{t.favourites}</th>
                  <th className="n">{t.enquiries} / {t.views}</th>
                </tr>
              </thead>
              <tbody>
                {data.channels.map((c) => (
                  <tr key={c.channel}>
                    <td>{c.channel}</td>
                    <td className="n">{num.format(c.views)}</td>
                    <td className="n">{num.format(c.enquiries)}</td>
                    <td className="n">{num.format(c.favourites)}</td>
                    <td className="n">{c.views ? `${num.format(Math.round((c.enquiries / c.views) * 1000) / 10)} %` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2>{t.reductions}</h2>
          {data.priceReductions.length === 0 ? (
            <p className="muted">{t.empty}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>{t.object}</th>
                  <th className="n">{t.firstPrice}</th>
                  <th className="n">{t.currentPrice}</th>
                  <th className="n">{t.change}</th>
                  <th className="n">{t.dom}</th>
                </tr>
              </thead>
              <tbody>
                {data.priceReductions.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/collections/listings/${r.id}`}>
                        {r.reference ? `${r.reference} · ` : ''}
                        {r.title}
                      </Link>
                    </td>
                    <td className="n">{money.format(r.first)}</td>
                    <td className="n">{money.format(r.current)}</td>
                    <td className="n">{pct(r.changePct)}</td>
                    <td className="n">{r.daysOnMarket ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  )
}

function Tile({ v, l, s }: { v: string; l: string; s?: string }) {
  return (
    <div className="tile">
      <div className="v">{v}</div>
      <div className="l">{l}</div>
      {s && <div className="s">{s}</div>}
    </div>
  )
}
