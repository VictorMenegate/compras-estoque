import { useId } from 'react'
import { numero } from './kit/formato.ts'
import type { Resumida } from './regua.tsx'

interface Forma { corpo: string; traco?: string }
const FORMAS: [RegExp, Forma][] = [
  [/caf/i, { corpo: 'M15 10H69V22L75 34V128Q75 132 71 132H13Q9 132 9 128V34L15 22Z', traco: 'M15 22H69M15 16H69' }],
  [/ch[áa]/i, { corpo: 'M12 10H72V132H12Z', traco: 'M8 10H76V26H8Z' }],
  [/lou/i, { corpo: 'M8 26H64V112Q64 132 46 132H26Q8 132 8 112Z', traco: 'M64 48H70Q80 48 80 60V80Q80 94 66 96H64' }],
  [/limp/i, { corpo: 'M32 10H52V32Q70 40 70 58V126Q70 132 64 132H20Q14 132 14 126V58Q14 40 32 32Z', traco: 'M32 24H52' }],
  [/prep/i, { corpo: 'M20 10H64V26Q76 34 76 50V124Q76 132 68 132H16Q8 132 8 124V50Q8 34 20 26Z', traco: 'M20 20H64' }],
]
const CAIXA: Forma = { corpo: 'M6 14H78V132H6Z', traco: 'M36 14V34H48V14' }
const PISO = 132
const TOPO = 12

/** Embalagem em pé: a altura cheia é o alvo de estoque; dentro, o que há, o que vem e o que falta comprar. */
export function Pote({ item: i, compra, marcas }: { item: Resumida; compra: number; marcas?: boolean }) {
  const id = useId()
  const forma = FORMAS.find(([r]) => r.test(i.categoria))?.[1] ?? CAIXA
  const s = i.sugestao
  const cheio = Math.max(1, s?.alvo ?? 0, i.saldo + i.aCaminho + compra)
  const altura = (n: number) => (n / cheio) * (PISO - TOPO)
  const camada = (de: number, n: number) => ({ x: 0, width: 84, y: PISO - altura(de + n), height: altura(n) })
  const marca = (n: number, rotulo: string) => <g className="pote-marca"><path d={`M0 ${PISO - altura(n)}H${marcas ? 92 : 84}`} />{marcas && <text x="95" y={PISO - altura(n) + 2.5}>{rotulo} {numero(n)}</text>}</g>
  return (
    <svg className="pote" viewBox={marcas ? '-2 6 140 128' : '-2 6 88 127'} aria-hidden="true">
      <defs>
        <clipPath id={`${id}c`}><path d={forma.corpo} /></clipPath>
        <pattern id={`${id}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H3V6H0Z" /></pattern>
      </defs>
      <path className="pote-vidro" d={forma.corpo} />
      <g clipPath={`url(#${id}c)`}>
        <rect className="pote-estoque" {...camada(0, i.saldo)} />
        <rect className="pote-caminho" fill={`url(#${id}h)`} {...camada(i.saldo, i.aCaminho)} />
        <rect className="pote-compra" {...camada(i.saldo + i.aCaminho, compra)} />
      </g>
      <path className={i.saldo ? 'pote-contorno' : 'pote-contorno pote-zerado'} d={`${forma.corpo}${forma.traco ?? ''}`} />
      {s && s.ponto > 0 && marca(s.ponto, 'ponto')}
      {marcas && s && s.alvo > 0 && marca(s.alvo, 'alvo')}
    </svg>
  )
}
