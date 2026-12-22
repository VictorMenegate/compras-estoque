import type { Db } from './db.ts'
import { diaDe, instante, somarDias } from '../core/tempo.ts'
import { abrirCotacao, criarOrdens, criarSolicitacao, enviarOrdem, precoAtual, receber, registrarPreco, resolverDivergencia, responderCotacao, type Recebimento } from './compras.ts'
import { criarContagem, fecharContagem, registrarContado } from './contagem.ts'
import { estornar, lancar } from './livro.ts'

const FORNECEDORES = [
  // nome, cnpj, e-mail, prazo, ciclo, pedido mínimo
  ['Torrefação Serra Alta', '11.222.333/0001-81', 'pedidos@serra-alta.example.com', 7, 14, 80_000],
  ['Papéis Aurora', '11.222.333/0002-62', 'vendas@aurora.example.com', 12, 30, 60_000],
  ['Importadora Lume', '11.222.333/0003-43', 'comercial@lume.example.com', 24, 30, 250_000],
  ['Cerâmica Ribeira', '11.222.333/0004-24', 'atelie@ribeira.example.com', 16, 30, 90_000],
  ['Distribuidora Nova Praça', '11.222.333/0005-05', 'pedidos@nova-praca.example.com', 4, 14, 30_000],
] as const

// sku, nome, unidade, categoria, local, venda por dia, custo, fornecedor, caixa, mínimo, alternativas
type Modelo = [string, string, string, string, string, number, number, number, number, number, number[]]
const ITENS: Modelo[] = [
  ['CAF-001', 'Café Serra Alta em grãos 1 kg', 'pct', 'Cafés', 'A-01', 5.2, 5890, 1, 6, 12, [5]],
  ['CAF-002', 'Café Serra Alta em grãos 250 g', 'pct', 'Cafés', 'A-01', 8.4, 1690, 1, 12, 24, [5]],
  ['CAF-003', 'Café Chapada moído 500 g', 'pct', 'Cafés', 'A-02', 4.1, 2780, 1, 10, 20, [5]],
  ['CAF-004', 'Café descafeinado 250 g', 'pct', 'Cafés', 'A-02', 1.1, 2190, 1, 6, 6, [5]],
  ['CAF-005', 'Cápsulas intensas, 10 un.', 'cx', 'Cafés', 'A-03', 6.3, 1350, 5, 20, 20, [1]],
  ['CHA-001', 'Chá de hibisco 100 g', 'pct', 'Chás', 'A-04', 1.4, 1120, 5, 6, 12, [1]],
  ['CHA-002', 'Chá preto 100 g', 'pct', 'Chás', 'A-04', 0.8, 1240, 5, 6, 12, []],
  ['FIL-001', 'Filtro de papel nº 103, 30 un.', 'cx', 'Preparo', 'B-01', 9.6, 520, 2, 48, 96, [5]],
  ['FIL-002', 'Filtro cônico V60, 100 un.', 'cx', 'Preparo', 'B-01', 3.2, 2150, 2, 12, 24, [3, 5]],
  ['FIL-003', 'Filtro de pano reutilizável', 'un', 'Preparo', 'B-02', 0.6, 890, 2, 10, 10, []],
  ['COP-001', 'Copo térmico de papel 240 ml, 50 un.', 'pct', 'Descartáveis', 'B-03', 4.8, 1580, 2, 20, 40, [5]],
  ['COP-002', 'Tampa para copo 240 ml, 50 un.', 'pct', 'Descartáveis', 'B-03', 4.5, 690, 2, 20, 40, [5]],
  ['MOE-001', 'Moedor manual de aço', 'un', 'Equipamentos', 'C-01', 0.9, 11900, 3, 4, 4, []],
  ['MOE-002', 'Moedor elétrico compacto', 'un', 'Equipamentos', 'C-01', 0.5, 23800, 3, 2, 2, []],
  ['PRE-001', 'Prensa francesa 600 ml', 'un', 'Equipamentos', 'C-02', 1.6, 6450, 3, 6, 6, [5]],
  ['CHL-001', 'Chaleira bico de ganso 1 l', 'un', 'Equipamentos', 'C-02', 0.7, 14300, 3, 4, 4, [5]],
  ['BAL-001', 'Balança com cronômetro', 'un', 'Equipamentos', 'C-03', 0.8, 8700, 3, 5, 5, []],
  ['JAR-001', 'Jarra de vidro 600 ml', 'un', 'Preparo', 'C-03', 1.2, 4280, 3, 6, 6, [4]],
  ['SUP-001', 'Suporte cônico de cerâmica', 'un', 'Preparo', 'D-01', 1.3, 5600, 4, 4, 8, [3]],
  ['XIC-001', 'Xícara de espresso 70 ml, par', 'par', 'Louças', 'D-01', 1.9, 3850, 4, 6, 12, []],
  ['XIC-002', 'Xícara de cappuccino 180 ml', 'un', 'Louças', 'D-02', 2.4, 2690, 4, 12, 12, []],
  ['CAN-001', 'Caneca esmaltada 350 ml', 'un', 'Louças', 'D-02', 1.5, 2340, 4, 12, 12, [5]],
  ['LIM-001', 'Limpador de máquina 500 g', 'un', 'Limpeza', 'E-01', 0.9, 3170, 5, 6, 6, []],
  ['ESC-001', 'Escova para moedor', 'un', 'Limpeza', 'E-01', 0.35, 1280, 5, 10, 10, [3]],
]
const PESSOAS = ['Helena Prado', 'Ivo Campos', 'Marta Nogueira'] as const

function sorteio(semente: number) {
  let a = semente
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

const DIAS = 150
/** Últimos dias sem ninguém comprar: é deles que sai a lista de hoje. */
const SEM_COMPRA = 9

/** Dados fictícios. Só entra com o banco vazio. Simula a loja dia a dia pelas mesmas regras da API. */
export function semear(db: Db, agora = new Date()) {
  if (db.get('SELECT 1 FROM fornecedor LIMIT 1')) return
  const acaso = sorteio(10)
  const poisson = (media: number) => {
    const limite = Math.exp(-media)
    let k = 0
    for (let p = acaso(); p > limite; p *= acaso()) k++
    return k
  }
  const hoje = diaDe(agora)
  const inicio = somarDias(hoje, -DIAS)
  const em = (dia: string, hora: string) => ({ db, agora: new Date(instante(dia, hora)) })

  db.tx(() => {
    FORNECEDORES.forEach(([nome, cnpj, email, prazo, ciclo, minimo], i) =>
      db.run('INSERT INTO fornecedor (nome, cnpj, email, telefone, prazo_dias, ciclo_dias, pedido_minimo) VALUES (?,?,?,?,?,?,?)', nome, cnpj, email, `(11) 90000-001${i + 1}`, prazo, ciclo, minimo))
    ITENS.forEach(([sku, nome, un, categoria, local, porDia, custo, forn, caixa, minimo, outros], i) => {
      const id = i + 1
      db.run('INSERT INTO item (sku, nome, unidade, categoria, local, criado_em) VALUES (?,?,?,?,?,?)', sku, nome, un, categoria, local, instante(inicio, '08:00'))
      for (const f of [forn, ...outros]) {
        db.run('INSERT INTO item_fornecedor (item_id, fornecedor_id, multiplo, minimo, preferido) VALUES (?,?,?,?,?)', id, f, f === forn ? caixa : Math.ceil(caixa / 2), minimo, Number(f === forn))
        const base = f === forn ? custo : Math.round(custo * (1.03 + acaso() * 0.12))
        registrarPreco(db, id, f, base, instante(inicio, '08:00'), 'cadastro')
        if (f !== forn) for (const [atras, fator] of [[95, 1.02], [38, 1.05]] as const) registrarPreco(db, id, f, Math.round(base * fator), instante(somarDias(hoje, -atras), '09:00'), 'cotacao')
      }
      const qtd = Math.ceil((porDia * (FORNECEDORES[forn - 1]![3] + 22)) / caixa) * caixa
      lancar(em(inicio, '08:30'), { itemId: id, tipo: 'inicial', data: instante(inicio, '08:30'), qtd, custo: qtd * custo, documento: 'Implantação', autor: PESSOAS[0] })
    })

    const saldo = (id: number) => db.get<{ n: number }>('SELECT p.saldo_qtd AS n FROM movimento m JOIN posicao p ON p.movimento_id = m.id WHERE m.item_id = ? ORDER BY m.data DESC, m.id DESC LIMIT 1', id)!.n
    const emTransito: { ordemId: number; chega: string; vez: number }[] = []
    const caminho = ITENS.map(() => 0)
    let nota = 4100
    let recebidas = 0

    const entregar = (dia: string, e: (typeof emTransito)[number]) => {
      const linhas = db.all<{ id: number; item_id: number; preco: number; pendente: number; multiplo: number }>(
        `SELECT l.id, l.item_id, l.preco, l.pendente, v.multiplo FROM ordem_linha l JOIN ordem o ON o.id = l.ordem_id
         JOIN item_fornecedor v ON v.item_id = l.item_id AND v.fornecedor_id = o.fornecedor_id WHERE l.ordem_id = ? AND l.pendente > 0`, e.ordemId)
      if (!linhas.length) return
      recebidas++
      const parcial = e.vez === 1 && recebidas % 6 === 0
      const r: Recebimento = {
        nota: String(++nota), recebidoEm: instante(dia, '10:15'), conferente: PESSOAS[1], frete: 2500 + Math.round(acaso() * 40) * 100,
        linhas: linhas.map((l, i) => {
          const vem = parcial && i === 0 ? Math.floor(l.pendente / l.multiplo / 2) * l.multiplo : l.pendente
          const alta = acaso() < 0.09 ? 1.03 : 1
          return { ordemItemId: l.id, qtdNota: vem, qtdContada: vem, qtdAvariada: 0, precoNota: Math.round(l.preco * alta), aceitarSobra: false }
        }),
      }
      const alvo = r.linhas.find((l) => l.qtdNota > 6)
      if (alvo && recebidas % 5 === 2) alvo.qtdAvariada = 2
      if (alvo && recebidas % 7 === 3) alvo.qtdContada -= 3
      const { id } = receber(em(dia, '10:15'), e.ordemId, r)
      for (const l of linhas) caminho[l.item_id - 1]! -= db.get<{ n: number }>('SELECT qtd_entrada AS n FROM recebimento_item WHERE recebimento_id = ? AND ordem_item_id = ?', id, l.id)!.n
      // As divergências recentes ficam em aberto para alguém resolver.
      if (dia < somarDias(hoje, -20)) {
        for (const d of db.all<{ id: number; tipo: string }>('SELECT id, tipo FROM divergencia WHERE recebimento_id = ? AND resolucao IS NULL', id)) {
          resolverDivergencia(em(dia, '16:00'), d.id, d.tipo === 'preco' ? 'aceita' : 'credito')
        }
      }
      if (parcial) emTransito.push({ ...e, vez: 2, chega: somarDias(dia, 5) })
    }

    for (let n = 1; n < DIAS; n++) {
      const dia = somarDias(inicio, n)
      for (const e of emTransito.filter((x) => x.chega === dia)) entregar(dia, e)
      if (n < DIAS - SEM_COMPRA) {
        const f = n % 7
        const comprar = ITENS.flatMap((m, i) => {
          const [, , , , , porDia, , forn, caixa, minimo] = m
          if (forn - 1 !== f) return []
          const [, , , prazo, ciclo] = FORNECEDORES[forn - 1]!
          const posicao = saldo(i + 1) + caminho[i]!
          // Dois itens ficam esquecidos por um tempo e zeram, para a média ter buraco de verdade a ignorar.
          const esquecido = (i === 8 && n > 60 && n < 96) || (i === 20 && n > 95 && n < 128)
          if (esquecido || posicao > porDia * (prazo * 1.25 + 7)) return []
          const qtd = Math.max(minimo, Math.ceil((porDia * (prazo * 1.25 + 7 + ciclo) - posicao) / caixa) * caixa)
          return [{ itemId: i + 1, fornecedorId: forn, qtd: Math.ceil(qtd / caixa) * caixa }]
        })
        if (comprar.length) {
          const [ordemId] = criarOrdens(em(dia, '11:00'), comprar)
          enviarOrdem(em(dia, '11:20'), ordemId!)
          for (const c of comprar) caminho[c.itemId - 1]! += c.qtd
          const prazo = FORNECEDORES[f]![3]
          emTransito.push({ ordemId: ordemId!, vez: 1, chega: somarDias(dia, Math.max(1, Math.round(prazo * (0.85 + acaso() * 0.4)))) })
        }
      }
      ITENS.forEach(([, , , , , porDia], i) => {
        const itemId = i + 1
        const ritmo = [0.5, 0.9, 0.95, 1, 1.1, 1.3, 1.25][n % 7]! * (0.92 + (0.16 * n) / DIAS)
        const qtd = Math.min(saldo(itemId), poisson(porDia * ritmo))
        if (qtd) lancar(em(dia, '19:00'), { itemId, tipo: 'venda', data: instante(dia, '19:00'), qtd: -qtd, documento: `Vendas ${dia.slice(8)}/${dia.slice(5, 7)}`, autor: 'Caixa' })
      })
      if (n === 70 || n === DIAS - 33) {
        const itens = ITENS.flatMap((m, i) => (n === 70 ? m[4].startsWith('A') : m[4].startsWith('D') || m[4].startsWith('E')) ? [i + 1] : [])
        const c = em(dia, '20:00')
        const id = criarContagem(c, n === 70 ? 'Corredor A' : 'Corredores D e E', PESSOAS[2], itens)
        itens.forEach((i, k) => registrarContado(c, id, i, Math.max(0, saldo(i) - (k === 1 ? 2 : k === 4 ? -1 : 0))))
        fecharContagem(em(dia, '20:40'), id)
      }
    }

    const ontem = somarDias(hoje, -1)
    const c = em(ontem, '19:30')
    // Um engano corrigido: a venda errada e o estorno continuam no livro.
    const errada = lancar(c, { itemId: 1, tipo: 'venda', data: instante(ontem, '15:10'), qtd: -1, documento: 'Balcão', autor: PESSOAS[0] })
    estornar(c, errada.id, PESSOAS[0])
    lancar(c, { itemId: 3, tipo: 'consumo', data: instante(ontem, '16:00'), qtd: -1, documento: 'Degustação', autor: PESSOAS[0] })
    if (saldo(20) > 1) lancar(c, { itemId: 20, tipo: 'perda', data: instante(ontem, '16:20'), qtd: -1, documento: 'Quebra na loja', autor: PESSOAS[1] })

    const s1 = criarSolicitacao(c, PESSOAS[0], 'Reforço para o começo do mês', [{ itemId: 9, qtd: 66 }, { itemId: 11, qtd: 160 }, { itemId: 12, qtd: 160 }, { itemId: 15, qtd: 12 }, { itemId: 16, qtd: 8 }])
    const q = abrirCotacao(c, s1, [2, 3, 5])
    const cotar = (f: number, itens: [number, number][], prazo: number, frete: number) =>
      responderCotacao(c, q, f, { prazo, frete, precos: itens.map(([itemId, fator]) => ({ itemId, preco: Math.round(precoAtual(db, itemId, f)! * fator) })) })
    cotar(2, [[9, 0.98], [11, 0.97], [12, 1]], 11, 8900)
    cotar(3, [[9, 0.98], [15, 1], [16, 0.97]], 22, 24000)
    cotar(5, [[9, 1.01], [11, 0.95], [12, 0.88], [15, 0.99], [16, 1.02]], 4, 4500)
    criarSolicitacao(c, PESSOAS[2], 'Vitrine de chás', [{ itemId: 6, qtd: 24 }, { itemId: 22, qtd: 24 }])

    const corredor = criarContagem(em(ontem, '20:00'), 'Corredor B', PESSOAS[2], [8, 9, 10, 11, 12])
    registrarContado(em(ontem, '20:05'), corredor, 8, saldo(8))
    registrarContado(em(ontem, '20:09'), corredor, 9, Math.max(0, saldo(9) - 1))
    registrarContado(em(ontem, '20:12'), corredor, 10, saldo(10) + 2)
  })
}
