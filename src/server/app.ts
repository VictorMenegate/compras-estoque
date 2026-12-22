import { Hono } from 'hono'
import type { Db } from './db.ts'
import { tratarErros } from './erros.ts'
import { rotasCompras } from './rotas/compras.ts'
import { rotasEstoque } from './rotas/estoque.ts'
import { rotasFornecedores } from './rotas/fornecedores.ts'

export function createApp(db: Db, relogio: () => Date = () => new Date()) {
  const app = new Hono()
  tratarErros(app)
  const ctx = () => ({ db, agora: relogio() })
  app.route('/api', rotasEstoque(ctx))
  app.route('/api', rotasCompras(ctx))
  app.route('/api', rotasFornecedores(ctx))
  return app
}
