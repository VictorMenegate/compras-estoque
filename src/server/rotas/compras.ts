import { Hono } from 'hono'
import { z } from 'zod'
import { avaliar, comparar } from '../../core/cotacao.ts'
import { ErroDeRegra } from '../../core/erro.ts'
import { diaDe } from '../../core/tempo.ts'
import {
  abrirCotacao, cancelarCotacao, cancelarOrdem, cancelarSolicitacao, criarOrdens, criarSolicitacao, dadosDaCotacao, editarOrdem, encerrarOrdem,
  enviarOrdem, estornarRecebimento, fecharCotacao, receber, recusarCotacao, resolverDivergencia, responderCotacao,
} from '../compras.ts'
import { corpo, doCaminho, id, instante, nome, preco, qtd, qtdOuZero, texto, valor, type ObterContexto } from './comum.ts'

const escolhas = z.object({ escolhas: z.array(z.object({ itemId: id, fornecedorId: id })).max(500) })

export function rotasCompras(ctx: ObterContexto) {
  const r = new Hono()
  const feito = { ok: true }

  r.get('/solicitacoes', (c) => {
    const { db } = ctx()
    const itens = db.all<{ solicitacao_id: number }>('SELECT si.*, i.nome, i.unidade FROM solicitacao_item si JOIN item i ON i.id = si.item_id ORDER BY i.nome')
    const vendem = db.all<{ solicitacao_id: number }>(
      `SELECT si.solicitacao_id, f.id, f.nome, COUNT(*) AS itens FROM solicitacao_item si JOIN item_fornecedor v ON v.item_id = si.item_id JOIN fornecedor f ON f.id = v.fornecedor_id
       GROUP BY si.solicitacao_id, f.id ORDER BY itens DESC, f.nome`)
    return c.json(db.all<{ id: number }>('SELECT s.*, (SELECT MAX(id) FROM cotacao c WHERE c.solicitacao_id = s.id) AS cotacao_id FROM solicitacao s ORDER BY s.id DESC').map((s) => ({
      ...s, itens: itens.filter((i) => i.solicitacao_id === s.id), fornecedores: vendem.filter((v) => v.solicitacao_id === s.id),
    })))
  })
  r.post('/solicitacoes', async (c) => {
    const s = await corpo(c, z.object({ solicitante: nome, observacao: texto.default(''), itens: z.array(z.object({ itemId: id, qtd })).min(1).max(200) }))
    return c.json({ id: criarSolicitacao(ctx(), s.solicitante, s.observacao, s.itens) }, 201)
  })
  r.post('/solicitacoes/:id/cancelar', (c) => { cancelarSolicitacao(ctx(), doCaminho(c)); return c.json(feito) })
  r.post('/solicitacoes/:id/cotar', async (c) => {
    const { fornecedores } = await corpo(c, z.object({ fornecedores: z.array(id).min(1) }))
    return c.json({ id: abrirCotacao(ctx(), doCaminho(c), fornecedores) }, 201)
  })

  r.get('/cotacoes', (c) => c.json(ctx().db.all(
    `SELECT c.*, s.solicitante, (SELECT COUNT(*) FROM solicitacao_item si WHERE si.solicitacao_id = s.id) AS itens,
       COUNT(cf.fornecedor_id) AS convidados, SUM(cf.status <> 'pendente') AS respostas
     FROM cotacao c JOIN solicitacao s ON s.id = c.solicitacao_id JOIN cotacao_fornecedor cf ON cf.cotacao_id = c.id GROUP BY c.id ORDER BY c.id DESC`)))
  r.get('/cotacoes/:id', (c) => {
    const { db } = ctx()
    const n = doCaminho(c)
    const cotacao = db.get<object>('SELECT c.*, s.solicitante, s.observacao FROM cotacao c JOIN solicitacao s ON s.id = c.solicitacao_id WHERE c.id = ?', n)
    if (!cotacao) throw new ErroDeRegra('Cotação não encontrada', 404)
    const { necessidades, ofertas } = dadosDaCotacao(db, n)
    return c.json({
      ...cotacao, ofertas, ...comparar(necessidades, ofertas),
      itens: db.all('SELECT i.id, i.nome, i.sku, i.unidade, si.qtd FROM solicitacao_item si JOIN item i ON i.id = si.item_id JOIN cotacao c ON c.solicitacao_id = si.solicitacao_id WHERE c.id = ? ORDER BY i.id', n),
      fornecedores: db.all('SELECT f.id, f.nome, f.pedido_minimo, f.prazo_dias AS prazo_cadastro, cf.status, cf.prazo_dias, cf.frete FROM cotacao_fornecedor cf JOIN fornecedor f ON f.id = cf.fornecedor_id WHERE cf.cotacao_id = ? ORDER BY f.id', n),
      vendem: db.all('SELECT v.item_id, v.fornecedor_id, v.multiplo, v.minimo FROM item_fornecedor v JOIN cotacao c ON c.id = ? JOIN solicitacao_item si ON si.solicitacao_id = c.solicitacao_id AND si.item_id = v.item_id', n),
      escolhidos: db.all('SELECT item_id AS itemId, fornecedor_id AS fornecedorId FROM cotacao_preco WHERE cotacao_id = ? AND escolhido = 1', n),
      ordens: db.all('SELECT id FROM ordem WHERE cotacao_id = ? ORDER BY id', n),
    })
  })
  r.put('/cotacoes/:id/respostas/:fornecedor', async (c) => {
    const resposta = await corpo(c, z.object({ prazo: z.number().int().min(1).max(365), frete: valor, precos: z.array(z.object({ itemId: id, preco })).min(1) }))
    responderCotacao(ctx(), doCaminho(c), doCaminho(c, 'fornecedor'), resposta)
    return c.json(feito)
  })
  r.post('/cotacoes/:id/respostas/:fornecedor/recusar', (c) => { recusarCotacao(ctx(), doCaminho(c), doCaminho(c, 'fornecedor')); return c.json(feito) })
  r.post('/cotacoes/:id/avaliar', async (c) => {
    const { necessidades, ofertas } = dadosDaCotacao(ctx().db, doCaminho(c))
    return c.json(avaliar(necessidades, ofertas, (await corpo(c, escolhas)).escolhas))
  })
  r.post('/cotacoes/:id/fechar', async (c) => c.json({ ordens: fecharCotacao(ctx(), doCaminho(c), (await corpo(c, escolhas)).escolhas) }))
  r.post('/cotacoes/:id/cancelar', (c) => { cancelarCotacao(ctx(), doCaminho(c)); return c.json(feito) })

  r.get('/ordens', (c) => {
    const { db, agora } = ctx()
    return c.json({ hoje: diaDe(agora), ordens: db.all(
      `SELECT o.*, f.nome AS fornecedor, COUNT(l.id) AS itens, SUM(l.qtd * l.preco) AS total, SUM(l.qtd) AS pedido, SUM(l.recebida) AS recebida,
         (SELECT COUNT(*) FROM divergencia d JOIN recebimento r ON r.id = d.recebimento_id WHERE r.ordem_id = o.id AND r.estornado_em IS NULL AND d.resolucao IS NULL) AS divergencias
       FROM ordem o JOIN fornecedor f ON f.id = o.fornecedor_id LEFT JOIN ordem_linha l ON l.ordem_id = o.id GROUP BY o.id ORDER BY o.id DESC`) })
  })
  r.post('/ordens', async (c) => {
    const { itens } = await corpo(c, z.object({ itens: z.array(z.object({ itemId: id, fornecedorId: id, qtd })).min(1).max(200) }))
    return c.json({ ordens: criarOrdens(ctx(), itens) }, 201)
  })
  r.get('/ordens/:id', (c) => {
    const { db, agora } = ctx()
    const n = doCaminho(c)
    const o = db.get<object>('SELECT o.*, f.nome AS fornecedor, f.email, f.telefone, f.pedido_minimo FROM ordem o JOIN fornecedor f ON f.id = o.fornecedor_id WHERE o.id = ?', n)
    if (!o) throw new ErroDeRegra('Ordem não encontrada', 404)
    return c.json({
      ...o, hoje: diaDe(agora),
      itens: db.all(`SELECT l.*, i.nome, i.sku, i.unidade, v.multiplo, v.minimo FROM ordem_linha l JOIN item i ON i.id = l.item_id
        LEFT JOIN item_fornecedor v ON v.item_id = l.item_id AND v.fornecedor_id = (SELECT fornecedor_id FROM ordem WHERE id = l.ordem_id) WHERE l.ordem_id = ? ORDER BY l.id`, n),
      recebimentos: db.all<{ id: number }>('SELECT * FROM recebimento WHERE ordem_id = ? ORDER BY recebido_em, id', n).map((x) => ({
        ...x, itens: db.all('SELECT ri.*, i.nome, i.unidade FROM recebimento_item ri JOIN ordem_item oi ON oi.id = ri.ordem_item_id JOIN item i ON i.id = oi.item_id WHERE ri.recebimento_id = ? ORDER BY oi.id', x.id),
      })),
      divergencias: db.all(`SELECT d.*, i.nome, i.unidade, r.nota FROM divergencia d JOIN recebimento r ON r.id = d.recebimento_id JOIN ordem_item oi ON oi.id = d.ordem_item_id JOIN item i ON i.id = oi.item_id
        WHERE r.ordem_id = ? AND r.estornado_em IS NULL ORDER BY d.resolucao IS NOT NULL, d.id`, n),
    })
  })
  r.put('/ordens/:id', async (c) => {
    const o = await corpo(c, z.object({ frete: valor, itens: z.array(z.object({ id, qtd, preco })).min(1) }))
    editarOrdem(ctx(), doCaminho(c), o.frete, o.itens)
    return c.json(feito)
  })
  r.post('/ordens/:id/enviar', (c) => { enviarOrdem(ctx(), doCaminho(c)); return c.json(feito) })
  r.post('/ordens/:id/cancelar', (c) => { cancelarOrdem(ctx(), doCaminho(c)); return c.json(feito) })
  r.post('/ordens/:id/encerrar', (c) => { encerrarOrdem(ctx(), doCaminho(c)); return c.json(feito) })
  r.post('/ordens/:id/recebimentos', async (c) => {
    const rec = await corpo(c, z.object({
      nota: z.string().trim().min(1).max(20), recebidoEm: instante, conferente: nome, frete: valor,
      linhas: z.array(z.object({ ordemItemId: id, qtdNota: qtdOuZero, qtdContada: qtdOuZero, qtdAvariada: qtdOuZero, precoNota: preco, aceitarSobra: z.boolean() })).min(1),
    }))
    return c.json(receber(ctx(), doCaminho(c), rec), 201)
  })
  r.post('/recebimentos/:id/estornar', async (c) => {
    const { autor } = await corpo(c, z.object({ autor: nome }))
    estornarRecebimento(ctx(), doCaminho(c), autor)
    return c.json(feito)
  })
  r.post('/divergencias/:id/resolver', async (c) => {
    const { resolucao } = await corpo(c, z.object({ resolucao: z.enum(['credito', 'reposicao', 'aceita', 'devolvida']) }))
    resolverDivergencia(ctx(), doCaminho(c), resolucao)
    return c.json(feito)
  })
  return r
}
