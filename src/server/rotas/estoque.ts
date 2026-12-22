import { Hono } from 'hono'
import { z } from 'zod'
import { ErroDeRegra } from '../../core/erro.ts'
import { diaDe, instante as noInstante, somarDias } from '../../core/tempo.ts'
import { analisar, parametros } from '../analise.ts'
import { registrarPreco } from '../compras.ts'
import { cancelarContagem, criarContagem, fecharContagem, registrarContado, verContagem } from '../contagem.ts'
import { estornar, lancar, prever, type Novo } from '../livro.ts'
import { corpo, dia, doCaminho, id, instante, nome, preco, qtd, qtdOuZero, texto, valor, type ObterContexto } from './comum.ts'

const cadastro = z.object({
  sku: z.string().trim().min(1).max(30).transform((s) => s.toUpperCase()), nome, unidade: z.string().trim().min(1).max(6), categoria: nome, local: texto.default(''),
})
const movimentoManual = z.object({
  tipo: z.enum(['entrada', 'venda', 'consumo', 'perda']), qtd, data: instante, custo: valor.nullish(), documento: texto.default(''), autor: nome,
}).refine((m) => m.tipo === 'entrada' || m.custo == null, { message: 'Saída não leva custo', path: ['custo'] })
const vinculos = z.array(z.object({ fornecedorId: id, multiplo: qtd, minimo: qtd, preco, preferido: z.boolean() })).max(20)
const config = z.object({
  janela_dias: z.number().int().min(14).max(365), corte_a: z.number().int().min(1).max(99), corte_b: z.number().int().min(2).max(100),
  nivel_a: z.number().min(50).max(99.9), nivel_b: z.number().min(50).max(99.9), nivel_c: z.number().min(50).max(99.9), fechado_ate: dia.nullable(),
}).refine((p) => p.corte_a < p.corte_b, { message: 'O corte A precisa ser menor que o B', path: ['corte_a'] })

export function rotasEstoque(ctx: ObterContexto) {
  const r = new Hono()
  const resumido = ({ vendas: _, ...a }: ReturnType<typeof analisar>[number]) => a
  const paraNovo = (itemId: number, m: z.output<typeof movimentoManual>): Novo =>
    ({ itemId, tipo: m.tipo, data: m.data, qtd: m.tipo === 'entrada' ? m.qtd : -m.qtd, custo: m.custo ?? null, documento: m.documento, autor: m.autor })
  const exigirItem = (itemId: number) => {
    const i = ctx().db.get<{ ativo: number }>('SELECT ativo FROM item WHERE id = ?', itemId)
    if (!i) throw new ErroDeRegra('Item não encontrado', 404)
    return i
  }

  r.get('/resumo', (c) => {
    const { db, agora } = ctx()
    const n = (sql: string, ...p: string[]) => db.get<{ n: number }>(sql, ...p)!.n
    return c.json({
      comprar: analisar({ db, agora }).filter((a) => a.sugestao?.qtd && !a.solicitacao && !a.rascunho).length,
      cotacoes: n("SELECT (SELECT COUNT(*) FROM solicitacao WHERE status = 'aberta') + (SELECT COUNT(*) FROM cotacao WHERE status = 'aberta') AS n"),
      atrasadas: n("SELECT COUNT(*) AS n FROM ordem WHERE status IN ('enviada', 'parcial') AND prevista < ?", diaDe(agora)),
      contagens: n("SELECT COUNT(*) AS n FROM contagem WHERE status = 'aberta'"),
    })
  })
  r.get('/itens', (c) => c.json({ hoje: diaDe(ctx().agora), itens: analisar(ctx()).map(resumido) }))
  r.post('/itens', async (c) => {
    const i = await corpo(c, cadastro)
    const { db, agora } = ctx()
    if (db.get('SELECT 1 FROM item WHERE sku = ?', i.sku)) throw new ErroDeRegra(`O código ${i.sku} já existe`, 409)
    return c.json({ id: db.run('INSERT INTO item (sku, nome, unidade, categoria, local, criado_em) VALUES (?,?,?,?,?,?)', i.sku, i.nome, i.unidade, i.categoria, i.local, agora.toISOString()).id }, 201)
  })
  r.put('/itens/:id', async (c) => {
    const itemId = doCaminho(c)
    const i = await corpo(c, cadastro.extend({ ativo: z.boolean() }))
    exigirItem(itemId)
    const { db } = ctx()
    if (db.get('SELECT 1 FROM item WHERE sku = ? AND id <> ?', i.sku, itemId)) throw new ErroDeRegra(`O código ${i.sku} já existe`, 409)
    db.run('UPDATE item SET sku = ?, nome = ?, unidade = ?, categoria = ?, local = ?, ativo = ? WHERE id = ?', i.sku, i.nome, i.unidade, i.categoria, i.local, Number(i.ativo), itemId)
    return c.json({ ok: true })
  })
  r.get('/itens/:id', (c) => {
    const itemId = doCaminho(c)
    exigirItem(itemId)
    const { db, agora } = ctx()
    const hoje = diaDe(agora)
    const de = somarDias(hoje, -89)
    const custos = db.all<{ data: string; medio: number; saldo_qtd: number }>(
      `SELECT m.data, p.medio, p.saldo_qtd FROM movimento m JOIN posicao p ON p.movimento_id = m.id WHERE m.item_id = ? ORDER BY m.data, COALESCE(m.estorno_de, m.id), m.id`, itemId)
    const serie: { dia: string; medio: number | null; saldo: number }[] = []
    let k = 0
    let atual: { medio: number | null; saldo: number } = { medio: null, saldo: 0 }
    for (let d = de; d <= hoje; d = somarDias(d, 1)) {
      for (; k < custos.length && custos[k]!.data < noInstante(somarDias(d, 1)); k++) atual = { medio: custos[k]!.medio, saldo: custos[k]!.saldo_qtd }
      serie.push({ dia: d, ...atual })
    }
    return c.json({
      ...resumido(analisar({ db, agora }).find((a) => a.id === itemId)!), hoje, serie,
      fornecedores: db.all(
        `SELECT v.fornecedor_id, f.nome, v.multiplo, v.minimo, v.preferido,
           (SELECT preco FROM preco_historico h WHERE h.item_id = v.item_id AND h.fornecedor_id = v.fornecedor_id ORDER BY data DESC, id DESC LIMIT 1) AS preco
         FROM item_fornecedor v JOIN fornecedor f ON f.id = v.fornecedor_id WHERE v.item_id = ? ORDER BY v.preferido DESC, f.nome`, itemId),
      precos: db.all('SELECT h.data, h.preco, h.origem, h.fornecedor_id, f.nome FROM preco_historico h JOIN fornecedor f ON f.id = h.fornecedor_id WHERE h.item_id = ? ORDER BY h.data, h.id', itemId),
    })
  })
  r.get('/itens/:id/livro', (c) => {
    const itemId = doCaminho(c)
    exigirItem(itemId)
    const pagina = z.coerce.number().int().min(0).max(10_000).default(0).parse(c.req.query('pagina'))
    const { db } = ctx()
    return c.json({
      total: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM movimento WHERE item_id = ?', itemId)!.n,
      linhas: db.all(
        `SELECT m.id, m.data, m.tipo, m.contado, m.documento, m.autor, m.criado_em, m.estorno_de, p.qtd, p.valor, p.saldo_qtd, p.saldo_valor, p.medio,
           (SELECT e.id FROM movimento e WHERE e.estorno_de = m.id) AS estornado_por
         FROM movimento m JOIN posicao p ON p.movimento_id = m.id WHERE m.item_id = ?
         ORDER BY m.data DESC, COALESCE(m.estorno_de, m.id) DESC, m.id DESC LIMIT 20 OFFSET ?`, itemId, pagina * 20),
    })
  })
  r.post('/itens/:id/movimentos', async (c) => {
    const itemId = doCaminho(c)
    const m = await corpo(c, movimentoManual)
    exigirItem(itemId)
    return c.json(lancar(ctx(), paraNovo(itemId, m)), 201)
  })
  r.post('/itens/:id/previa', async (c) => {
    const itemId = doCaminho(c)
    const m = await corpo(c, movimentoManual)
    exigirItem(itemId)
    return c.json(prever(ctx(), paraNovo(itemId, m)))
  })
  r.post('/movimentos/:id/estorno', async (c) => {
    const { autor } = await corpo(c, z.object({ autor: nome }))
    return c.json(estornar(ctx(), doCaminho(c), autor), 201)
  })
  r.put('/itens/:id/fornecedores', async (c) => {
    const itemId = doCaminho(c)
    const lista = await corpo(c, vinculos)
    exigirItem(itemId)
    const { db, agora } = ctx()
    if (new Set(lista.map((v) => v.fornecedorId)).size !== lista.length) throw new ErroDeRegra('Fornecedor repetido')
    if (lista.length && lista.filter((v) => v.preferido).length !== 1) throw new ErroDeRegra('Escolha um fornecedor preferido')
    db.tx(() => {
      const fora = db.all<{ fornecedor_id: number }>('SELECT fornecedor_id FROM item_fornecedor WHERE item_id = ?', itemId).filter((a) => !lista.some((v) => v.fornecedorId === a.fornecedor_id))
      for (const f of fora) {
        const uso = db.get(
          `SELECT 1 FROM ordem o JOIN ordem_item oi ON oi.ordem_id = o.id WHERE o.status = 'rascunho' AND o.fornecedor_id = ? AND oi.item_id = ?
           UNION SELECT 1 FROM cotacao c JOIN cotacao_preco p ON p.cotacao_id = c.id WHERE c.status = 'aberta' AND p.fornecedor_id = ? AND p.item_id = ?`, f.fornecedor_id, itemId, f.fornecedor_id, itemId)
        if (uso) throw new ErroDeRegra('Fornecedor em rascunho de ordem ou cotação aberta', 409)
      }
      const antes = new Map(lista.map((v) => [v.fornecedorId, db.get<{ preco: number }>(
        'SELECT preco FROM preco_historico WHERE item_id = ? AND fornecedor_id = ? ORDER BY data DESC, id DESC LIMIT 1', itemId, v.fornecedorId)?.preco]))
      db.run('DELETE FROM item_fornecedor WHERE item_id = ?', itemId)
      for (const v of lista) {
        if (!db.get('SELECT 1 FROM fornecedor WHERE id = ?', v.fornecedorId)) throw new ErroDeRegra('Fornecedor não encontrado', 404)
        db.run('INSERT INTO item_fornecedor (item_id, fornecedor_id, multiplo, minimo, preferido) VALUES (?,?,?,?,?)', itemId, v.fornecedorId, v.multiplo, v.minimo, Number(v.preferido))
        if (antes.get(v.fornecedorId) !== v.preco) registrarPreco(db, itemId, v.fornecedorId, v.preco, agora.toISOString(), 'cadastro')
      }
    })
    return c.json({ ok: true })
  })

  r.get('/contagens', (c) => c.json(ctx().db.all(
    `SELECT c.*, COUNT(ci.item_id) AS itens, COUNT(ci.contado) AS contados, SUM(p.qtd = 0) AS certos, SUM(p.valor) AS ajuste
     FROM contagem c LEFT JOIN contagem_item ci ON ci.contagem_id = c.id LEFT JOIN posicao p ON p.movimento_id = ci.movimento_id GROUP BY c.id ORDER BY c.id DESC`)))
  r.post('/contagens', async (c) => {
    const n = await corpo(c, z.object({ nome, responsavel: nome, itens: z.array(id).min(1).max(1000) }))
    return c.json({ id: criarContagem(ctx(), n.nome, n.responsavel, n.itens) }, 201)
  })
  r.get('/contagens/:id', (c) => c.json(verContagem(ctx().db, doCaminho(c))))
  r.put('/contagens/:id/itens/:item', async (c) => {
    const { contado } = await corpo(c, z.object({ contado: qtdOuZero.nullable() }))
    registrarContado(ctx(), doCaminho(c), doCaminho(c, 'item'), contado)
    return c.json({ ok: true })
  })
  r.post('/contagens/:id/fechar', (c) => c.json({ lancados: fecharContagem(ctx(), doCaminho(c)) }))
  r.post('/contagens/:id/cancelar', (c) => { cancelarContagem(ctx(), doCaminho(c)); return c.json({ ok: true }) })

  r.get('/parametros', (c) => c.json(parametros(ctx().db)))
  r.put('/parametros', async (c) => {
    const p = await corpo(c, config)
    const { db, agora } = ctx()
    if (p.fechado_ate && p.fechado_ate >= diaDe(agora)) throw new ErroDeRegra('Só se fecha até ontem')
    db.run('UPDATE parametro SET janela_dias = ?, corte_a = ?, corte_b = ?, nivel_a = ?, nivel_b = ?, nivel_c = ?, fechado_ate = ? WHERE id = 1',
      p.janela_dias, p.corte_a, p.corte_b, p.nivel_a, p.nivel_b, p.nivel_c, p.fechado_ate)
    return c.json(p)
  })
  return r
}
