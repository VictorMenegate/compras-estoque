import { useState } from 'react'
import { conferir } from '../../core/recebimento.ts'
import { diasEntre } from '../../core/tempo.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Campo, Botao, Estado, Nota, Parte, Selo, Topo, Vazio } from '../kit/ui.tsx'
import { CampoDinheiro, CampoInteiro, agir, agoraNoCampo, campoParaInstante, plural, useNome } from '../util.tsx'
import { DIVERGENCIA, type DadosDaOrdem } from './Ordem.tsx'
import { FILTROS, type LinhaOrdem } from './Ordens.tsx'

const parteDoDia = (dia: string, o: Intl.DateTimeFormatOptions) => new Date(`${dia}T12:00:00Z`).toLocaleDateString('pt-BR', { ...o, timeZone: 'UTC' }).replace('.', '')

/** Agenda da doca: o que deve chegar, dia a dia, com o atrasado em cima. */
export function Chegadas() {
  const { dados, ...estado } = useDados<{ hoje: string; ordens: LinhaOrdem[] }>('/api/ordens')
  const abertas = (dados?.ordens ?? []).filter(FILTROS.abertas).sort((a, b) => a.prevista!.localeCompare(b.prevista!) || a.id - b.id)
  const pendencias = (dados?.ordens ?? []).filter(FILTROS.divergencias)
  const atrasadas = abertas.filter((o) => o.prevista! < dados!.hoje)
  const quanto = (dia: string) => { const d = diasEntre(dados!.hoje, dia); return d < 0 ? `${plural(-d, 'dia', 'dias')} de atraso` : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias` }
  return (
    <div className="pagina">
      <Topo titulo="Chegadas" sub={dados && <>{plural(abertas.length, 'ordem', 'ordens')} a caminho{atrasadas.length > 0 && <>, <b className="tom-ruim">{plural(atrasadas.length, 'atrasada', 'atrasadas')}</b></>}</>} />
      <Estado {...estado}><div className="doca">
        <ol className="agenda">
          {!abertas.length && <li><Vazio>Nada a caminho</Vazio></li>}
          {[...Map.groupBy(abertas, (o) => o.prevista!)].map(([dia, ordens]) => (
            <li key={dia} data-atrasada={dia < dados!.hoje}>
              <time dateTime={dia}><strong>{parteDoDia(dia, { day: '2-digit' })}</strong><span>{parteDoDia(dia, { month: 'short' })}, {parteDoDia(dia, { weekday: 'short' })}</span><b>{quanto(dia)}</b></time>
              <div>{ordens.map((o) => (
                <article key={o.id}>
                  <div><h3>{o.fornecedor}</h3><p className="mudo"><a href={`#/ordens/${o.id}`}>Ordem {o.id}</a>, {plural(o.itens, 'item', 'itens')}, {dinheiro(o.total + o.frete)}</p></div>
                  <span className="entrou"><i><i style={{ width: `${Math.min(100, (o.recebida / o.pedido) * 100)}%` }} /></i><small>{numero(o.recebida)} de {numero(o.pedido)}</small></span>
                  <a className="btn btn-primario" href={`#/receber/${o.id}`}>Receber</a>
                </article>
              ))}</div>
            </li>
          ))}
        </ol>
        <Parte titulo="Divergências por resolver" className="pendencias">
          {pendencias.length ? <ul className="rol">{pendencias.map((o) => <li key={o.id}><a href={`#/ordens/${o.id}`}>Ordem {o.id}<small className="mudo">{o.fornecedor}</small></a><b className="tom-ruim">{o.divergencias}</b></li>)}</ul> : <p className="mudo">Nenhuma</p>}
        </Parte>
      </div></Estado>
    </div>
  )
}

export function Conferencia({ id }: { id: string }) {
  const { dados: o, ...estado } = useDados<DadosDaOrdem>(`/api/ordens/${id}`)
  if (!o) return <div className="pagina"><Topo titulo={`Receber a ordem ${id}`} /><Estado {...estado}>{null}</Estado></div>
  if (o.status !== 'enviada' && o.status !== 'parcial') return <div className="pagina"><Topo titulo={`Ordem ${o.id}`} /><Vazio>Esta ordem não está a caminho. <a href={`#/ordens/${o.id}`}>Ver a ordem</a></Vazio></div>
  return <Formulario o={o} />
}

function Formulario({ o }: { o: DadosDaOrdem }) {
  const [nome, setNome] = useNome()
  const [nota, setNota] = useState('')
  const [data, setData] = useState(agoraNoCampo)
  const [frete, setFrete] = useState<number | null>(0)
  const [linhas, setLinhas] = useState(() => o.itens.filter((i) => i.pendente > 0).map((i) => ({
    ordemItemId: i.id, pendente: i.pendente, precoOrdem: i.preco, qtdNota: i.pendente as number | null, qtdContada: null as number | null, qtdAvariada: 0 as number | null, precoNota: i.preco as number | null, aceitarSobra: false,
  })))
  const trocar = (id: number, x: object) => setLinhas((l) => l.map((i) => i.ordemItemId === id ? { ...i, ...x } : i))
  const contadas = linhas.filter((l) => l.qtdContada !== null).length
  const completas = linhas.every((l) => l.qtdNota !== null && l.qtdContada !== null && l.qtdAvariada !== null && l.precoNota)
  let resultado: ReturnType<typeof conferir> | undefined
  let erro = ''
  if (completas) try { resultado = conferir(linhas as Parameters<typeof conferir>[0], frete ?? 0) } catch (e) { erro = (e as Error).message }
  const lancar = async () => {
    if (await agir(() => api(`/api/ordens/${o.id}/recebimentos`, 'POST', {
      nota, conferente: nome, frete, recebidoEm: campoParaInstante(data), linhas: linhas.map(({ pendente: _, precoOrdem: __, ...l }) => l),
    }), 'Recebimento lançado')) ir(`/ordens/${o.id}`)
  }
  return (
    <div className="com-nota">
      <div className="pagina">
        <Topo titulo={`Receber a ordem ${o.id}`} sub={<>{o.fornecedor}, <a href={`#/ordens/${o.id}`}>ver a ordem</a></>} />
        <ul className="conferencia">{linhas.map((l) => {
          const i = o.itens.find((x) => x.id === l.ordemItemId)!
          const avisos = resultado?.divergencias.filter((d) => d.ordemItemId === l.ordemItemId) ?? []
          return (
            <li key={l.ordemItemId}>
              <header><h3>{i.nome}</h3><p className="mudo">faltam {numero(l.pendente)} {i.unidade}</p></header>
              <Campo rotulo="Contado">{(x) => <CampoInteiro id={x} className="grande" valor={l.qtdContada} aoMudar={(qtdContada) => trocar(l.ordemItemId, { qtdContada })} />}</Campo>
              <Campo rotulo="Avariado">{(x) => <CampoInteiro id={x} valor={l.qtdAvariada} aoMudar={(qtdAvariada) => trocar(l.ordemItemId, { qtdAvariada })} />}</Campo>
              <Campo rotulo="Na nota">{(x) => <CampoInteiro id={x} valor={l.qtdNota} aoMudar={(qtdNota) => trocar(l.ordemItemId, { qtdNota })} />}</Campo>
              <Campo rotulo="Preço da nota">{(x) => <CampoDinheiro id={x} valor={l.precoNota} aoMudar={(precoNota) => trocar(l.ordemItemId, { precoNota })} />}</Campo>
              {avisos.length > 0 && <div className="linha-flex achados">{avisos.map((d) => <Selo key={d.tipo} tom="ruim">{DIVERGENCIA[d.tipo]} {d.tipo === 'preco' ? dinheiro(d.valor) : d.qtd}</Selo>)}
                {avisos.some((d) => d.tipo === 'sobra') && <label className="linha-flex"><input type="checkbox" checked={l.aceitarSobra} onChange={(e) => trocar(l.ordemItemId, { aceitarSobra: e.target.checked })} />Aceitar a sobra</label>}</div>}
            </li>
          )
        })}</ul>
      </div>
      <Nota solta titulo="Nota do fornecedor" total={resultado ? dinheiro(resultado.entradas.reduce((s, e) => s + e.custo, 0)) : `${contadas} de ${linhas.length}`}
        resumo={resultado ? `${plural(resultado.entradas.reduce((s, e) => s + e.qtd, 0), 'unidade entra', 'unidades entram')}, com frete` : 'itens contados'}
        acoes={<Botao tipo="primario" disabled={!resultado || !nota.trim() || !nome.trim() || !data || frete === null} onClick={lancar}>Lançar no estoque</Botao>}>
        <div className="grade">
          <Campo rotulo="Número da nota">{(x) => <input id={x} value={nota} onChange={(e) => setNota(e.target.value)} />}</Campo>
          <Campo rotulo="Chegou em">{(x) => <input id={x} type="datetime-local" value={data} max={agoraNoCampo()} onChange={(e) => setData(e.target.value)} />}</Campo>
          <Campo rotulo="Frete">{(x) => <CampoDinheiro id={x} valor={frete} aoMudar={setFrete} />}</Campo>
          <Campo rotulo="Quem conferiu">{(x) => <input id={x} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
          {erro && <p className="tom-ruim" role="alert">{erro}</p>}
        </div>
      </Nota>
    </div>
  )
}
