export interface Trecho { tipo: 'estoque' | 'caminho' | 'falta' | 'compra'; de: number; ate: number }
export interface Chegada { dia: number; qtd: number }

/**
 * Linha do tempo do item, em dias a partir de hoje: o que está na prateleira, os buracos e o que chega.
 * A compra sugerida entra por último, e o buraco antes dela é a falta que comprar hoje já não evita.
 */
export function cobertura(saldo: number, porDia: number, chegadas: Chegada[], compra?: Chegada): Trecho[] {
  if (porDia <= 0) return []
  const trechos: Trecho[] = []
  let fim = saldo / porDia
  if (fim > 0) trechos.push({ tipo: 'estoque', de: 0, ate: fim })
  const somar = (c: Chegada, tipo: 'caminho' | 'compra') => {
    if (c.qtd <= 0) return
    const dia = Math.max(0, c.dia)
    if (dia > fim) trechos.push({ tipo: 'falta', de: fim, ate: dia })
    const de = Math.max(fim, dia)
    fim = de + c.qtd / porDia
    trechos.push({ tipo, de, ate: fim })
  }
  const todas = [...chegadas.map((c) => ({ ...c, tipo: 'caminho' as const })), ...(compra ? [{ ...compra, tipo: 'compra' as const }] : [])]
  for (const c of todas.sort((a, b) => a.dia - b.dia)) somar(c, c.tipo)
  return trechos
}

export const diasDeFalta = (trechos: Trecho[]) => trechos.reduce((s, t) => s + (t.tipo === 'falta' ? t.ate - t.de : 0), 0)

export type Situacao = 'falta' | 'comprar' | 'caminho' | 'bom' | 'excesso' | 'parado'
export function situacao(p: { porDia: number; saldo: number; aCaminho: number; ponto: number; alvo: number; falta: number; qtd: number }): Situacao {
  if (p.porDia <= 0) return 'parado'
  if (p.falta > 0 || p.saldo === 0) return 'falta'
  if (p.qtd > 0) return 'comprar'
  if (p.saldo + p.aCaminho > p.alvo * 2) return 'excesso'
  return p.aCaminho > 0 ? 'caminho' : 'bom'
}
