import type { Db } from './db.ts'
import { ErroDeRegra } from '../core/erro.ts'
import { lancar, type Contexto } from './livro.ts'

const aberta = (db: Db, id: number) => {
  const c = db.get<{ status: string; responsavel: string }>('SELECT status, responsavel FROM contagem WHERE id = ?', id)
  if (!c) throw new ErroDeRegra('Contagem não encontrada', 404)
  if (c.status !== 'aberta') throw new ErroDeRegra(`Contagem ${c.status}`, 409)
  return c
}

export function criarContagem({ db, agora }: Contexto, nome: string, responsavel: string, itens: number[]): number {
  return db.tx(() => {
    const { id } = db.run('INSERT INTO contagem (nome, responsavel, criada_em) VALUES (?,?,?)', nome, responsavel, agora.toISOString())
    for (const i of new Set(itens)) {
      if (!db.get('SELECT 1 FROM item WHERE id = ?', i)) throw new ErroDeRegra('Item não encontrado', 404)
      db.run('INSERT INTO contagem_item (contagem_id, item_id) VALUES (?,?)', id, i)
    }
    return id
  })
}

/** Vale o instante em que se contou: venda lançada depois dele não vira divergência. */
export function registrarContado({ db, agora }: Contexto, id: number, itemId: number, contado: number | null) {
  aberta(db, id)
  const r = db.run('UPDATE contagem_item SET contado = ?, contado_em = ? WHERE contagem_id = ? AND item_id = ?', contado, contado === null ? null : agora.toISOString(), id, itemId)
  if (!r.mudou) throw new ErroDeRegra('Item fora da contagem', 404)
}

export function fecharContagem(ctx: Contexto, id: number) {
  const { db, agora } = ctx
  const { responsavel } = aberta(db, id)
  const contados = db.all<{ item_id: number; nome: string; contado: number; contado_em: string }>(
    'SELECT ci.item_id, i.nome, ci.contado, ci.contado_em FROM contagem_item ci JOIN item i ON i.id = ci.item_id WHERE ci.contagem_id = ? AND ci.contado IS NOT NULL ORDER BY ci.item_id', id)
  if (!contados.length) throw new ErroDeRegra('Nenhum item contado')
  db.tx(() => {
    for (const c of contados) {
      try {
        const m = lancar(ctx, { itemId: c.item_id, tipo: 'contagem', data: c.contado_em, contado: c.contado, documento: `Contagem ${id}`, autor: responsavel })
        db.run('UPDATE contagem_item SET movimento_id = ? WHERE contagem_id = ? AND item_id = ?', m.id, id, c.item_id)
      } catch (e) {
        if (e instanceof ErroDeRegra) throw new ErroDeRegra(`${c.nome}: ${e.message}`, e.status)
        throw e
      }
    }
    db.run("UPDATE contagem SET status = 'fechada', fechada_em = ? WHERE id = ?", agora.toISOString(), id)
  })
  return contados.length
}
export function cancelarContagem({ db }: Contexto, id: number) {
  aberta(db, id)
  db.run("UPDATE contagem SET status = 'cancelada' WHERE id = ?", id)
}

export interface ItemContado { item_id: number; sku: string; nome: string; unidade: string; local: string; contado: number | null; contado_em: string | null; sistema: number | null; medio: number | null; diferenca_valor: number | null }
/** Contagem às cegas: o saldo do sistema só aparece depois que o item foi contado. */
export function verContagem(db: Db, id: number) {
  const c = db.get<{ id: number; nome: string; responsavel: string; criada_em: string; fechada_em: string | null; status: string }>('SELECT * FROM contagem WHERE id = ?', id)
  if (!c) throw new ErroDeRegra('Contagem não encontrada', 404)
  const itens = db.all<Omit<ItemContado, 'sistema' | 'medio' | 'diferenca_valor'> & { ajuste: number | null; ajuste_valor: number | null }>(
    `SELECT ci.item_id, i.sku, i.nome, i.unidade, i.local, ci.contado, ci.contado_em, p.qtd AS ajuste, p.valor AS ajuste_valor
     FROM contagem_item ci JOIN item i ON i.id = ci.item_id LEFT JOIN posicao p ON p.movimento_id = ci.movimento_id
     WHERE ci.contagem_id = ? ORDER BY i.local, i.nome`, id).map(({ ajuste, ajuste_valor, ...i }): ItemContado => {
    if (i.contado === null) return { ...i, sistema: null, medio: null, diferenca_valor: null }
    if (ajuste !== null) return { ...i, sistema: i.contado - ajuste, medio: null, diferenca_valor: ajuste_valor }
    const s = db.get<{ qtd: number; medio: number }>(
      `SELECT p.saldo_qtd AS qtd, p.medio FROM movimento m JOIN posicao p ON p.movimento_id = m.id WHERE m.item_id = ? AND m.data <= ?
       ORDER BY m.data DESC, COALESCE(m.estorno_de, m.id) DESC, m.id DESC LIMIT 1`, i.item_id, i.contado_em) ?? { qtd: 0, medio: 0 }
    return { ...i, sistema: s.qtd, medio: s.medio, diferenca_valor: Math.round((i.contado - s.qtd) * s.medio) }
  })
  return { ...c, itens }
}
