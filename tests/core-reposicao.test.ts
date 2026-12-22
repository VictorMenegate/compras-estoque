import { describe, expect, test } from 'vitest'
import { curvaAbc } from '../src/core/abc.ts'
import { cobertura, diasDeFalta, situacao } from '../src/core/cobertura.ts'
import { ajustarLote, demanda, estatistica, fatorDeServico, prazo, sugerir } from '../src/core/reposicao.ts'

const base = { saldo: 0, aCaminho: 0, demanda: { media: 2, desvio: 0 }, prazo: { media: 10, desvio: 0 }, nivel: 0.95, ciclo: 15, multiplo: 1, minimo: 1 }

describe('estatística', () => {
  test('desvio amostral', () => {
    expect(estatistica([2, 4, 4, 4, 5, 5, 7, 9])).toMatchObject({ media: 5, amostras: 8 })
    expect(estatistica([2, 4, 4, 4, 5, 5, 7, 9]).desvio).toBeCloseTo(2.13809, 5)
  })
  test('sem dado ou com um só não há desvio', () => {
    expect(estatistica([])).toEqual({ media: 0, desvio: 0, amostras: 0 })
    expect(estatistica([3]).desvio).toBe(0)
  })
  test('dia sem estoque não conta como demanda zero', () => {
    const d = demanda([{ vendido: 4, tinhaEstoque: true }, { vendido: 0, tinhaEstoque: false }, { vendido: 0, tinhaEstoque: true }])
    expect(d).toMatchObject({ media: 2, amostras: 2, diasSemEstoque: 1 })
  })
  test('dia que vendeu até zerar conta', () => {
    expect(demanda([{ vendido: 3, tinhaEstoque: false }]).media).toBe(3)
  })
  test.each([[0.5, 0], [0.9, 1.281552], [0.95, 1.644854], [0.99, 2.326348], [0.999, 3.090232], [0.01, -2.326348]])('fator de serviço de %s', (p, z) => {
    expect(fatorDeServico(p)).toBeCloseTo(z, 5)
  })
  test('nível fora de 0 a 1 não existe', () => {
    expect(() => fatorDeServico(1)).toThrow(RangeError)
    expect(() => fatorDeServico(0)).toThrow(RangeError)
  })
  test('prazo só sai do histórico a partir de 3 entregas', () => {
    expect(prazo([9, 11], 7)).toEqual({ media: 7, desvio: 0, amostras: 2, origem: 'cadastro' })
    expect(prazo([9, 10, 11], 7)).toEqual({ media: 10, desvio: 1, amostras: 3, origem: 'historico' })
  })
})

describe('lote', () => {
  test.each([[0, 6, 12, 0], [-3, 6, 12, 0], [1, 6, 12, 12], [13, 6, 12, 18], [12, 6, 12, 12], [3, 1, 1, 3], [5, 10, 15, 20]])(
    'precisa de %i, caixa de %i, mínimo %i: %i', (n, m, min, r) => expect(ajustarLote(n, m, min)).toBe(r))
})

describe('sugestão', () => {
  test('sem incerteza o ponto é o consumo do prazo', () => {
    expect(sugerir(base)).toMatchObject({ seguranca: 0, ponto: 20, alvo: 50, necessidade: 50, qtd: 50 })
  })
  test('desconta o que está a caminho', () => {
    expect(sugerir({ ...base, saldo: 5, aCaminho: 10 }).qtd).toBe(35)
    expect(sugerir({ ...base, saldo: 5, aCaminho: 16 }).qtd).toBe(0)
  })
  test('compra ao tocar o ponto, não só abaixo dele', () => {
    expect(sugerir({ ...base, saldo: 20 }).qtd).toBe(30)
    expect(sugerir({ ...base, saldo: 21 }).qtd).toBe(0)
  })
  test('segurança soma a variação da venda e a do prazo', () => {
    const s = sugerir({ ...base, demanda: { media: 2, desvio: 1 }, prazo: { media: 9, desvio: 2 } })
    expect(s.seguranca).toBeCloseTo(1.644854 * Math.sqrt(9 + 16), 4)
  })
  test('nível de serviço maior nunca compra menos', () => {
    const q = [0.8, 0.9, 0.95, 0.99].map((nivel) => sugerir({ ...base, demanda: { media: 2, desvio: 1.5 }, nivel }).ponto)
    expect(q).toEqual([...q].sort((a, b) => a - b))
  })
  test('sem venda não há o que comprar', () => {
    expect(sugerir({ ...base, demanda: { media: 0, desvio: 0 } }).qtd).toBe(0)
  })
  test('ruído de ponto flutuante não vira unidade a mais', () => {
    expect(sugerir({ ...base, demanda: { media: 0.1, desvio: 0 }, prazo: { media: 30, desvio: 0 } }).ponto).toBe(3)
  })
})

describe('cobertura', () => {
  test('estoque, buraco e chegada', () => {
    const t = cobertura(10, 2, [{ dia: 8, qtd: 6 }])
    expect(t).toEqual([{ tipo: 'estoque', de: 0, ate: 5 }, { tipo: 'falta', de: 5, ate: 8 }, { tipo: 'caminho', de: 8, ate: 11 }])
    expect(diasDeFalta(t)).toBe(3)
  })
  test('chegada antes de acabar emenda no fim do estoque', () => {
    expect(cobertura(10, 2, [{ dia: 2, qtd: 4 }]).at(-1)).toEqual({ tipo: 'caminho', de: 5, ate: 7 })
  })
  test('a compra entra na ordem do tempo, mesmo antes de uma ordem distante', () => {
    expect(cobertura(0, 1, [{ dia: 10, qtd: 5 }], { dia: 3, qtd: 7 }).map((t) => [t.tipo, t.de, t.ate])).toEqual([['falta', 0, 3], ['compra', 3, 10], ['caminho', 10, 15]])
  })
  test('sem venda não há dias a contar', () => expect(cobertura(10, 0, [])).toEqual([]))
  test('situações', () => {
    const p = { porDia: 1, saldo: 10, aCaminho: 0, ponto: 5, alvo: 20, falta: 0, qtd: 0 }
    expect(situacao(p)).toBe('bom')
    expect(situacao({ ...p, qtd: 4 })).toBe('comprar')
    expect(situacao({ ...p, qtd: 4, falta: 1 })).toBe('falta')
    expect(situacao({ ...p, saldo: 0, aCaminho: 9 })).toBe('falta')
    expect(situacao({ ...p, aCaminho: 5 })).toBe('caminho')
    expect(situacao({ ...p, saldo: 41 })).toBe('excesso')
    expect(situacao({ ...p, porDia: 0 })).toBe('parado')
  })
})

describe('curva ABC', () => {
  test('quem cruza o corte fica na classe de cima', () => {
    expect(curvaAbc([{ id: 1, valor: 5 }, { id: 2, valor: 90 }, { id: 3, valor: 3 }, { id: 4, valor: 2 }]).map((p) => [p.id, p.classe])).toEqual([[2, 'A'], [1, 'B'], [3, 'C'], [4, 'C']])
  })
  test('empate decide pelo código e zero é sempre C', () => {
    const c = curvaAbc([{ id: 9, valor: 10 }, { id: 2, valor: 10 }, { id: 5, valor: 0 }])
    expect(c.map((p) => p.id)).toEqual([2, 9, 5])
    expect(c[2]!.classe).toBe('C')
    expect(c[1]!.acumulado).toBe(1)
  })
  test('sem venda nenhuma não divide por zero', () => {
    expect(curvaAbc([{ id: 1, valor: 0 }])).toEqual([{ id: 1, valor: 0, fracao: 0, acumulado: 0, classe: 'C' }])
  })
})
