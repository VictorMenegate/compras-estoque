import type { Context } from 'hono'
import { z } from 'zod'
import type { Contexto } from '../livro.ts'

export type ObterContexto = () => Contexto
export const id = z.coerce.number().int().positive()
export const nome = z.string().trim().min(1).max(80)
export const texto = z.string().trim().max(200)
export const qtd = z.number().int().min(1).max(1_000_000)
export const qtdOuZero = z.number().int().min(0).max(1_000_000)
export const preco = z.number().int().min(1).max(100_000_000)
export const valor = z.number().int().min(0).max(1_000_000_000)
export const instante = z.iso.datetime({ offset: true }).transform((s) => new Date(s).toISOString())
export const dia = z.iso.date()

export const corpo = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> => schema.parse(await c.req.json())
export const doCaminho = (c: Context, chave = 'id') => id.parse(c.req.param(chave))
