import { beforeEach, describe, expect, test } from 'vitest'
import { diaDe } from '../src/core/tempo.ts'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { Db } from '../src/server/db.ts'
import { saldoAtual } from '../src/server/livro.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'

let db: Db
let agora: Date
let app: ReturnType<typeof createApp>
const em = (iso: string) => { agora = new Date(iso) }
async function chamar(metodo: string, url: string, corpo?: unknown): Promise<{ status: number; json: any }> {
  const r = await app.request(`/api${url}`, { method: metodo, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } }) })
  return { status: r.status, json: await r.json() }
}
const post = (url: string, corpo?: unknown) => chamar('POST', url, corpo)
const get = async (url: string) => (await chamar('GET', url)).json
const mov = (tipo: string, qtd: number, data: string, extra = {}) => ({ tipo, qtd, data, autor: 'Teste', ...extra })
const saldo = (id: number) => saldoAtual(db, id)

/** Dois itens e dois fornecedores, dia 10/03/2026 às 12h de Brasília. */
async function preparar() {
  em('2026-03-10T15:00:00Z')
  db = abrirNode()
  criarTabelas(db)
  app = createApp(db, () => agora)
  for (const [i, nome] of ['Alfa', 'Beta'].entries()) {
    await post('/fornecedores', { nome, cnpj: ['11.222.333/0001-81', '11.222.333/0002-62'][i], email: 'a@example.com', telefone: '', prazo_dias: 5, ciclo_dias: 10, pedido_minimo: 0 })
    await post('/itens', { sku: `x-${i + 1}`, nome: `Item ${i + 1}`, unidade: 'un', categoria: 'Geral' })
  }
  for (const i of [1, 2]) {
    await chamar('PUT', `/itens/${i}/fornecedores`, [{ fornecedorId: 1, multiplo: 5, minimo: 5, preco: 100, preferido: true }, { fornecedorId: 2, multiplo: 1, minimo: 1, preco: 120, preferido: false }])
  }
}
async function ordemEnviada(qtd = 10) {
  const { json } = await post('/ordens', { itens: [{ itemId: 1, fornecedorId: 1, qtd }] })
  const id = json.ordens[0]
  await post(`/ordens/${id}/enviar`)
  const o = await get(`/ordens/${id}`)
  const linha = { ordemItemId: o.itens[0].id, qtdNota: qtd, qtdContada: qtd, qtdAvariada: 0, precoNota: 100, aceitarSobra: false }
  const receber = (nota: string, x = {}, frete = 0) => post(`/ordens/${id}/recebimentos`, { nota, recebidoEm: agora.toISOString(), conferente: 'Teste', frete, linhas: [{ ...linha, ...x }] })
  return { id, receber, ver: () => get(`/ordens/${id}`) }
}

describe('livro', () => {
  beforeEach(preparar)
  test('lançamento retroativo recalcula o que veio depois e a prévia não grava', async () => {
    await post('/itens/1/movimentos', mov('entrada', 10, '2026-03-01T12:00:00Z', { custo: 1000 }))
    await post('/itens/1/movimentos', mov('venda', 5, '2026-03-05T12:00:00Z'))
    const retro = mov('entrada', 10, '2026-03-03T12:00:00Z', { custo: 3000 })
    expect((await post('/itens/1/previa', retro)).json).toMatchObject({ recalculados: 1, antes: { medio: 100 }, depois: { qtd: 15, medio: 200 } })
    expect(saldo(1).qtd).toBe(5)
    expect((await post('/itens/1/movimentos', retro)).status).toBe(201)
    expect(saldo(1)).toEqual({ qtd: 15, valor: 3000, medio: 200 })
    expect((await get('/itens/1/livro')).linhas.map((l: { valor: number }) => l.valor)).toEqual([-1000, 3000, 1000])
  })
  test('saldo negativo é recusado e nada fica gravado', async () => {
    const r = await post('/itens/1/movimentos', mov('venda', 1, '2026-03-01T12:00:00Z'))
    expect(r).toMatchObject({ status: 409, json: { erro: 'O saldo ficaria em -1 no dia 01/03/2026' } })
    expect((await get('/itens/1/livro')).total).toBe(0)
  })
  test('nem por SQL se altera ou apaga uma linha', async () => {
    await post('/itens/1/movimentos', mov('entrada', 1, '2026-03-01T12:00:00Z', { custo: 100 }))
    expect(() => db.run('UPDATE movimento SET qtd = 9')).toThrow('não aceita alteração')
    expect(() => db.run('DELETE FROM movimento')).toThrow('não aceita exclusão')
  })
  test('estorno só uma vez, e de estorno não', async () => {
    const { json: e } = await post('/itens/1/movimentos', mov('entrada', 4, '2026-03-01T12:00:00Z', { custo: 400 }))
    const { status, json } = await post(`/movimentos/${e.id}/estorno`, { autor: 'Teste' })
    expect(status).toBe(201)
    expect(saldo(1)).toMatchObject({ qtd: 0, valor: 0 })
    expect((await post(`/movimentos/${e.id}/estorno`, { autor: 'Teste' })).status).toBe(409)
    expect((await post(`/movimentos/${json.id}/estorno`, { autor: 'Teste' })).status).toBe(409)
    expect((await post('/movimentos/999/estorno', { autor: 'Teste' })).status).toBe(404)
  })
  test('data futura, período fechado e entrada inválida', async () => {
    expect((await post('/itens/1/movimentos', mov('entrada', 1, '2026-03-11T12:00:00Z'))).status).toBe(422)
    const p = await get('/parametros')
    await chamar('PUT', '/parametros', { ...p, fechado_ate: '2026-03-05' })
    expect((await post('/itens/1/movimentos', mov('entrada', 1, '2026-03-05T20:00:00Z'))).status).toBe(409)
    expect((await post('/itens/1/movimentos', mov('entrada', 1, '2026-03-06T12:00:00Z'))).status).toBe(201)
    expect((await post('/itens/1/movimentos', mov('entrada', 1.5, '2026-03-06T12:00:00Z'))).status).toBe(400)
    expect((await post('/itens/1/movimentos', mov('venda', 1, '2026-03-06T12:00:00Z', { custo: 5 }))).status).toBe(400)
    expect((await post('/itens/9/movimentos', mov('entrada', 1, '2026-03-06T12:00:00Z'))).status).toBe(404)
  })
})

describe('contagem', () => {
  beforeEach(preparar)
  test('às cegas, e a venda feita entre contar e fechar não vira diferença', async () => {
    await post('/itens/1/movimentos', mov('entrada', 10, '2026-03-01T12:00:00Z', { custo: 1000 }))
    const { json: { id } } = await post('/contagens', { nome: 'Geral', responsavel: 'Teste', itens: [1, 2] })
    expect((await get(`/contagens/${id}`)).itens[0]).toMatchObject({ contado: null, sistema: null })
    await chamar('PUT', `/contagens/${id}/itens/1`, { contado: 8 })
    expect((await get(`/contagens/${id}`)).itens[0]).toMatchObject({ contado: 8, sistema: 10, diferenca_valor: -200 })
    em('2026-03-10T16:00:00Z')
    await post('/itens/1/movimentos', mov('venda', 3, '2026-03-10T15:30:00Z'))
    expect((await post(`/contagens/${id}/fechar`)).json).toEqual({ lancados: 1 })
    expect(saldo(1).qtd).toBe(5)
    expect((await get(`/contagens/${id}`)).itens[0]).toMatchObject({ sistema: 10, diferenca_valor: -200 })
    expect((await chamar('PUT', `/contagens/${id}/itens/1`, { contado: 1 })).status).toBe(409)
  })
  test('sem nada contado não fecha', async () => {
    const { json: { id } } = await post('/contagens', { nome: 'Geral', responsavel: 'Teste', itens: [1] })
    expect((await post(`/contagens/${id}/fechar`)).status).toBe(422)
    expect((await post(`/contagens/${id}/cancelar`)).status).toBe(200)
    expect((await get('/contagens/77')).erro).toBe('Contagem não encontrada')
  })
})

describe('ordem e recebimento', () => {
  beforeEach(preparar)
  test('respeita caixa e mínimo e separa por fornecedor', async () => {
    expect((await post('/ordens', { itens: [{ itemId: 1, fornecedorId: 1, qtd: 7 }] })).json.erro).toBe('Item 1: a caixa tem 5')
    const { json } = await post('/ordens', { itens: [{ itemId: 1, fornecedorId: 1, qtd: 5 }, { itemId: 2, fornecedorId: 2, qtd: 3 }] })
    expect(json.ordens).toHaveLength(2)
  })
  test('parcial, avaria com crédito e encerramento do saldo', async () => {
    const o = await ordemEnviada(20)
    expect((await o.receber('1', { qtdNota: 10, qtdContada: 10, qtdAvariada: 2 }, 80)).json.divergencias).toBe(1)
    let v = await o.ver()
    expect(v).toMatchObject({ status: 'parcial', itens: [{ recebida: 8, pendente: 12 }] })
    expect(saldo(1)).toMatchObject({ qtd: 8, valor: 880 })
    const d = v.divergencias[0].id
    expect((await post(`/divergencias/${d}/resolver`, { resolucao: 'devolvida' })).status).toBe(422)
    await post(`/divergencias/${d}/resolver`, { resolucao: 'credito' })
    expect((await post(`/divergencias/${d}/resolver`, { resolucao: 'credito' })).status).toBe(409)
    expect((await o.ver()).itens[0].pendente).toBe(10)
    await post(`/ordens/${o.id}/encerrar`)
    v = await o.ver()
    expect(v.status).toBe('encerrada')
    expect((await get('/itens')).itens[0].aCaminho).toBe(0)
    expect((await o.receber('2')).status).toBe(409)
  })
  test('a hora digitada só tem minutos: recebe no minuto do envio, não antes dele', async () => {
    em('2026-03-10T15:00:40Z')
    const o = await ordemEnviada(10)
    em('2026-03-10T15:00:00Z')
    expect((await o.receber('7')).status).toBe(201)
    em('2026-03-10T15:05:00Z')
    const outra = await ordemEnviada(10)
    em('2026-03-10T15:04:00Z')
    expect((await outra.receber('8')).status).toBe(422)
  })
  test('a mesma nota não entra duas vezes; estornada, pode voltar', async () => {
    const o = await ordemEnviada(10)
    const { json } = await o.receber('55', { qtdNota: 5, qtdContada: 5 })
    expect((await o.receber('55', { qtdNota: 5, qtdContada: 5 })).status).toBe(409)
    expect((await post(`/recebimentos/${json.id}/estornar`, { autor: 'Teste' })).status).toBe(200)
    expect(await o.ver()).toMatchObject({ status: 'enviada', itens: [{ recebida: 0, pendente: 10 }] })
    expect(saldo(1).qtd).toBe(0)
    expect((await o.receber('55')).status).toBe(201)
    expect((await o.ver()).status).toBe('recebida')
  })
  test('estorno de recebimento já vendido é recusado inteiro', async () => {
    const o = await ordemEnviada(10)
    const { json } = await o.receber('9')
    await post('/itens/1/movimentos', mov('venda', 1, agora.toISOString()))
    expect((await post(`/recebimentos/${json.id}/estornar`, { autor: 'Teste' })).status).toBe(409)
    expect((await o.ver()).status).toBe('recebida')
    const compra = (await get('/itens/1/livro')).linhas.at(-1)
    expect((await post(`/movimentos/${compra.id}/estorno`, { autor: 'Teste' })).json.erro).toContain('recebimento')
  })
  test('o preço da nota entra no histórico e a transição errada é barrada', async () => {
    const o = await ordemEnviada(10)
    expect((await chamar('PUT', `/ordens/${o.id}`, { frete: 0, itens: [{ id: 1, qtd: 5, preco: 1 }] })).status).toBe(409)
    await o.receber('3', { precoNota: 130 })
    expect((await get('/itens/1')).precos.at(-1)).toMatchObject({ preco: 130, origem: 'nota', nome: 'Alfa' })
    expect((await post(`/ordens/${o.id}/cancelar`)).status).toBe(409)
  })
})

describe('cotação', () => {
  beforeEach(preparar)
  test('da solicitação às ordens', async () => {
    const itens = [{ itemId: 1, qtd: 8 }, { itemId: 2, qtd: 4 }]
    const { json: s } = await post('/solicitacoes', { solicitante: 'Teste', itens })
    expect((await post('/solicitacoes', { solicitante: 'Teste', itens })).status).toBe(409)
    const { json: { id } } = await post(`/solicitacoes/${s.id}/cotar`, { fornecedores: [1, 2] })
    expect((await post(`/solicitacoes/${s.id}/cancelar`)).status).toBe(409)
    await chamar('PUT', `/cotacoes/${id}/respostas/1`, { prazo: 3, frete: 100, precos: [{ itemId: 1, preco: 90 }, { itemId: 2, preco: 300 }] })
    await chamar('PUT', `/cotacoes/${id}/respostas/2`, { prazo: 9, frete: 0, precos: [{ itemId: 2, preco: 200 }] })
    const c = await get(`/cotacoes/${id}`)
    // 8 unidades viram 2 caixas de 5 no fornecedor 1.
    expect(c.melhor).toMatchObject({ total: 900 + 100 + 800, semOferta: [] })
    expect(c.unico.total).toBe(900 + 1500 + 100)
    expect((await post(`/cotacoes/${id}/fechar`, { escolhas: [{ itemId: 1, fornecedorId: 2 }] })).status).toBe(422)
    const { json } = await post(`/cotacoes/${id}/fechar`, { escolhas: c.melhor.linhas.map(({ itemId, fornecedorId }: { itemId: number; fornecedorId: number }) => ({ itemId, fornecedorId })) })
    expect(json.ordens).toHaveLength(2)
    await post(`/ordens/${json.ordens[0]}/enviar`)
    expect(await get(`/ordens/${json.ordens[0]}`)).toMatchObject({ frete: 100, prevista: '2026-03-13', itens: [{ qtd: 10, preco: 90 }] })
    expect((await get('/itens/2')).precos.at(-1)).toMatchObject({ origem: 'cotacao' })
    expect((await post(`/cotacoes/${id}/cancelar`)).status).toBe(409)
  })
  test('cancelar devolve a solicitação para a fila', async () => {
    const { json: s } = await post('/solicitacoes', { solicitante: 'Teste', itens: [{ itemId: 1, qtd: 1 }] })
    const { json: { id } } = await post(`/solicitacoes/${s.id}/cotar`, { fornecedores: [2] })
    await post(`/cotacoes/${id}/respostas/2/recusar`)
    expect((await get(`/cotacoes/${id}`)).fornecedores[0].status).toBe('recusada')
    await post(`/cotacoes/${id}/cancelar`)
    expect((await get('/solicitacoes'))[0].status).toBe('aberta')
  })
})

describe('cadastros', () => {
  beforeEach(preparar)
  test('duplicado, CNPJ errado e preferido obrigatório', async () => {
    expect((await post('/itens', { sku: 'X-1', nome: 'Outro', unidade: 'un', categoria: 'Geral' })).status).toBe(409)
    const f = { nome: 'Gama', cnpj: '11.222.333/0003-43', email: 'a@example.com', telefone: '', prazo_dias: 5, ciclo_dias: 10, pedido_minimo: 0 }
    expect((await post('/fornecedores', { ...f, cnpj: '11.222.333/0003-44' })).status).toBe(400)
    expect((await post('/fornecedores', { ...f, nome: 'Alfa' })).status).toBe(409)
    expect((await chamar('PUT', '/fornecedores/99', f)).status).toBe(404)
    expect((await chamar('PUT', '/itens/1/fornecedores', [{ fornecedorId: 1, multiplo: 1, minimo: 1, preco: 1, preferido: false }])).status).toBe(422)
    expect((await get('/nada')).erro).toBe('Rota não encontrada')
  })
})

describe('semente', () => {
  test('é coerente: posição bate com o livro refeito, e a sugestão desconta o que vem', async () => {
    em('2026-06-15T15:00:00Z')
    db = abrirNode()
    criarTabelas(db)
    semear(db, agora)
    app = createApp(db, () => agora)
    for (const i of db.all<{ item_id: number; soma: number; valor: number }>('SELECT m.item_id, SUM(p.qtd) AS soma, SUM(p.valor) AS valor FROM movimento m JOIN posicao p ON p.movimento_id = m.id GROUP BY 1')) {
      expect(saldo(i.item_id)).toMatchObject({ qtd: i.soma, valor: i.valor })
    }
    const { hoje, itens } = await get('/itens')
    expect(hoje).toBe(diaDe(agora))
    expect(itens.some((i: { sugestao: { qtd: number } }) => i.sugestao.qtd > 0)).toBe(true)
    for (const i of itens) expect(i.sugestao.posicao).toBe(i.saldo + i.aCaminho)
    expect((await get('/resumo')).cotacoes).toBe(2)
    expect((await get('/fornecedores'))[0].prazo.origem).toBe('historico')
    semear(db, agora)
    expect(await get('/fornecedores')).toHaveLength(5)
  })
})
