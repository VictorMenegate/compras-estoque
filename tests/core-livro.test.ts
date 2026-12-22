import { describe, expect, test } from 'vitest'
import { ErroDeRegra } from '../src/core/erro.ts'
import { processar, type Lancamento } from '../src/core/livro.ts'

let seq = 0
const l = (dia: number, qtd: number, extra: Partial<Lancamento> = {}): Lancamento => ({
  id: extra.id ?? ++seq, data: `2026-03-${String(dia).padStart(2, '0')}T12:00:00.000Z`, tipo: qtd > 0 ? 'compra' : 'venda', qtd, contado: null, custo: null, estornoDe: null, ...extra,
})
const contagem = (dia: number, contado: number, extra: Partial<Lancamento> = {}) => l(dia, 0, { tipo: 'contagem', qtd: null, contado, ...extra })

describe('custo médio móvel', () => {
  test('a entrada mistura o custo e a saída leva o médio', () => {
    const { linhas, fim } = processar([l(1, 10, { custo: 1000 }), l(2, 10, { custo: 2000 }), l(3, -5)])
    expect(linhas.map((x) => x.saldoValor)).toEqual([1000, 3000, 2250])
    expect(fim).toEqual({ qtd: 15, valor: 2250, medio: 150 })
  })
  test('saídas de custo quebrado não deixam centavo para trás', () => {
    const { linhas, fim } = processar([l(1, 3, { custo: 100 }), l(2, -1), l(3, -1), l(4, -1)])
    expect(linhas.slice(1).map((x) => x.valor)).toEqual([-33, -34, -33])
    expect(fim).toMatchObject({ qtd: 0, valor: 0 })
  })
  test('depois de zerar, a próxima entrada sem custo usa o último médio', () => {
    expect(processar([l(1, 4, { custo: 1000 }), l(2, -4), l(3, 2)]).fim).toEqual({ qtd: 2, valor: 500, medio: 250 })
  })
  test('zerou e entrou com custo novo: o médio antigo não contamina', () => {
    expect(processar([l(1, 4, { custo: 1000 }), l(2, -4), l(3, 2, { custo: 900 })]).fim.medio).toBe(450)
  })
  test('entrada de graça baixa o médio', () => {
    expect(processar([l(1, 5, { custo: 1000 }), l(2, 5, { custo: 0 })]).fim.medio).toBe(100)
  })
  test('a soma dos valores sempre fecha com o saldo, em sequências sorteadas', () => {
    let s = 7
    const r = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n
    for (let v = 0; v < 200; v++) {
      let saldo = 0
      const ls = Array.from({ length: 30 }, (_, i) => {
        const sai = saldo > 0 && r(3) > 0
        const q = sai ? -(1 + r(saldo)) : 1 + r(20)
        saldo += q
        return l(1 + (i % 28), q, { data: `2026-03-01T12:00:${String(i).padStart(2, '0')}.000Z`, custo: sai ? null : r(9999) })
      })
      const { linhas, fim } = processar(ls)
      expect(linhas.reduce((a, x) => a + x.valor, 0)).toBe(fim.valor)
      expect(linhas.every((x) => x.saldoValor >= 0 && (x.saldoQtd > 0 || x.saldoValor === 0))).toBe(true)
    }
  })
})

describe('data retroativa', () => {
  const base = [l(1, 10, { id: 1, custo: 1000 }), l(5, -5, { id: 2 }), l(9, -2, { id: 3 })]
  test('a ordem é a da data, não a de digitação', () => {
    const { linhas } = processar([...base, l(3, 10, { id: 4, custo: 3000 })])
    expect(linhas.map((x) => x.id)).toEqual([1, 4, 2, 3])
    expect(linhas.map((x) => x.valor)).toEqual([1000, 3000, -1000, -400])
  })
  test('recomeçar do meio dá o mesmo que refazer tudo', () => {
    const tudo = processar(base)
    const [a, ...resto] = tudo.linhas
    const meio = processar(base.slice(1), { qtd: a!.saldoQtd, valor: a!.saldoValor, medio: a!.medio })
    expect(meio.linhas).toEqual(resto)
  })
  test('recusa saída que deixaria um dia futuro negativo', () => {
    expect(() => processar([...base, l(2, -4, { id: 5 })])).toThrow(new ErroDeRegra('O saldo ficaria em -1 no dia 09/03/2026', 409))
  })
  test('no mesmo instante, vale a ordem de lançamento', () => {
    expect(processar([l(1, -2, { id: 21 }), l(1, 2, { id: 20, custo: 10 })]).fim.qtd).toBe(0)
  })
})

describe('estorno', () => {
  test('fica ao lado do original e devolve o livro ao que era', () => {
    const sem = processar([l(1, 10, { id: 1, custo: 1000 }), l(8, -3, { id: 3 })])
    const com = processar([l(1, 10, { id: 1, custo: 1000 }), l(4, 5, { id: 2, custo: 9999 }), l(8, -3, { id: 3 }), l(4, -5, { id: 4, tipo: 'estorno', estornoDe: 2 })])
    expect(com.linhas.map((x) => x.id)).toEqual([1, 2, 4, 3])
    expect(com.linhas[2]!.valor).toBe(-9999)
    expect(com.fim).toEqual(sem.fim)
  })
  test('estornar compra que já foi vendida é recusado', () => {
    expect(() => processar([l(1, 5, { id: 1, custo: 500 }), l(2, -5, { id: 2 }), l(1, -5, { id: 3, tipo: 'estorno', estornoDe: 1 })])).toThrow(/ficaria em -5/)
  })
  test('estorno de venda devolve o custo da venda, não o médio de hoje', () => {
    const { linhas } = processar([l(1, 10, { id: 1, custo: 1000 }), l(2, -1, { id: 2 }), l(3, 10, { id: 3, custo: 5000 }), l(2, 1, { id: 4, tipo: 'estorno', estornoDe: 2 })])
    expect(linhas.find((x) => x.id === 4)!.valor).toBe(100)
  })
})

describe('contagem', () => {
  test('ajusta para o contado, com falta ao custo médio', () => {
    const { linhas } = processar([l(1, 10, { custo: 1000 }), contagem(2, 7)])
    expect(linhas[1]).toMatchObject({ qtd: -3, valor: -300, saldoQtd: 7 })
  })
  test('sobra entra ao custo médio, e contagem certa não mexe no valor', () => {
    const { linhas } = processar([l(1, 10, { custo: 1000 }), contagem(2, 12), contagem(3, 12)])
    expect(linhas[1]).toMatchObject({ qtd: 2, valor: 200 })
    expect(linhas[2]).toMatchObject({ qtd: 0, valor: 0 })
  })
  test('é âncora: venda esquecida de antes muda o ajuste e não o saldo', () => {
    const base = [l(1, 10, { id: 1, custo: 1000 }), contagem(5, 7, { id: 2 }), l(6, -2, { id: 3 })]
    expect(processar(base).fim.qtd).toBe(5)
    const { linhas, fim } = processar([...base, l(3, -3, { id: 4 })])
    expect(linhas.find((x) => x.id === 2)!.qtd).toBe(0)
    expect(fim.qtd).toBe(5)
  })
  test('contar zero esvazia quantidade e valor', () => {
    expect(processar([l(1, 3, { custo: 100 }), contagem(2, 0)]).fim).toMatchObject({ qtd: 0, valor: 0 })
  })
})
