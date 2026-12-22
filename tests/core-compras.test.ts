import { describe, expect, test } from 'vitest'
import { cnpjValido, formatarCnpj } from '../src/core/cnpj.ts'
import { avaliar, comparar, type Oferta } from '../src/core/cotacao.ts'
import { conferir, ratear, statusDaOrdem, type LinhaConferida } from '../src/core/recebimento.ts'
import { diaDe, diasEntre, instante, somarDias } from '../src/core/tempo.ts'

const oferta = (fornecedorId: number, precos: Record<number, number>, extra: Partial<Oferta> = {}): Oferta => ({
  fornecedorId, frete: 0, pedidoMinimo: 0, precos: Object.entries(precos).map(([i, preco]) => ({ itemId: Number(i), preco, multiplo: 1, minimo: 1 })), ...extra,
})
const precisa = [{ itemId: 1, qtd: 10 }, { itemId: 2, qtd: 10 }]

describe('cotação', () => {
  test('o menor preço por item perde quando o segundo frete custa mais que a diferença', () => {
    const r = comparar(precisa, [oferta(1, { 1: 100, 2: 110 }, { frete: 500 }), oferta(2, { 1: 105, 2: 100 }, { frete: 500 })])
    expect(r.porItem.total).toBe(3000)
    expect(r.melhor.total).toBe(2550)
    expect(r.melhor.partes.map((p) => p.fornecedorId)).toEqual([2])
    expect(r.unico).toEqual(r.melhor)
  })
  test('compara o total da linha: caixa grande pode sair mais cara', () => {
    const caixa = oferta(1, { 1: 90 })
    caixa.precos[0]!.multiplo = 24
    expect(comparar([{ itemId: 1, qtd: 10 }], [caixa, oferta(2, { 1: 100 })]).melhor.linhas).toEqual([{ itemId: 1, fornecedorId: 2, qtd: 10, preco: 100, total: 1000 }])
  })
  test('foge do fornecedor cujo mínimo não é atingido', () => {
    const r = comparar(precisa, [oferta(1, { 1: 100, 2: 100 }), oferta(2, { 1: 90 }, { pedidoMinimo: 5000 })])
    expect(r.porItem.partes.find((p) => p.fornecedorId === 2)!.faltaParaMinimo).toBe(4100)
    expect(r.melhor).toMatchObject({ total: 2000, atendeMinimo: true })
  })
  test('atender todos os itens vem antes do preço', () => {
    const r = comparar(precisa, [oferta(1, { 1: 1 }), oferta(2, { 1: 100, 2: 100 })])
    expect(r.melhor.semOferta).toEqual([])
    expect(r.unico!.partes[0]!.fornecedorId).toBe(2)
  })
  test('item que ninguém cotou aparece, e sem resposta não há plano', () => {
    expect(comparar(precisa, [oferta(1, { 1: 5 })]).melhor.semOferta).toEqual([2])
    expect(comparar(precisa, [])).toMatchObject({ unico: null, melhor: { total: 0, semOferta: [1, 2] } })
  })
  test('sem pedido mínimo, empata com a busca em todas as combinações', () => {
    let s = 3
    const r = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n
    const itens = [1, 2, 3, 4].map((itemId) => ({ itemId, qtd: 1 + r(30) }))
    for (let v = 0; v < 150; v++) {
      const ofertas = [1, 2, 3].map((f) => oferta(f, Object.fromEntries(itens.map((i) => [i.itemId, 50 + r(100)])), { frete: r(3000) }))
      let menor = Infinity
      for (let c = 0; c < 81; c++) {
        const escolhas = itens.map((i, k) => ({ itemId: i.itemId, fornecedorId: 1 + (Math.floor(c / 3 ** k) % 3) }))
        menor = Math.min(menor, avaliar(itens, ofertas, escolhas).total)
      }
      expect(comparar(itens, ofertas).melhor.total).toBe(menor)
    }
  })
  test('escolha manual sem preço vira item sem oferta', () => {
    expect(avaliar(precisa, [oferta(1, { 1: 5 })], [{ itemId: 2, fornecedorId: 1 }]).semOferta).toEqual([1, 2])
  })
})

describe('rateio', () => {
  test('não perde centavo', () => {
    expect(ratear(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(ratear(5, [0, 10, 0])).toEqual([0, 5, 0])
    expect(ratear(7, [0, 0])).toEqual([4, 3])
    expect(ratear(7, [])).toEqual([])
  })
})

describe('conferência', () => {
  const linha = (x: Partial<LinhaConferida> = {}): LinhaConferida => ({ ordemItemId: 1, pendente: 10, precoOrdem: 100, qtdNota: 10, qtdContada: 10, qtdAvariada: 0, precoNota: 100, aceitarSobra: false, ...x })
  const tipos = (x: Partial<LinhaConferida>) => conferir([linha(x)], 0).divergencias.map((d) => [d.tipo, d.qtd, d.valor])

  test('tudo certo', () => expect(conferir([linha()], 0)).toEqual({ entradas: [{ ordemItemId: 1, qtd: 10, custo: 1000 }], divergencias: [] }))
  test('entrega parcial não é divergência', () => {
    expect(conferir([linha({ qtdNota: 4, qtdContada: 4 })], 0)).toEqual({ entradas: [{ ordemItemId: 1, qtd: 4, custo: 400 }], divergencias: [] })
  })
  test('faltou na caixa', () => expect(tipos({ qtdContada: 7 })).toEqual([['falta', 3, 300]]))
  test('avaria não entra no estoque', () => {
    const r = conferir([linha({ qtdAvariada: 2 })], 0)
    expect(r.entradas[0]!.qtd).toBe(8)
    expect(r.divergencias).toMatchObject([{ tipo: 'avaria', qtd: 2 }])
  })
  test('sobra fica fora, a não ser que aceitem', () => {
    const veio = { qtdNota: 12, qtdContada: 12 }
    expect(conferir([linha(veio)], 0)).toMatchObject({ entradas: [{ qtd: 10 }], divergencias: [{ tipo: 'sobra', qtd: 2, resolucao: null }] })
    expect(conferir([linha({ ...veio, aceitarSobra: true })], 0)).toMatchObject({ entradas: [{ qtd: 12 }], divergencias: [{ tipo: 'sobra', resolucao: 'aceita' }] })
  })
  test('veio mais do que a nota cobra, mesmo com saldo a receber', () => expect(tipos({ qtdNota: 5, qtdContada: 6 })).toEqual([['sobra', 1, 100]]))
  test('preço diferente vale nos dois sentidos, sobre o que a nota cobra', () => {
    expect(tipos({ precoNota: 110 })).toEqual([['preco', 10, 100]])
    expect(tipos({ precoNota: 95 })).toEqual([['preco', 10, -50]])
  })
  test('caixa toda avariada registra divergência e nenhuma entrada', () => {
    expect(conferir([linha({ qtdAvariada: 10 })], 500)).toMatchObject({ entradas: [], divergencias: [{ tipo: 'avaria', qtd: 10 }] })
  })
  test('frete rateado pelo valor compõe o custo', () => {
    const r = conferir([linha(), linha({ ordemItemId: 2, precoOrdem: 300, precoNota: 300 })], 101)
    expect(r.entradas.map((e) => e.custo)).toEqual([1025, 3076])
  })
  test('recusa conferência vazia e avaria maior que o contado', () => {
    expect(() => conferir([linha({ qtdNota: 0, qtdContada: 0 })], 0)).toThrow('Nada foi recebido')
    expect(() => conferir([linha({ qtdContada: 1, qtdAvariada: 2 })], 0)).toThrow('Avaria maior')
  })
  test('status da ordem', () => {
    expect(statusDaOrdem([{ recebida: 0, pendente: 5 }])).toBe('enviada')
    expect(statusDaOrdem([{ recebida: 5, pendente: 0 }, { recebida: 0, pendente: 5 }])).toBe('parcial')
    expect(statusDaOrdem([{ recebida: 5, pendente: 0 }])).toBe('recebida')
  })
})

describe('tempo e CNPJ', () => {
  test('o dia vira à meia-noite de Brasília', () => {
    expect(diaDe('2026-03-02T02:59:59Z')).toBe('2026-03-01')
    expect(diaDe('2026-03-02T03:00:00Z')).toBe('2026-03-02')
    expect(instante('2026-03-02', '00:00')).toBe('2026-03-02T03:00:00.000Z')
  })
  test('somas atravessam mês e ano bissexto', () => {
    expect(somarDias('2028-02-28', 2)).toBe('2028-03-01')
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3)
  })
  test('dígitos do CNPJ', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11.222.333/0001-82')).toBe(false)
    expect(cnpjValido('11111111111111')).toBe(false)
    expect(formatarCnpj('11222333000181')).toBe('11.222.333/0001-81')
  })
})
