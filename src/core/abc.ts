export type Classe = 'A' | 'B' | 'C'
export interface PontoAbc { id: number; valor: number; fracao: number; acumulado: number; classe: Classe }

/**
 * A classe olha o acumulado ANTES do item: quem cruza o corte ainda fica na classe de cima,
 * senão um item que sozinho passa de 80% do valor cairia em B.
 */
export function curvaAbc(itens: { id: number; valor: number }[], corteA = 0.8, corteB = 0.95): PontoAbc[] {
  const total = itens.reduce((s, i) => s + i.valor, 0)
  let antes = 0
  return [...itens].sort((a, b) => b.valor - a.valor || a.id - b.id).map((i) => {
    const ate = antes
    antes += i.valor
    const classe: Classe = i.valor <= 0 || total <= 0 ? 'C' : ate < corteA * total ? 'A' : ate < corteB * total ? 'B' : 'C'
    return { ...i, fracao: total ? i.valor / total : 0, acumulado: total ? antes / total : 0, classe }
  })
}
