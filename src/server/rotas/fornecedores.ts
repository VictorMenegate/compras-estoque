import { Hono } from 'hono'
import { z } from 'zod'
import { cnpjValido, formatarCnpj } from '../../core/cnpj.ts'
import { ErroDeRegra } from '../../core/erro.ts'
import { diaDe, diasEntre } from '../../core/tempo.ts'
import { prazos } from '../compras.ts'
import { corpo, doCaminho, nome, texto, valor, type ObterContexto } from './comum.ts'

const cadastro = z.object({
  nome, cnpj: z.string().refine(cnpjValido, 'CNPJ inválido').transform(formatarCnpj), email: z.email(), telefone: texto,
  prazo_dias: z.number().int().min(1).max(365), ciclo_dias: z.number().int().min(1).max(365), pedido_minimo: valor,
})

export function rotasFornecedores(ctx: ObterContexto) {
  const r = new Hono()
  const entregas = () => ctx().db.all<{ id: number; fornecedor_id: number; enviada_em: string; prevista: string; chegou: string }>(
    `SELECT o.id, o.fornecedor_id, o.enviada_em, o.prevista, MIN(r.recebido_em) AS chegou FROM ordem o JOIN recebimento r ON r.ordem_id = o.id AND r.estornado_em IS NULL GROUP BY o.id ORDER BY chegou`)
    .map((e) => ({ ordemId: e.id, fornecedorId: e.fornecedor_id, dia: diaDe(e.chegou), dias: diasEntre(diaDe(e.enviada_em), diaDe(e.chegou)), prometido: diasEntre(diaDe(e.enviada_em), e.prevista) }))
  const semDuplicar = (f: z.output<typeof cadastro>, menos = 0) => {
    if (ctx().db.get('SELECT 1 FROM fornecedor WHERE (nome = ? OR cnpj = ?) AND id <> ?', f.nome, f.cnpj, menos)) throw new ErroDeRegra('Nome ou CNPJ já cadastrado', 409)
  }

  r.get('/fornecedores', (c) => {
    const { db } = ctx()
    const medidos = prazos(db)
    const todas = entregas()
    return c.json(db.all<{ id: number }>(
      `SELECT f.*, (SELECT COUNT(*) FROM item_fornecedor v WHERE v.fornecedor_id = f.id) AS itens,
         (SELECT COUNT(*) FROM divergencia d JOIN recebimento r ON r.id = d.recebimento_id JOIN ordem o ON o.id = r.ordem_id WHERE o.fornecedor_id = f.id AND r.estornado_em IS NULL) AS divergencias
       FROM fornecedor f ORDER BY f.nome`).map((f) => ({ ...f, prazo: medidos.get(f.id)!, entregas: todas.filter((e) => e.fornecedorId === f.id) })))
  })
  r.post('/fornecedores', async (c) => {
    const f = await corpo(c, cadastro)
    semDuplicar(f)
    return c.json({ id: ctx().db.run('INSERT INTO fornecedor (nome, cnpj, email, telefone, prazo_dias, ciclo_dias, pedido_minimo) VALUES (?,?,?,?,?,?,?)',
      f.nome, f.cnpj, f.email, f.telefone, f.prazo_dias, f.ciclo_dias, f.pedido_minimo).id }, 201)
  })
  r.put('/fornecedores/:id', async (c) => {
    const f = await corpo(c, cadastro)
    const n = doCaminho(c)
    semDuplicar(f, n)
    if (!ctx().db.run('UPDATE fornecedor SET nome = ?, cnpj = ?, email = ?, telefone = ?, prazo_dias = ?, ciclo_dias = ?, pedido_minimo = ? WHERE id = ?',
      f.nome, f.cnpj, f.email, f.telefone, f.prazo_dias, f.ciclo_dias, f.pedido_minimo, n).mudou) throw new ErroDeRegra('Fornecedor não encontrado', 404)
    return c.json({ ok: true })
  })
  return r
}
