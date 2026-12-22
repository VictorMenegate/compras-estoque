import type { Db } from './db.ts'
import { ErroDeRegra } from '../core/erro.ts'
import { processar, ZERADO, type Estado, type Lancamento, type TipoMovimento } from '../core/livro.ts'
import { diaBr, diaDe } from '../core/tempo.ts'

export interface Contexto { db: Db; agora: Date }
export interface Novo {
  itemId: number
  tipo: TipoMovimento
  data: string
  qtd?: number
  contado?: number
  custo?: number | null
  estornoDe?: number
  documento?: string
  autor: string
}
type LinhaBanco = { id: number; data: string; tipo: TipoMovimento; qtd: number | null; contado: number | null; custo: number | null; estorno_de: number | null }

export function saldoAtual(db: Db, itemId: number): Estado {
  return db.get<Estado>(
    `SELECT p.saldo_qtd AS qtd, p.saldo_valor AS valor, p.medio FROM movimento m JOIN posicao p ON p.movimento_id = m.id
     WHERE m.item_id = ? ORDER BY m.data DESC, COALESCE(m.estorno_de, m.id) DESC, m.id DESC LIMIT 1`, itemId) ?? ZERADO
}

/** Recalcula só do ponto em que o lançamento entra até o fim; o que veio antes não muda. */
function planejar(db: Db, n: Novo, id: number) {
  const grupo = n.estornoDe ?? id
  const antes = db.get<Estado>(
    `SELECT p.saldo_qtd AS qtd, p.saldo_valor AS valor, p.medio FROM movimento m JOIN posicao p ON p.movimento_id = m.id
     WHERE m.item_id = ? AND (m.data < ? OR (m.data = ? AND COALESCE(m.estorno_de, m.id) < ?))
     ORDER BY m.data DESC, COALESCE(m.estorno_de, m.id) DESC, m.id DESC LIMIT 1`, n.itemId, n.data, n.data, grupo) ?? ZERADO
  const depois = db.all<LinhaBanco>(
    `SELECT id, data, tipo, qtd, contado, custo, estorno_de FROM movimento
     WHERE item_id = ? AND id <> ? AND (data > ? OR (data = ? AND COALESCE(estorno_de, id) >= ?))`, n.itemId, id, n.data, n.data, grupo)
    .map(({ estorno_de, ...l }): Lancamento => ({ ...l, estornoDe: estorno_de }))
  const novo: Lancamento = { id, data: n.data, tipo: n.tipo, qtd: n.qtd ?? null, contado: n.contado ?? null, custo: n.custo ?? null, estornoDe: n.estornoDe ?? null }
  return { ...processar([novo, ...depois], antes), recalculados: depois.length }
}

function validar({ db, agora }: Contexto, n: Novo) {
  if (n.data > agora.toISOString()) throw new ErroDeRegra('A data não pode estar no futuro')
  const fechado = db.get<{ fechado_ate: string | null }>('SELECT fechado_ate FROM parametro')?.fechado_ate
  if (fechado && diaDe(n.data) <= fechado) throw new ErroDeRegra(`O estoque está fechado até ${diaBr(fechado)}`, 409)
}

/** O que o lançamento mudaria, sem gravar. */
export function prever(ctx: Contexto, n: Novo) {
  validar(ctx, n)
  const antes = saldoAtual(ctx.db, n.itemId)
  const { fim, recalculados } = planejar(ctx.db, n, Number.MAX_SAFE_INTEGER)
  return { antes, depois: fim, recalculados }
}

export function lancar(ctx: Contexto, n: Novo) {
  const { db, agora } = ctx
  validar(ctx, n)
  return db.tx(() => {
    const { id } = db.run(
      'INSERT INTO movimento (item_id, data, tipo, qtd, contado, custo, estorno_de, documento, autor, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?)',
      n.itemId, n.data, n.tipo, n.qtd ?? null, n.contado ?? null, n.custo ?? null, n.estornoDe ?? null, n.documento ?? '', n.autor, agora.toISOString())
    const { linhas, fim, recalculados } = planejar(db, n, id)
    for (const l of linhas) {
      db.run(`INSERT INTO posicao (movimento_id, qtd, valor, saldo_qtd, saldo_valor, medio) VALUES (?,?,?,?,?,?)
        ON CONFLICT (movimento_id) DO UPDATE SET qtd = excluded.qtd, valor = excluded.valor, saldo_qtd = excluded.saldo_qtd, saldo_valor = excluded.saldo_valor, medio = excluded.medio`,
      l.id, l.qtd, l.valor, l.saldoQtd, l.saldoValor, l.medio)
    }
    return { id, fim, recalculados }
  })
}

export function estornar(ctx: Contexto, movimentoId: number, autor: string, automatico = false) {
  const m = ctx.db.get<{ item_id: number; data: string; tipo: TipoMovimento; qtd: number; documento: string; estornado: number }>(
    `SELECT m.item_id, m.data, m.tipo, m.qtd, m.documento, EXISTS (SELECT 1 FROM movimento e WHERE e.estorno_de = m.id) AS estornado
     FROM movimento m WHERE m.id = ?`, movimentoId)
  if (!m) throw new ErroDeRegra('Lançamento não encontrado', 404)
  if (m.estornado) throw new ErroDeRegra('Este lançamento já foi estornado', 409)
  if (m.tipo === 'estorno') throw new ErroDeRegra('Um estorno não se estorna. Lance de novo.', 409)
  if (m.tipo === 'contagem') throw new ErroDeRegra('Contagem se corrige com outra contagem', 409)
  if (m.tipo === 'compra' && !automatico) throw new ErroDeRegra('Estorne o recebimento na ordem de compra', 409)
  return lancar(ctx, { itemId: m.item_id, tipo: 'estorno', data: m.data, qtd: -m.qtd, estornoDe: movimentoId, documento: m.documento, autor })
}
