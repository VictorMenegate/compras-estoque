import { ajustarLote } from './reposicao.ts'

export interface Oferta {
  fornecedorId: number
  frete: number
  pedidoMinimo: number
  precos: { itemId: number; preco: number; multiplo: number; minimo: number }[]
}
export interface Necessidade { itemId: number; qtd: number }
export interface Escolha { itemId: number; fornecedorId: number }
export interface LinhaPlano extends Escolha { qtd: number; preco: number; total: number }
export interface PartePlano { fornecedorId: number; itens: number; frete: number; faltaParaMinimo: number }
export interface Plano { linhas: LinhaPlano[]; partes: PartePlano[]; semOferta: number[]; total: number; atendeMinimo: boolean }

/** Cada fornecedor vende em caixas próprias, então o que se compara é o total da linha, não o preço unitário. */
function linha(n: Necessidade, o: Oferta): LinhaPlano | undefined {
  const p = o.precos.find((x) => x.itemId === n.itemId)
  if (!p) return
  const qtd = ajustarLote(n.qtd, p.multiplo, p.minimo)
  return { itemId: n.itemId, fornecedorId: o.fornecedorId, qtd, preco: p.preco, total: qtd * p.preco }
}

function fechar(linhas: LinhaPlano[], ofertas: Oferta[], semOferta: number[]): Plano {
  const partes = ofertas.flatMap((o) => {
    const minhas = linhas.filter((l) => l.fornecedorId === o.fornecedorId)
    if (!minhas.length) return []
    const itens = minhas.reduce((s, l) => s + l.total, 0)
    return [{ fornecedorId: o.fornecedorId, itens, frete: o.frete, faltaParaMinimo: Math.max(0, o.pedidoMinimo - itens) }]
  })
  return { linhas, partes, semOferta, total: partes.reduce((s, p) => s + p.itens + p.frete, 0), atendeMinimo: partes.every((p) => !p.faltaParaMinimo) }
}

/** Custo de uma escolha feita à mão. Escolha sem preço conta como item sem oferta. */
export function avaliar(necessidades: Necessidade[], ofertas: Oferta[], escolhas: Escolha[]): Plano {
  const semOferta: number[] = []
  const linhas = necessidades.flatMap((n) => {
    const e = escolhas.find((x) => x.itemId === n.itemId)
    const o = ofertas.find((x) => x.fornecedorId === e?.fornecedorId)
    const l = o && linha(n, o)
    if (!l) semOferta.push(n.itemId)
    return l ? [l] : []
  })
  return fechar(linhas, ofertas, semOferta)
}

function maisBarato(necessidades: Necessidade[], ofertas: Oferta[]): Plano {
  const semOferta: number[] = []
  const linhas = necessidades.flatMap((n) => {
    const melhor = ofertas.flatMap((o) => linha(n, o) ?? []).sort((a, b) => a.total - b.total || a.fornecedorId - b.fornecedorId)[0]
    if (!melhor) semOferta.push(n.itemId)
    return melhor ? [melhor] : []
  })
  return fechar(linhas, ofertas, semOferta)
}

/** Atender mais itens vem primeiro, depois respeitar o pedido mínimo, depois o total e, no empate, menos ordens. */
const ordem = (a: Plano, b: Plano) =>
  a.semOferta.length - b.semOferta.length || Number(b.atendeMinimo) - Number(a.atendeMinimo) || a.total - b.total || a.partes.length - b.partes.length

export const MAX_FORNECEDORES = 8
/**
 * O menor preço por item ignora frete e pedido mínimo. Aqui cada grupo de fornecedores é testado
 * (até 255 grupos), com cada item no mais barato daquele grupo.
 */
export function comparar(necessidades: Necessidade[], ofertas: Oferta[]): { melhor: Plano; porItem: Plano; unico: Plano | null } {
  if (ofertas.length > MAX_FORNECEDORES) throw new RangeError(`No máximo ${MAX_FORNECEDORES} fornecedores`)
  const porItem = maisBarato(necessidades, ofertas)
  let melhor = porItem
  let unico: Plano | null = null
  for (let bits = 1; bits < 1 << ofertas.length; bits++) {
    const grupo = ofertas.filter((_, i) => bits & (1 << i))
    const plano = maisBarato(necessidades, grupo)
    if (ordem(plano, melhor) < 0) melhor = plano
    if (grupo.length === 1 && !plano.semOferta.length && (!unico || ordem(plano, unico) < 0)) unico = plano
  }
  return { melhor, porItem, unico }
}
