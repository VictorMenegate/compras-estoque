import { useEffect, useRef, useState } from 'react'

/** Largura real do elemento: o desenho a acompanha e o texto do eixo não encolhe no celular. */
export function useLargura<T extends Element>(inicial: number) {
  const ref = useRef<T>(null)
  const [largura, setLargura] = useState(inicial)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setLargura(Math.max(240, Math.round(e!.contentRect.width))))
    o.observe(ref.current!)
    return () => o.disconnect()
  }, [])
  return [ref, largura] as const
}

export interface Serie { nome: string; valores: (number | null)[]; cor?: string; tracejada?: boolean }
const PE = 24
/** Linhas com leitura por coluna. Valor null abre um vão na linha. */
export function Linhas(p: { rotulos: string[]; series: Serie[]; formato: (n: number) => string; altura?: number; area?: boolean; semZero?: boolean }) {
  const [i, setI] = useState<number | null>(null)
  const [caixa, L] = useLargura<HTMLElement>(480)
  const A = p.altura ?? 220
  const todos = p.series.flatMap((s) => s.valores).filter((v): v is number => v !== null)
  const max = Math.max(1, ...todos) * (p.semZero ? 1.02 : 1.08)
  // Preços variam poucos por cento: a partir do zero, a linha ficaria reta.
  const min = p.semZero ? Math.min(...todos, max) * 0.97 : Math.min(0, ...todos)
  const x = (n: number) => 8 + (n * (L - 16)) / Math.max(1, p.rotulos.length - 1)
  const y = (v: number) => 8 + (A - PE - 8) * (1 - (v - min) / (max - min))
  const cor = (s: Serie, n: number) => s.cor ?? `var(--serie-${(n % 5) + 1})`
  const caminho = (vs: (number | null)[]) => {
    let solto = true
    return vs.map((v, n) => { if (v === null) { solto = true; return '' } const c = `${solto ? 'M' : 'L'}${x(n)},${y(v)}`; solto = false; return c }).join('')
  }
  const passo = Math.max(1, Math.ceil(p.rotulos.length / (L < 420 ? 4 : 6)))
  return (
    <figure className="grafico" ref={caixa}>
      <figcaption>{p.series.map((s, n) => { const v = i === null ? null : s.valores[i]; return <span key={s.nome}><i style={{ background: cor(s, n) }} />{s.nome}{v !== null && v !== undefined && <b>{p.formato(v)}</b>}</span> })}{i !== null && <em>{p.rotulos[i]}</em>}</figcaption>
      <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label={p.series.map((s) => s.nome).join(' e ')} onPointerLeave={() => setI(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const n = Math.round((((e.clientX - r.left) / r.width) * L - 8) / ((L - 16) / Math.max(1, p.rotulos.length - 1))); setI(Math.max(0, Math.min(p.rotulos.length - 1, n))) }}>
        {[0, 0.5, 1].map((f) => { const v = min + (max - min) * f; return <g key={f}><line className="grade" x1="0" x2={L} y1={y(v)} y2={y(v)} />{(f > 0 || p.semZero) && <text x="2" y={f > 0 ? y(v) + 12 : y(v) - 4}>{p.formato(v)}</text>}</g> })}
        {p.area && p.series[0] && p.series[0].valores.every((v) => v !== null) && <path fill={cor(p.series[0], 0)} fillOpacity=".16" d={`${caminho(p.series[0].valores)}L${x(p.rotulos.length - 1)},${y(min)}L${x(0)},${y(min)}Z`} />}
        {p.series.map((s, n) => <path key={s.nome} className="linha" stroke={cor(s, n)} strokeDasharray={s.tracejada ? '5 5' : undefined} d={caminho(s.valores)} />)}
        {i !== null && <><line className="mira" x1={x(i)} x2={x(i)} y1="8" y2={A - PE} />{p.series.map((s, n) => { const v = s.valores[i]; return v === null || v === undefined ? null : <circle key={s.nome} cx={x(i)} cy={y(v)} r="4" fill={cor(s, n)} /> })}</>}
        {p.rotulos.map((r, n) => n % passo === 0 && <text key={n} x={x(n)} y={A - 6} textAnchor={n === 0 ? 'start' : n === p.rotulos.length - 1 || n > p.rotulos.length - passo / 2 ? 'end' : 'middle'}>{r}</text>)}
      </svg>
    </figure>
  )
}
