export interface Estatistica { media: number; desvio: number; amostras: number }

export function estatistica(xs: number[]): Estatistica {
  const n = xs.length
  if (!n) return { media: 0, desvio: 0, amostras: 0 }
  const media = xs.reduce((a, b) => a + b, 0) / n
  const desvio = n < 2 ? 0 : Math.sqrt(xs.reduce((a, x) => a + (x - media) ** 2, 0) / (n - 1))
  return { media, desvio, amostras: n }
}

export interface DiaDeVenda { vendido: number; tinhaEstoque: boolean }
/** Dia sem estoque e sem venda não é demanda zero, é demanda desconhecida: fica fora da média. */
export function demanda(dias: DiaDeVenda[]): Estatistica & { diasSemEstoque: number } {
  const vistos = dias.filter((d) => d.tinhaEstoque || d.vendido > 0)
  return { ...estatistica(vistos.map((d) => Math.max(0, d.vendido))), diasSemEstoque: dias.length - vistos.length }
}

export interface Prazo { media: number; desvio: number; amostras: number; origem: 'historico' | 'cadastro' }
/** Com menos de 3 entregas o histórico não diz nada; vale o prazo combinado. */
export function prazo(entregas: number[], combinado: number): Prazo {
  const e = estatistica(entregas)
  return e.amostras >= 3 ? { ...e, origem: 'historico' } : { media: combinado, desvio: 0, amostras: e.amostras, origem: 'cadastro' }
}

/** Inversa da normal padrão (aproximação racional de Acklam, erro relativo abaixo de 1,2e-9). */
export function fatorDeServico(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError('Nível de serviço entre 0 e 1')
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239] as const
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572] as const
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783] as const
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416] as const
  const cauda = (q: number) =>
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  if (p < 0.02425) return cauda(Math.sqrt(-2 * Math.log(p)))
  if (p > 1 - 0.02425) return -cauda(Math.sqrt(-2 * Math.log(1 - p)))
  const q = p - 0.5
  const r = q * q
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
}

/** Primeiro múltiplo da embalagem que cobre a necessidade e o mínimo. */
export function ajustarLote(necessidade: number, multiplo: number, minimo: number): number {
  if (necessidade <= 0) return 0
  return Math.ceil(Math.max(necessidade, minimo) / multiplo) * multiplo
}

export interface EntradaSugestao {
  saldo: number
  aCaminho: number
  demanda: { media: number; desvio: number }
  prazo: { media: number; desvio: number }
  nivel: number
  /** Dias que cada compra deve durar. */
  ciclo: number
  multiplo: number
  minimo: number
}
export interface Sugestao {
  z: number
  consumoNoPrazo: number
  seguranca: number
  ponto: number
  alvo: number
  posicao: number
  necessidade: number
  qtd: number
}

// 14 dias a 0,1 por dia dá 1,4000000000000001 em ponto flutuante; sem a folga, o teto compraria uma unidade a mais.
const teto = (n: number) => Math.ceil(n - 1e-9)

export function sugerir(e: EntradaSugestao): Sugestao {
  const { media: d, desvio: sd } = e.demanda
  const { media: l, desvio: sl } = e.prazo
  const z = fatorDeServico(e.nivel)
  const consumoNoPrazo = d * l
  // A incerteza vem dos dois lados: quanto vende por dia e quantos dias o fornecedor leva.
  const seguranca = Math.max(0, z) * Math.sqrt(l * sd ** 2 + d ** 2 * sl ** 2)
  const ponto = teto(consumoNoPrazo + seguranca)
  const alvo = teto(consumoNoPrazo + seguranca + d * e.ciclo)
  const posicao = e.saldo + e.aCaminho
  const necessidade = d > 0 && posicao <= ponto ? Math.max(0, alvo - posicao) : 0
  return { z, consumoNoPrazo, seguranca, ponto, alvo, posicao, necessidade, qtd: ajustarLote(necessidade, e.multiplo, e.minimo) }
}
