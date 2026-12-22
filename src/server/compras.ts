import type { Db } from './db.ts'
import { MAX_FORNECEDORES, avaliar, type Escolha, type Necessidade, type Oferta } from '../core/cotacao.ts'
import { ErroDeRegra } from '../core/erro.ts'
import { RESOLUCOES, conferir, statusDaOrdem, type Resolucao, type StatusOrdem, type TipoDivergencia } from '../core/recebimento.ts'
import { prazo, type Prazo } from '../core/reposicao.ts'
import { diaDe, diasEntre, somarDias } from '../core/tempo.ts'
import { estornar, lancar, type Contexto } from './livro.ts'

const existe = <T>(x: T | undefined, nome: string): T => {
  if (x === undefined) throw new ErroDeRegra(`${nome} não encontrada`, 404)
  return x
}

export function precoAtual(db: Db, itemId: number, fornecedorId: number): number | undefined {
  return db.get<{ preco: number }>('SELECT preco FROM preco_historico WHERE item_id = ? AND fornecedor_id = ? ORDER BY data DESC, id DESC LIMIT 1', itemId, fornecedorId)?.preco
}
export function registrarPreco(db: Db, itemId: number, fornecedorId: number, preco: number, data: string, origem: 'cadastro' | 'cotacao' | 'nota') {
  db.run('INSERT INTO preco_historico (item_id, fornecedor_id, preco, data, origem) VALUES (?,?,?,?,?)', itemId, fornecedorId, preco, data, origem)
}

/** Prazo medido do envio da ordem à primeira entrega, nas 10 últimas ordens de cada fornecedor. */
export function prazos(db: Db): Map<number, Prazo> {
  const entregas = db.all<{ fornecedor_id: number; enviada_em: string; chegou: string }>(
    `SELECT o.fornecedor_id, o.enviada_em, MIN(r.recebido_em) AS chegou FROM ordem o JOIN recebimento r ON r.ordem_id = o.id AND r.estornado_em IS NULL
     GROUP BY o.id ORDER BY chegou DESC`)
  return new Map(db.all<{ id: number; prazo_dias: number }>('SELECT id, prazo_dias FROM fornecedor').map((f) => [
    f.id, prazo(entregas.filter((e) => e.fornecedor_id === f.id).slice(0, 10).map((e) => diasEntre(diaDe(e.enviada_em), diaDe(e.chegou))), f.prazo_dias),
  ]))
}

export interface Pedido { itemId: number; fornecedorId: number; qtd: number; preco?: number }
/** Uma ordem em rascunho por fornecedor. */
export function criarOrdens({ db, agora }: Contexto, pedidos: Pedido[], extra: { cotacaoId?: number; porFornecedor?: Map<number, { frete: number; prazo: number | null }> } = {}): number[] {
  const vistos = new Set<string>()
  for (const p of pedidos) {
    const chave = `${p.itemId}/${p.fornecedorId}`
    if (vistos.has(chave)) throw new ErroDeRegra('Item repetido no mesmo fornecedor')
    vistos.add(chave)
  }
  return db.tx(() => [...new Set(pedidos.map((p) => p.fornecedorId))].map((fornecedorId) => {
    const f = extra.porFornecedor?.get(fornecedorId)
    const { id } = db.run('INSERT INTO ordem (fornecedor_id, cotacao_id, criada_em, frete, prazo_dias) VALUES (?,?,?,?,?)',
      fornecedorId, extra.cotacaoId ?? null, agora.toISOString(), f?.frete ?? 0, f?.prazo ?? null)
    for (const p of pedidos.filter((x) => x.fornecedorId === fornecedorId)) {
      const vinculo = db.get<{ multiplo: number; minimo: number; nome: string }>(
        'SELECT v.multiplo, v.minimo, i.nome FROM item_fornecedor v JOIN item i ON i.id = v.item_id WHERE v.item_id = ? AND v.fornecedor_id = ?', p.itemId, fornecedorId)
      const preco = p.preco ?? precoAtual(db, p.itemId, fornecedorId)
      if (!vinculo || !preco) throw new ErroDeRegra('O fornecedor não vende este item')
      conferirLote(vinculo.nome, p.qtd, vinculo)
      db.run('INSERT INTO ordem_item (ordem_id, item_id, qtd, preco) VALUES (?,?,?,?)', id, p.itemId, p.qtd, preco)
    }
    return id
  }))
}

function conferirLote(nome: string, qtd: number, v: { multiplo: number; minimo: number }) {
  if (qtd % v.multiplo) throw new ErroDeRegra(`${nome}: a caixa tem ${v.multiplo}`)
  if (qtd < v.minimo) throw new ErroDeRegra(`${nome}: o mínimo é ${v.minimo}`)
}

interface OrdemBanco { id: number; fornecedor_id: number; status: StatusOrdem; frete: number; prazo_dias: number | null }
const ordem = (db: Db, id: number) => existe(db.get<OrdemBanco>('SELECT * FROM ordem WHERE id = ?', id), 'Ordem')
const exigir = (atual: string, aceitos: string[], acao: string) => {
  if (!aceitos.includes(atual)) throw new ErroDeRegra(`Ordem ${atual} não pode ser ${acao}`, 409)
}

export function editarOrdem({ db }: Contexto, id: number, frete: number, itens: { id: number; qtd: number; preco: number }[]) {
  exigir(ordem(db, id).status, ['rascunho'], 'editada')
  db.tx(() => {
    db.run('UPDATE ordem SET frete = ? WHERE id = ?', frete, id)
    const atuais = db.all<{ id: number; nome: string; multiplo: number; minimo: number }>(
      `SELECT oi.id, i.nome, v.multiplo, v.minimo FROM ordem_item oi JOIN ordem o ON o.id = oi.ordem_id JOIN item i ON i.id = oi.item_id
       JOIN item_fornecedor v ON v.item_id = oi.item_id AND v.fornecedor_id = o.fornecedor_id WHERE oi.ordem_id = ?`, id)
    if (itens.some((x) => !atuais.some((a) => a.id === x.id))) throw new ErroDeRegra('Linha de outra ordem')
    for (const a of atuais) {
      const novo = itens.find((x) => x.id === a.id)
      if (!novo) { db.run('DELETE FROM ordem_item WHERE id = ?', a.id); continue }
      conferirLote(a.nome, novo.qtd, a)
      db.run('UPDATE ordem_item SET qtd = ?, preco = ? WHERE id = ?', novo.qtd, novo.preco, a.id)
    }
  })
}

export function enviarOrdem({ db, agora }: Contexto, id: number) {
  const o = ordem(db, id)
  exigir(o.status, ['rascunho'], 'enviada')
  const dias = o.prazo_dias ?? Math.ceil(prazos(db).get(o.fornecedor_id)!.media)
  db.run("UPDATE ordem SET status = 'enviada', enviada_em = ?, prevista = ? WHERE id = ?", agora.toISOString(), somarDias(diaDe(agora), dias), id)
}
export function cancelarOrdem({ db }: Contexto, id: number) {
  exigir(ordem(db, id).status, ['rascunho', 'enviada'], 'cancelada')
  db.run("UPDATE ordem SET status = 'cancelada' WHERE id = ?", id)
}
/** Desiste do que falta: o pendente deixa de contar como estoque a caminho. */
export function encerrarOrdem({ db }: Contexto, id: number) {
  exigir(ordem(db, id).status, ['parcial'], 'encerrada')
  db.run("UPDATE ordem SET status = 'encerrada' WHERE id = ?", id)
}

function atualizarStatus(db: Db, id: number) {
  const { status } = ordem(db, id)
  if (status === 'encerrada') return
  db.run('UPDATE ordem SET status = ? WHERE id = ?', statusDaOrdem(db.all('SELECT recebida, pendente FROM ordem_linha WHERE ordem_id = ?', id)), id)
}

export interface Recebimento {
  nota: string
  recebidoEm: string
  conferente: string
  frete: number
  linhas: { ordemItemId: number; qtdNota: number; qtdContada: number; qtdAvariada: number; precoNota: number; aceitarSobra: boolean }[]
}
export function receber(ctx: Contexto, ordemId: number, r: Recebimento) {
  const { db } = ctx
  const o = ordem(db, ordemId)
  exigir(o.status, ['enviada', 'parcial'], 'recebida')
  const enviada = db.get<{ enviada_em: string }>('SELECT enviada_em FROM ordem WHERE id = ?', ordemId)!.enviada_em
  // Quem digita a hora informa até o minuto; receber no minuto do envio não é receber antes.
  if (r.recebidoEm.slice(0, 16) < enviada.slice(0, 16)) throw new ErroDeRegra('Recebimento anterior ao envio da ordem')
  if (db.get('SELECT 1 FROM recebimento r JOIN ordem o ON o.id = r.ordem_id WHERE o.fornecedor_id = ? AND r.nota = ? AND r.estornado_em IS NULL', o.fornecedor_id, r.nota)) {
    throw new ErroDeRegra(`A nota ${r.nota} já foi recebida`, 409)
  }
  const itens = db.all<{ id: number; item_id: number; preco: number; pendente: number }>('SELECT id, item_id, preco, pendente FROM ordem_linha WHERE ordem_id = ?', ordemId)
  if (new Set(r.linhas.map((l) => l.ordemItemId)).size !== r.linhas.length) throw new ErroDeRegra('Linha repetida')
  const completas = r.linhas.map((l) => {
    const i = itens.find((x) => x.id === l.ordemItemId)
    if (!i) throw new ErroDeRegra('Linha de outra ordem')
    return { ...l, itemId: i.item_id, precoOrdem: i.preco, pendente: i.pendente }
  })
  const { entradas, divergencias } = conferir(completas, r.frete)
  return db.tx(() => {
    const { id } = db.run('INSERT INTO recebimento (ordem_id, nota, frete, recebido_em, conferente) VALUES (?,?,?,?,?)', ordemId, r.nota, r.frete, r.recebidoEm, r.conferente)
    for (const l of completas) {
      const e = entradas.find((x) => x.ordemItemId === l.ordemItemId)
      const mov = e && lancar(ctx, { itemId: l.itemId, tipo: 'compra', data: r.recebidoEm, qtd: e.qtd, custo: e.custo, documento: `NF ${r.nota}`, autor: r.conferente })
      db.run('INSERT INTO recebimento_item (recebimento_id, ordem_item_id, qtd_nota, qtd_contada, qtd_avariada, preco_nota, qtd_entrada, movimento_id) VALUES (?,?,?,?,?,?,?,?)',
        id, l.ordemItemId, l.qtdNota, l.qtdContada, l.qtdAvariada, l.precoNota, e?.qtd ?? 0, mov?.id ?? null)
      if (l.qtdNota) registrarPreco(db, l.itemId, o.fornecedor_id, l.precoNota, r.recebidoEm, 'nota')
    }
    for (const d of divergencias) {
      db.run('INSERT INTO divergencia (recebimento_id, ordem_item_id, tipo, qtd, valor, resolucao, resolvida_em) VALUES (?,?,?,?,?,?,?)',
        id, d.ordemItemId, d.tipo, d.qtd, d.valor, d.resolucao, d.resolucao && r.recebidoEm)
    }
    atualizarStatus(db, ordemId)
    return { id, divergencias: divergencias.length }
  })
}

export function estornarRecebimento(ctx: Contexto, id: number, autor: string) {
  const { db, agora } = ctx
  const r = existe(db.get<{ ordem_id: number; estornado_em: string | null }>('SELECT ordem_id, estornado_em FROM recebimento WHERE id = ?', id), 'Entrega')
  if (r.estornado_em) throw new ErroDeRegra('Recebimento já estornado', 409)
  exigir(ordem(db, r.ordem_id).status, ['parcial', 'recebida', 'enviada'], 'reaberta')
  db.tx(() => {
    for (const { movimento_id } of db.all<{ movimento_id: number }>('SELECT movimento_id FROM recebimento_item WHERE recebimento_id = ? AND movimento_id IS NOT NULL', id)) {
      estornar(ctx, movimento_id, autor, true)
    }
    db.run('UPDATE recebimento SET estornado_em = ? WHERE id = ?', agora.toISOString(), id)
    atualizarStatus(db, r.ordem_id)
  })
}

export function resolverDivergencia({ db, agora }: Contexto, id: number, resolucao: Resolucao) {
  const d = existe(db.get<{ tipo: TipoDivergencia; resolucao: string | null; ordem_id: number; estornado_em: string | null }>(
    'SELECT d.tipo, d.resolucao, r.ordem_id, r.estornado_em FROM divergencia d JOIN recebimento r ON r.id = d.recebimento_id WHERE d.id = ?', id), 'Divergência')
  if (d.resolucao || d.estornado_em) throw new ErroDeRegra('Divergência já resolvida', 409)
  if (!RESOLUCOES[d.tipo].includes(resolucao)) throw new ErroDeRegra('Resolução não serve para este tipo')
  db.tx(() => {
    db.run('UPDATE divergencia SET resolucao = ?, resolvida_em = ? WHERE id = ?', resolucao, agora.toISOString(), id)
    atualizarStatus(db, d.ordem_id)
  })
}

export function criarSolicitacao({ db, agora }: Contexto, solicitante: string, observacao: string, itens: Necessidade[]): number {
  return db.tx(() => {
    const { id } = db.run('INSERT INTO solicitacao (solicitante, observacao, criada_em) VALUES (?,?,?)', solicitante, observacao, agora.toISOString())
    for (const i of itens) {
      if (!db.get('SELECT 1 FROM item WHERE id = ? AND ativo = 1', i.itemId)) throw new ErroDeRegra('Item não encontrado', 404)
      const outra = db.get<{ id: number; nome: string }>(
        `SELECT s.id, i.nome FROM solicitacao_item si JOIN solicitacao s ON s.id = si.solicitacao_id JOIN item i ON i.id = si.item_id
         WHERE si.item_id = ? AND s.status IN ('aberta', 'cotando')`, i.itemId)
      if (outra) throw new ErroDeRegra(outra.id === id ? `${outra.nome} está repetido` : `${outra.nome} já está na solicitação ${outra.id}`, 409)
      db.run('INSERT INTO solicitacao_item (solicitacao_id, item_id, qtd) VALUES (?,?,?)', id, i.itemId, i.qtd)
    }
    return id
  })
}
export function cancelarSolicitacao({ db }: Contexto, id: number) {
  const s = existe(db.get<{ status: string }>('SELECT status FROM solicitacao WHERE id = ?', id), 'Solicitação')
  if (s.status !== 'aberta') throw new ErroDeRegra('Só se cancela solicitação aberta', 409)
  db.run("UPDATE solicitacao SET status = 'cancelada' WHERE id = ?", id)
}
export function abrirCotacao({ db, agora }: Contexto, solicitacaoId: number, fornecedores: number[]): number {
  const s = existe(db.get<{ status: string }>('SELECT status FROM solicitacao WHERE id = ?', solicitacaoId), 'Solicitação')
  if (s.status !== 'aberta') throw new ErroDeRegra('Esta solicitação já saiu para cotação', 409)
  const unicos = [...new Set(fornecedores)]
  if (unicos.length > MAX_FORNECEDORES) throw new ErroDeRegra(`No máximo ${MAX_FORNECEDORES} fornecedores`)
  return db.tx(() => {
    const { id } = db.run('INSERT INTO cotacao (solicitacao_id, criada_em) VALUES (?,?)', solicitacaoId, agora.toISOString())
    for (const f of unicos) {
      if (!db.get('SELECT 1 FROM item_fornecedor v JOIN solicitacao_item si ON si.item_id = v.item_id WHERE si.solicitacao_id = ? AND v.fornecedor_id = ?', solicitacaoId, f)) {
        throw new ErroDeRegra('Fornecedor não vende nenhum item da solicitação')
      }
      db.run('INSERT INTO cotacao_fornecedor (cotacao_id, fornecedor_id) VALUES (?,?)', id, f)
    }
    db.run("UPDATE solicitacao SET status = 'cotando' WHERE id = ?", solicitacaoId)
    return id
  })
}
export function cotacaoAberta(db: Db, id: number) {
  const c = existe(db.get<{ status: string; solicitacao_id: number }>('SELECT status, solicitacao_id FROM cotacao WHERE id = ?', id), 'Cotação')
  if (c.status !== 'aberta') throw new ErroDeRegra(`Cotação ${c.status}`, 409)
  return c
}
const participa = (db: Db, id: number, fornecedorId: number) => {
  if (!db.get('SELECT 1 FROM cotacao_fornecedor WHERE cotacao_id = ? AND fornecedor_id = ?', id, fornecedorId)) throw new ErroDeRegra('Fornecedor fora desta cotação', 404)
}

export function responderCotacao({ db }: Contexto, id: number, fornecedorId: number, r: { prazo: number; frete: number; precos: { itemId: number; preco: number }[] }) {
  const { solicitacao_id } = cotacaoAberta(db, id)
  participa(db, id, fornecedorId)
  db.tx(() => {
    db.run('DELETE FROM cotacao_preco WHERE cotacao_id = ? AND fornecedor_id = ?', id, fornecedorId)
    db.run("UPDATE cotacao_fornecedor SET status = 'respondida', prazo_dias = ?, frete = ? WHERE cotacao_id = ? AND fornecedor_id = ?", r.prazo, r.frete, id, fornecedorId)
    for (const p of r.precos) {
      if (!db.get('SELECT 1 FROM solicitacao_item si JOIN item_fornecedor v ON v.item_id = si.item_id AND v.fornecedor_id = ? WHERE si.solicitacao_id = ? AND si.item_id = ?', fornecedorId, solicitacao_id, p.itemId)) {
        throw new ErroDeRegra('Preço para item que o fornecedor não vende ou que não foi pedido')
      }
      if (!db.run('INSERT OR IGNORE INTO cotacao_preco (cotacao_id, fornecedor_id, item_id, preco) VALUES (?,?,?,?)', id, fornecedorId, p.itemId, p.preco).mudou) throw new ErroDeRegra('Item repetido na resposta')
    }
  })
}
export function recusarCotacao({ db }: Contexto, id: number, fornecedorId: number) {
  cotacaoAberta(db, id)
  participa(db, id, fornecedorId)
  db.tx(() => {
    db.run('DELETE FROM cotacao_preco WHERE cotacao_id = ? AND fornecedor_id = ?', id, fornecedorId)
    db.run("UPDATE cotacao_fornecedor SET status = 'recusada', prazo_dias = NULL, frete = 0 WHERE cotacao_id = ? AND fornecedor_id = ?", id, fornecedorId)
  })
}
export function cancelarCotacao({ db }: Contexto, id: number) {
  const c = cotacaoAberta(db, id)
  db.tx(() => {
    db.run("UPDATE cotacao SET status = 'cancelada' WHERE id = ?", id)
    db.run("UPDATE solicitacao SET status = 'aberta' WHERE id = ?", c.solicitacao_id)
  })
}

export function dadosDaCotacao(db: Db, id: number): { necessidades: Necessidade[]; ofertas: Oferta[] } {
  const necessidades = db.all<Necessidade>(
    'SELECT si.item_id AS itemId, si.qtd FROM solicitacao_item si JOIN cotacao c ON c.solicitacao_id = si.solicitacao_id WHERE c.id = ? ORDER BY si.item_id', id)
  const ofertas = db.all<{ fornecedorId: number; frete: number; pedidoMinimo: number }>(
    `SELECT cf.fornecedor_id AS fornecedorId, cf.frete, f.pedido_minimo AS pedidoMinimo FROM cotacao_fornecedor cf JOIN fornecedor f ON f.id = cf.fornecedor_id
     WHERE cf.cotacao_id = ? AND cf.status = 'respondida' ORDER BY cf.fornecedor_id`, id)
    .map((o) => ({ ...o, precos: db.all<Oferta['precos'][number]>(
      `SELECT p.item_id AS itemId, p.preco, v.multiplo, v.minimo FROM cotacao_preco p JOIN item_fornecedor v ON v.item_id = p.item_id AND v.fornecedor_id = p.fornecedor_id
       WHERE p.cotacao_id = ? AND p.fornecedor_id = ?`, id, o.fornecedorId) }))
  return { necessidades, ofertas }
}

/** Fecha com as escolhas feitas, grava os preços no histórico e abre uma ordem por fornecedor escolhido. */
export function fecharCotacao(ctx: Contexto, id: number, escolhas: Escolha[]): number[] {
  const { db, agora } = ctx
  const { solicitacao_id } = cotacaoAberta(db, id)
  const { necessidades, ofertas } = dadosDaCotacao(db, id)
  if (escolhas.some((e) => !necessidades.some((n) => n.itemId === e.itemId))) throw new ErroDeRegra('Item fora da cotação')
  const plano = avaliar(necessidades, ofertas, escolhas)
  if (plano.semOferta.some((i) => escolhas.some((e) => e.itemId === i))) throw new ErroDeRegra('Escolha sem preço')
  if (!plano.linhas.length) throw new ErroDeRegra('Escolha ao menos um item')
  return db.tx(() => {
    for (const o of ofertas) for (const p of o.precos) registrarPreco(db, p.itemId, o.fornecedorId, p.preco, agora.toISOString(), 'cotacao')
    for (const l of plano.linhas) db.run('UPDATE cotacao_preco SET escolhido = 1 WHERE cotacao_id = ? AND fornecedor_id = ? AND item_id = ?', id, l.fornecedorId, l.itemId)
    db.run("UPDATE cotacao SET status = 'fechada', fechada_em = ? WHERE id = ?", agora.toISOString(), id)
    db.run("UPDATE solicitacao SET status = 'atendida' WHERE id = ?", solicitacao_id)
    const porFornecedor = new Map(db.all<{ fornecedor_id: number; frete: number; prazo: number | null }>(
      'SELECT fornecedor_id, frete, prazo_dias AS prazo FROM cotacao_fornecedor WHERE cotacao_id = ?', id).map((f) => [f.fornecedor_id, f]))
    return criarOrdens(ctx, plano.linhas, { cotacaoId: id, porFornecedor })
  })
}
