import { ErroDeRegra } from './erro.ts'

export type TipoDivergencia = 'falta' | 'avaria' | 'sobra' | 'preco'
export type Resolucao = 'credito' | 'reposicao' | 'aceita' | 'devolvida'
export const RESOLUCOES: Record<TipoDivergencia, Resolucao[]> = {
  falta: ['reposicao', 'credito'],
  avaria: ['reposicao', 'credito'],
  sobra: ['devolvida'],
  preco: ['aceita', 'credito'],
}

export interface LinhaConferida {
  ordemItemId: number
  pendente: number
  precoOrdem: number
  qtdNota: number
  qtdContada: number
  qtdAvariada: number
  precoNota: number
  aceitarSobra: boolean
}
export interface Divergencia { ordemItemId: number; tipo: TipoDivergencia; qtd: number; valor: number; resolucao: Resolucao | null }
export interface Entrada { ordemItemId: number; qtd: number; custo: number }

/** Divide um total em inteiros proporcionais aos pesos, sem perder nem criar centavo (maiores restos). */
export function ratear(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0)
  if (!pesos.length) return []
  if (soma <= 0) return ratear(total, pesos.map(() => 1))
  const partes = pesos.map((p, i) => ({ i, base: Math.floor((total * p) / soma), resto: (total * p) % soma }))
  let sobra = total - partes.reduce((s, p) => s + p.base, 0)
  for (const p of [...partes].sort((a, b) => b.resto - a.resto || a.i - b.i)) {
    if (sobra-- <= 0) break
    p.base++
  }
  return partes.map((p) => p.base)
}

/**
 * Confere a nota contra a ordem e a contagem. Só entra no estoque o que chegou bom, foi cobrado e foi pedido;
 * o excedente entra se quem confere aceitar. O custo é o da nota, com o frete rateado pelo valor.
 */
export function conferir(linhas: LinhaConferida[], frete: number): { entradas: Entrada[]; divergencias: Divergencia[] } {
  const divergencias: Divergencia[] = []
  const entradas: Entrada[] = []
  for (const l of linhas) {
    if (l.qtdAvariada > l.qtdContada) throw new ErroDeRegra('Avaria maior que a quantidade contada')
    const anotar = (tipo: TipoDivergencia, qtd: number, valor: number, resolucao: Resolucao | null = null) =>
      divergencias.push({ ordemItemId: l.ordemItemId, tipo, qtd, valor, resolucao })
    const boas = l.qtdContada - l.qtdAvariada
    const sobra = Math.max(0, boas - Math.min(l.pendente, l.qtdNota))
    const entra = l.aceitarSobra ? boas : boas - sobra
    if (l.qtdContada < l.qtdNota) anotar('falta', l.qtdNota - l.qtdContada, (l.qtdNota - l.qtdContada) * l.precoNota)
    if (l.qtdAvariada) anotar('avaria', l.qtdAvariada, l.qtdAvariada * l.precoNota)
    if (sobra) anotar('sobra', sobra, sobra * l.precoNota, l.aceitarSobra ? 'aceita' : null)
    if (l.qtdNota && l.precoNota !== l.precoOrdem) anotar('preco', l.qtdNota, (l.precoNota - l.precoOrdem) * l.qtdNota)
    if (entra > 0) entradas.push({ ordemItemId: l.ordemItemId, qtd: entra, custo: entra * l.precoNota })
  }
  if (!entradas.length && !divergencias.length) throw new ErroDeRegra('Nada foi recebido')
  const parcelas = ratear(frete, entradas.map((e) => e.custo))
  return { divergencias, entradas: entradas.map((e, i) => ({ ...e, custo: e.custo + parcelas[i]! })) }
}

export type StatusOrdem = 'rascunho' | 'enviada' | 'parcial' | 'recebida' | 'encerrada' | 'cancelada'
/** Vale para ordem já enviada: o status sai do que foi recebido e pode voltar atrás num estorno. */
export function statusDaOrdem(itens: { recebida: number; pendente: number }[]): StatusOrdem {
  if (itens.every((i) => i.pendente === 0)) return 'recebida'
  return itens.some((i) => i.recebida > 0) ? 'parcial' : 'enviada'
}
