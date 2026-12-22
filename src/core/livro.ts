import { ErroDeRegra } from './erro.ts'
import { diaBr, diaDe } from './tempo.ts'

export type TipoMovimento = 'inicial' | 'compra' | 'entrada' | 'venda' | 'consumo' | 'perda' | 'contagem' | 'estorno'

export interface Lancamento {
  id: number
  data: string
  tipo: TipoMovimento
  /** Com sinal. Null na contagem, que informa o saldo e não a diferença. */
  qtd: number | null
  contado: number | null
  /** Custo total em centavos. Null numa entrada: vale o custo médio do momento. */
  custo: number | null
  estornoDe: number | null
}
export interface Estado { qtd: number; valor: number; medio: number }
export interface Linha { id: number; qtd: number; valor: number; saldoQtd: number; saldoValor: number; medio: number }

export const ZERADO: Estado = { qtd: 0, valor: 0, medio: 0 }

/** O estorno mora colado no original: o livro volta ao ponto exato em que estava. */
const grupo = (l: Lancamento) => l.estornoDe ?? l.id
export const comparar = (a: Lancamento, b: Lancamento) =>
  a.data < b.data ? -1 : a.data > b.data ? 1 : grupo(a) - grupo(b) || a.id - b.id

/** Custo da parte que sai. O saldo guarda o valor total, então o arredondamento nunca se acumula. */
const valorDe = (e: Estado, qtd: number) => (qtd === e.qtd ? e.valor : Math.round((e.valor * qtd) / e.qtd))

function valorar(e: Estado, l: Lancamento, qtd: number, valores: Map<number, number>): number {
  if (l.estornoDe !== null) {
    const original = valores.get(l.estornoDe)
    if (original === undefined) throw new Error(`Estorno ${l.id} sem o lançamento ${l.estornoDe}`)
    return -original
  }
  if (qtd > 0) return l.custo ?? (e.qtd > 0 ? Math.round((e.valor * qtd) / e.qtd) : Math.round(e.medio * qtd))
  return qtd === 0 ? 0 : -valorDe(e, -qtd)
}

/** Percorre os lançamentos em ordem de data a partir de um saldo conhecido. Recusa saldo negativo em qualquer ponto. */
export function processar(lancamentos: Lancamento[], inicio: Estado = ZERADO): { linhas: Linha[]; fim: Estado } {
  let e = inicio
  const valores = new Map<number, number>()
  const linhas = [...lancamentos].sort(comparar).map((l) => {
    const qtd = l.contado !== null ? l.contado - e.qtd : l.qtd!
    const saldoQtd = e.qtd + qtd
    if (saldoQtd < 0) throw new ErroDeRegra(`O saldo ficaria em ${saldoQtd} no dia ${diaBr(diaDe(l.data))}`, 409)
    const valor = valorar(e, l, qtd, valores)
    valores.set(l.id, valor)
    const saldoValor = e.valor + valor
    e = { qtd: saldoQtd, valor: saldoValor, medio: saldoQtd > 0 ? saldoValor / saldoQtd : e.medio }
    return { id: l.id, qtd, valor, saldoQtd, saldoValor, medio: e.medio }
  })
  return { linhas, fim: e }
}
