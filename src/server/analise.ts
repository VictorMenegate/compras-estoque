import type { Db } from './db.ts'
import { curvaAbc, type PontoAbc } from '../core/abc.ts'
import { cobertura, diasDeFalta, situacao, type Chegada, type Situacao, type Trecho } from '../core/cobertura.ts'
import { demanda, sugerir, type DiaDeVenda, type Prazo, type Sugestao } from '../core/reposicao.ts'
import { diaDe, diasEntre, instante, somarDias } from '../core/tempo.ts'
import { precoAtual, prazos } from './compras.ts'
import type { Contexto } from './livro.ts'

export interface Parametros {
  janela_dias: number; corte_a: number; corte_b: number; nivel_a: number; nivel_b: number; nivel_c: number; fechado_ate: string | null
}
export interface Analise {
  id: number; sku: string; nome: string; unidade: string; categoria: string; local: string; ativo: number
  saldo: number; valor: number; medio: number
  abc: PontoAbc
  vendas: DiaDeVenda[]
  demanda: ReturnType<typeof demanda>
  fornecedor: { id: number; nome: string; multiplo: number; minimo: number; preco: number; ciclo: number; pedidoMinimo: number; prazo: Prazo } | null
  aCaminho: number
  chegadas: (Chegada & { ordemId: number; atraso: number })[]
  nivel: number
  sugestao: Sugestao | null
  trechos: Trecho[]
  diasDeFalta: number
  situacao: Situacao
  solicitacao: number | null
  rascunho: number | null
}

export const parametros = (db: Db) => db.get<Parametros>('SELECT * FROM parametro')!

type Mov = { item_id: number; dia: string; qtd: number; saldo_qtd: number; demanda: number; valor: number }

/** Tudo sobre a reposição de cada item, calculado na hora a partir do livro e das ordens abertas. */
export function analisar({ db, agora }: Contexto): Analise[] {
  const par = parametros(db)
  const hoje = diaDe(agora)
  const inicio = somarDias(hoje, -par.janela_dias)
  const desde = instante(inicio)
  // Estorno de venda desconta a demanda do mesmo dia, porque mora na data do original.
  const movs = Map.groupBy(db.all<Omit<Mov, 'dia'> & { data: string }>(
    `SELECT m.item_id, m.data, p.qtd, p.saldo_qtd, p.valor, COALESCE(o.tipo, m.tipo) IN ('venda', 'consumo') AS demanda
     FROM movimento m JOIN posicao p ON p.movimento_id = m.id LEFT JOIN movimento o ON o.id = m.estorno_de
     WHERE m.data >= ? ORDER BY m.data, COALESCE(m.estorno_de, m.id), m.id`, desde).map((m): Mov => ({ ...m, dia: diaDe(m.data) })), (m) => m.item_id)
  const itens = db.all<Pick<Analise, 'id' | 'sku' | 'nome' | 'unidade' | 'categoria' | 'local' | 'ativo'> & { criado_em: string; abertura: number | null; saldo: number | null; valor: number | null; medio: number | null }>(
    `SELECT i.*, u.saldo_qtd AS saldo, u.saldo_valor AS valor, u.medio,
       (SELECT p.saldo_qtd FROM movimento m JOIN posicao p ON p.movimento_id = m.id WHERE m.item_id = i.id AND m.data < ?
        ORDER BY m.data DESC, COALESCE(m.estorno_de, m.id) DESC, m.id DESC LIMIT 1) AS abertura
     FROM item i LEFT JOIN posicao u ON u.movimento_id = (SELECT m.id FROM movimento m WHERE m.item_id = i.id
        ORDER BY m.data DESC, COALESCE(m.estorno_de, m.id) DESC, m.id DESC LIMIT 1) ORDER BY i.id`, desde)
  const porFornecedor = prazos(db)
  const vinculos = db.all<{ item_id: number; id: number; nome: string; multiplo: number; minimo: number; ciclo: number; pedidoMinimo: number }>(
    'SELECT v.item_id, f.id, f.nome, v.multiplo, v.minimo, f.ciclo_dias AS ciclo, f.pedido_minimo AS pedidoMinimo FROM item_fornecedor v JOIN fornecedor f ON f.id = v.fornecedor_id WHERE v.preferido = 1')
  const abertas = db.all<{ item_id: number; ordemId: number; prevista: string; qtd: number }>(
    `SELECT l.item_id, o.id AS ordemId, o.prevista, l.pendente AS qtd FROM ordem_linha l JOIN ordem o ON o.id = l.ordem_id
     WHERE o.status IN ('enviada', 'parcial') AND l.pendente > 0 ORDER BY o.prevista`)
  const pedidas = db.all<{ item_id: number; id: number }>(
    "SELECT si.item_id, s.id FROM solicitacao_item si JOIN solicitacao s ON s.id = si.solicitacao_id WHERE s.status IN ('aberta', 'cotando')")
  const rascunhos = db.all<{ item_id: number; id: number }>("SELECT oi.item_id, o.id FROM ordem_item oi JOIN ordem o ON o.id = oi.ordem_id WHERE o.status = 'rascunho'")
  const abc = new Map(curvaAbc(itens.filter((i) => i.ativo).map((i) => ({
    id: i.id, valor: Math.max(0, -(movs.get(i.id) ?? []).reduce((s, m) => s + (m.demanda && m.dia < hoje ? m.valor : 0), 0)),
  })), par.corte_a / 100, par.corte_b / 100).map((p) => [p.id, p]))

  return itens.map(({ criado_em, abertura, ...i }) => {
    const meus = movs.get(i.id) ?? []
    const vendas = diasDeVenda(meus, abertura ?? 0, inicio > diaDe(criado_em) ? inicio : diaDe(criado_em), hoje)
    const d = demanda(vendas)
    const v = vinculos.find((x) => x.item_id === i.id)
    const preco = v && precoAtual(db, i.id, v.id)
    const p = v && porFornecedor.get(v.id)!
    const chegadas = abertas.filter((a) => a.item_id === i.id).map((a) => {
      const dia = diasEntre(hoje, a.prevista)
      // Ordem atrasada não tem data nova; supõe-se que chega amanhã e a tela avisa o atraso.
      return { ordemId: a.ordemId, qtd: a.qtd, dia: Math.max(1, dia), atraso: Math.max(0, -dia) }
    })
    const aCaminho = chegadas.reduce((s, c) => s + c.qtd, 0)
    const saldo = i.saldo ?? 0
    const ponto = abc.get(i.id) ?? { id: i.id, valor: 0, fracao: 0, acumulado: 1, classe: 'C' as const }
    const nivel = par[`nivel_${ponto.classe.toLowerCase() as 'a' | 'b' | 'c'}`] / 100
    const sugestao = v && p && preco && i.ativo ? sugerir({ saldo, aCaminho, demanda: d, prazo: p, nivel, ciclo: v.ciclo, multiplo: v.multiplo, minimo: v.minimo }) : null
    const trechos = cobertura(saldo, d.media, chegadas, sugestao?.qtd ? { dia: Math.ceil(p!.media), qtd: sugestao.qtd } : undefined)
    const falta = diasDeFalta(trechos)
    return {
      ...i, saldo, valor: i.valor ?? 0, medio: i.medio ?? 0, abc: ponto, vendas, demanda: d,
      fornecedor: v && p && preco ? { id: v.id, nome: v.nome, multiplo: v.multiplo, minimo: v.minimo, ciclo: v.ciclo, pedidoMinimo: v.pedidoMinimo, preco, prazo: p } : null,
      aCaminho, chegadas, nivel, sugestao, trechos, diasDeFalta: falta,
      situacao: situacao({ porDia: d.media, saldo, aCaminho, ponto: sugestao?.ponto ?? 0, alvo: sugestao?.alvo ?? Infinity, falta, qtd: sugestao?.qtd ?? 0 }),
      solicitacao: pedidas.find((x) => x.item_id === i.id)?.id ?? null,
      rascunho: rascunhos.find((x) => x.item_id === i.id)?.id ?? null,
    }
  })
}

/** Hoje fica fora: o dia ainda não terminou e puxaria a média para baixo. */
function diasDeVenda(movs: Mov[], abertura: number, de: string, hoje: string): DiaDeVenda[] {
  const porDia = Map.groupBy(movs, (m) => m.dia)
  const dias: DiaDeVenda[] = []
  let saldo = abertura
  for (let dia = de; dia < hoje; dia = somarDias(dia, 1)) {
    const doDia = porDia.get(dia) ?? []
    const tinhaEstoque = saldo > 0 || doDia.some((m) => m.saldo_qtd > 0)
    dias.push({ vendido: -doDia.reduce((s, m) => s + (m.demanda ? m.qtd : 0), 0), tinhaEstoque })
    saldo = doDia.at(-1)?.saldo_qtd ?? saldo
  }
  return dias
}
