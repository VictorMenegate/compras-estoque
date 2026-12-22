import { useEffect, useState } from 'react'
import type { TipoMovimento } from '../../core/livro.ts'
import { diaDe } from '../../core/tempo.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { Linhas } from '../kit/graficos.tsx'
import { Botao, Campo, Cartao, Dialogo, Estado, Numeros, Selo, Tabela, Topo } from '../kit/ui.tsx'
import { Conta, Eixo, Legenda, Regua, type Resumida } from '../regua.tsx'
import { CampoDinheiro, CampoInteiro, Classe, SeloSituacao, TIPOS, agir, agoraNoCampo, campoParaInstante, decimal, diaCurto, plural, quando, useNome } from '../util.tsx'
import { EditarItem } from './Estoque.tsx'
import { Estornar } from './Ordem.tsx'

interface Vinculo { fornecedor_id: number; nome: string; multiplo: number; minimo: number; preferido: number; preco: number }
interface Dados extends Resumida {
  hoje: string; serie: { dia: string; medio: number | null; saldo: number }[]; fornecedores: Vinculo[]
  precos: { data: string; preco: number; origem: string; fornecedor_id: number; nome: string }[]
}
interface LinhaLivro {
  id: number; data: string; tipo: TipoMovimento; contado: number | null; documento: string; autor: string; criado_em: string; estorno_de: number | null; estornado_por: number | null
  qtd: number; valor: number; saldo_qtd: number; saldo_valor: number; medio: number
}

export function Item({ id }: { id: string }) {
  const { dados: i, recarregar, ...estado } = useDados<Dados>(`/api/itens/${id}`)
  const [pagina, setPagina] = useState(0)
  const livro = useDados<{ total: number; linhas: LinhaLivro[] }>(`/api/itens/${id}/livro?pagina=${pagina}`)
  const [dialogo, setDialogo] = useState<'lancar' | 'editar' | 'fornecedores' | null>(null)
  const [estornando, setEstornando] = useState<LinhaLivro | null>(null)
  if (!i) return <><Topo titulo="Item" /><Estado {...estado}>{null}</Estado></>
  const feito = () => { setDialogo(null); setEstornando(null); void recarregar(); void livro.recarregar() }
  const paginas = Math.ceil((livro.dados?.total ?? 0) / 20)
  const compradoDe = i.fornecedores.map((f) => ({ nome: f.nome, valores: i.serie.map(({ dia }) => i.precos.filter((p) => p.fornecedor_id === f.fornecedor_id && diaDe(p.data) <= dia).at(-1)?.preco ?? null) }))
  const dias = i.serie.map((s) => diaCurto(s.dia))

  return (
    <>
      <Topo titulo={i.nome} sub={<span className="linha-flex"><Classe de={i.abc.classe} />{i.sku}, {i.categoria}{i.local && `, ${i.local}`}{i.ativo ? <SeloSituacao de={i.situacao} saldo={i.saldo} /> : <Selo>Inativo</Selo>}</span>}>
        <Botao onClick={() => setDialogo('editar')}>Editar</Botao><Botao onClick={() => setDialogo('fornecedores')}>Fornecedores</Botao><Botao tipo="primario" onClick={() => setDialogo('lancar')}>Lançar</Botao>
      </Topo>
      <Numeros itens={[
        { rotulo: 'Saldo', valor: `${numero(i.saldo)} ${i.unidade}`, nota: i.aCaminho > 0 ? `${numero(i.aCaminho)} a caminho` : undefined },
        { rotulo: 'Custo médio', valor: dinheiro(i.medio) },
        { rotulo: 'Valor em estoque', valor: dinheiro(i.valor) },
        { rotulo: 'Cobertura', valor: i.demanda.media ? plural(Math.floor(i.saldo / i.demanda.media), 'dia', 'dias') : 'Sem venda', nota: i.demanda.media ? `${decimal(i.demanda.media)} por dia` : undefined },
      ]} />
      <Cartao titulo="Cobertura" acao={<Legenda />}>
        <div className="cobertura-item"><Eixo hoje={i.hoje} /><Regua alta trechos={i.trechos} hoje={i.hoje} /></div>
        <Conta item={i} />
      </Cartao>
      <div className="grade g2">
        <Cartao titulo="Saldo, 90 dias"><Linhas area rotulos={dias} formato={(n) => numero(n)} series={[{ nome: 'Saldo', valores: i.serie.map((s) => s.saldo) }, ...(i.sugestao ? [{ nome: 'Ponto de pedido', cor: 'var(--mudo)', tracejada: true, valores: dias.map(() => i.sugestao!.ponto) }] : [])]} /></Cartao>
        <Cartao titulo="Preço por fornecedor"><Linhas semZero rotulos={dias} formato={dinheiro} series={[...compradoDe, { nome: 'Custo médio', cor: 'var(--mudo)', tracejada: true, valores: i.serie.map((s) => s.medio) }]} /></Cartao>
      </div>
      <Cartao titulo="Livro de estoque" acao={paginas > 1 && <span className="linha-flex"><Botao pequeno disabled={pagina === 0} aria-label="Mais recentes" onClick={() => setPagina(pagina - 1)}>‹</Botao><small className="mudo">{pagina + 1} de {paginas}</small><Botao pequeno disabled={pagina + 1 >= paginas} aria-label="Mais antigos" onClick={() => setPagina(pagina + 1)}>›</Botao></span>}>
        <Estado {...livro}><Tabela linhas={livro.dados?.linhas ?? []} chave={(l) => l.id} vazio="Nenhum lançamento" colunas={[
          { titulo: 'Data', ver: (l) => <>{quando(l.data)}{diaDe(l.criado_em) !== diaDe(l.data) && <small title={`Lançado em ${quando(l.criado_em)}`}>lançado {quando(l.criado_em)}</small>}</> },
          { titulo: 'Lançamento', ver: (l) => <><span className={l.estornado_por ? 'riscado' : ''}>{TIPOS[l.tipo]}{l.contado !== null && `: ${numero(l.contado)}`}</span><small>{[l.documento, l.autor].filter(Boolean).join(', ')}</small></> },
          { titulo: 'Quantidade', num: true, ver: (l) => <b className={l.qtd > 0 ? 'tom-bom' : ''}>{l.qtd > 0 ? '+' : ''}{numero(l.qtd)}</b> },
          { titulo: 'Valor', num: true, ver: (l) => dinheiro(l.valor) },
          { titulo: 'Saldo', num: true, ver: (l) => numero(l.saldo_qtd) },
          { titulo: 'Custo médio', num: true, ver: (l) => dinheiro(l.medio) },
          { titulo: '', ver: (l) => !l.estornado_por && !['compra', 'contagem', 'estorno'].includes(l.tipo) && <Botao pequeno tipo="fantasma" onClick={() => setEstornando(l)}>Estornar</Botao> },
        ]} /></Estado>
      </Cartao>
      {dialogo === 'lancar' && <Lancar item={i} aoFechar={() => setDialogo(null)} aoGravar={feito} />}
      {dialogo === 'editar' && <EditarItem item={i} aoFechar={() => setDialogo(null)} aoGravar={feito} />}
      {dialogo === 'fornecedores' && <Vinculos item={i} aoFechar={() => setDialogo(null)} aoGravar={feito} />}
      {estornando && <Estornar titulo={`Estornar ${TIPOS[estornando.tipo].toLowerCase()} de ${numero(Math.abs(estornando.qtd))}`} aoFechar={() => setEstornando(null)} aoConfirmar={async (autor) => {
        if (await agir(() => api(`/api/movimentos/${estornando.id}/estorno`, 'POST', { autor }), 'Lançamento estornado')) feito()
      }} />}
    </>
  )
}

interface Previa { antes: { qtd: number; medio: number }; depois: { qtd: number; medio: number }; recalculados: number }
function Lancar({ item, aoFechar, aoGravar }: { item: Resumida; aoFechar: () => void; aoGravar: () => void }) {
  const [nome, setNome] = useNome()
  const [tipo, setTipo] = useState('venda')
  const [qtd, setQtd] = useState<number | null>(1)
  const [custo, setCusto] = useState<number | null>(null)
  const [data, setData] = useState(agoraNoCampo)
  const [documento, setDocumento] = useState('')
  const [previa, setPrevia] = useState<{ dados?: Previa; erro?: string }>({})
  const pronto = !!qtd && qtd > 0 && data !== ''
  const corpo = JSON.stringify({ tipo, qtd, data: data && campoParaInstante(data), custo: tipo === 'entrada' ? custo : null, documento, autor: nome.trim() || 'Prévia' })
  useEffect(() => {
    let vale = true
    if (!pronto) { setPrevia({}); return }
    api<Previa>(`/api/itens/${item.id}/previa`, 'POST', JSON.parse(corpo)).then((dados) => vale && setPrevia({ dados }), (e: Error) => vale && setPrevia({ erro: e.message }))
    return () => { vale = false }
  }, [corpo, pronto, item.id])
  const p = previa.dados
  return (
    <Dialogo titulo={`Lançar, ${item.nome}`} aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!pronto || !nome.trim() || !p} onClick={async () => {
      if (await agir(() => api(`/api/itens/${item.id}/movimentos`, 'POST', JSON.parse(corpo)), 'Lançamento gravado')) aoGravar()
    }}>Lançar</Botao>}>
      <div className="grade g2">
        <Campo rotulo="Tipo">{(id) => <select id={id} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="venda">Venda</option><option value="consumo">Consumo</option><option value="perda">Perda</option><option value="entrada">Entrada</option></select>}</Campo>
        <Campo rotulo="Quantidade">{(id) => <CampoInteiro id={id} min={1} valor={qtd} aoMudar={setQtd} />}</Campo>
        <Campo rotulo="Data">{(id) => <input id={id} type="datetime-local" max={agoraNoCampo()} value={data} onChange={(e) => setData(e.target.value)} />}</Campo>
        {tipo === 'entrada' && <Campo rotulo="Custo total" dica="Vazio usa o custo médio">{(id) => <CampoDinheiro id={id} valor={custo} aoMudar={setCusto} />}</Campo>}
        <Campo rotulo="Documento">{(id) => <input id={id} value={documento} onChange={(e) => setDocumento(e.target.value)} />}</Campo>
        <Campo rotulo="Seu nome">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
      </div>
      {previa.erro && <p className="tom-ruim" role="alert">{previa.erro}</p>}
      {p && <dl className="previa">
        <div><dt>Saldo</dt><dd>{numero(p.antes.qtd)} <span>para</span> {numero(p.depois.qtd)}</dd></div>
        <div><dt>Custo médio</dt><dd>{dinheiro(p.antes.medio)} <span>para</span> {dinheiro(p.depois.medio)}</dd></div>
        {p.recalculados > 0 && <div><dt>Data retroativa</dt><dd>{plural(p.recalculados, 'lançamento recalculado', 'lançamentos recalculados')}</dd></div>}
      </dl>}
    </Dialogo>
  )
}

function Vinculos({ item, aoFechar, aoGravar }: { item: Dados; aoFechar: () => void; aoGravar: () => void }) {
  const { dados: todos } = useDados<{ id: number; nome: string }[]>('/api/fornecedores')
  const [linhas, setLinhas] = useState(() => item.fornecedores.map((f) => ({ fornecedorId: f.fornecedor_id, nome: f.nome, multiplo: f.multiplo as number | null, minimo: f.minimo as number | null, preco: f.preco as number | null, preferido: !!f.preferido })))
  const trocar = (id: number, x: object) => setLinhas((l) => l.map((i) => i.fornecedorId === id ? { ...i, ...x } : i))
  const livres = todos?.filter((f) => !linhas.some((l) => l.fornecedorId === f.id)) ?? []
  const valido = linhas.every((l) => l.multiplo && l.minimo && l.preco) && (!linhas.length || linhas.some((l) => l.preferido))
  return (
    <Dialogo largo titulo={`Fornecedores de ${item.nome}`} aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!valido} onClick={async () => {
      if (await agir(() => api(`/api/itens/${item.id}/fornecedores`, 'PUT', linhas.map(({ nome: _, ...l }) => l)), 'Fornecedores gravados')) aoGravar()
    }}>Gravar</Botao>}>
      {linhas.length > 0 && <div className="rolagem"><table className="conferencia"><thead><tr><th>Preferido</th><th>Fornecedor</th><th>Caixa</th><th>Mínimo</th><th>Preço</th><th /></tr></thead><tbody>{linhas.map((l) => (
        <tr key={l.fornecedorId}>
          <td><input type="radio" name="preferido" aria-label={`Preferir ${l.nome}`} checked={l.preferido} onChange={() => setLinhas((t) => t.map((x) => ({ ...x, preferido: x.fornecedorId === l.fornecedorId })))} /></td>
          <td>{l.nome}</td>
          <td><CampoInteiro rotulo={`Caixa de ${l.nome}`} min={1} valor={l.multiplo} aoMudar={(multiplo) => trocar(l.fornecedorId, { multiplo })} /></td>
          <td><CampoInteiro rotulo={`Mínimo de ${l.nome}`} min={1} valor={l.minimo} aoMudar={(minimo) => trocar(l.fornecedorId, { minimo })} /></td>
          <td><CampoDinheiro rotulo={`Preço de ${l.nome}`} valor={l.preco} aoMudar={(preco) => trocar(l.fornecedorId, { preco })} /></td>
          <td><Botao pequeno tipo="fantasma" aria-label={`Tirar ${l.nome}`} onClick={() => setLinhas((t) => t.filter((x) => x.fornecedorId !== l.fornecedorId))}>×</Botao></td>
        </tr>))}</tbody></table></div>}
      {livres.length > 0 && <Campo rotulo="Adicionar fornecedor">{(id) => <select id={id} value="" onChange={(e) => { const f = livres.find((x) => x.id === Number(e.target.value))!; setLinhas((t) => [...t, { fornecedorId: f.id, nome: f.nome, multiplo: 1, minimo: 1, preco: null, preferido: !t.length }]) }}>
        <option value="" disabled>Escolher</option>{livres.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>}</Campo>}
    </Dialogo>
  )
}
