import { useState } from 'react'
import { avaliar, type Escolha, type Oferta, type Plano } from '../../core/cotacao.ts'
import { ajustarLote } from '../../core/reposicao.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { Botao, Campo, Dialogo, Estado, Nota, Topo } from '../kit/ui.tsx'
import { CampoDinheiro, CampoInteiro, Status, agir, plural, quando } from '../util.tsx'

interface Convidado { id: number; nome: string; pedido_minimo: number; prazo_cadastro: number; status: string; prazo_dias: number | null; frete: number }
interface Dados {
  id: number; status: string; solicitante: string; observacao: string; criada_em: string
  itens: { id: number; nome: string; sku: string; unidade: string; qtd: number }[]
  fornecedores: Convidado[]; ofertas: Oferta[]; vendem: { item_id: number; fornecedor_id: number; multiplo: number; minimo: number }[]
  melhor: Plano; porItem: Plano; unico: Plano | null; escolhidos: Escolha[]; ordens: { id: number }[]
}
const escolhasDe = (p: Plano): Escolha[] => p.linhas.map(({ itemId, fornecedorId }) => ({ itemId, fornecedorId }))
const mesma = (a: Escolha[], b: Escolha[]) => a.length === b.length && a.every((x) => b.some((y) => x.itemId === y.itemId && x.fornecedorId === y.fornecedorId))

export function Cotacao({ id }: { id: string }) {
  const { dados: c, recarregar, ...estado } = useDados<Dados>(`/api/cotacoes/${id}`)
  const [manual, setManual] = useState<Escolha[] | null>(null)
  const [respondendo, setRespondendo] = useState<Convidado | null>(null)
  if (!c) return <div className="pagina"><Topo titulo={`Cotação ${id}`} /><Estado {...estado}>{null}</Estado></div>

  const aberta = c.status === 'aberta'
  const escolhas = aberta ? manual ?? escolhasDe(c.melhor) : c.escolhidos
  const necessidades = c.itens.map((i) => ({ itemId: i.id, qtd: i.qtd }))
  const plano = avaliar(necessidades, c.ofertas, escolhas)
  const nome = (f: number) => c.fornecedores.find((x) => x.id === f)!.nome
  const estrategias = ([['Melhor conjunto', c.melhor], ['Menor preço por item', c.porItem], ['Um fornecedor só', c.unico]] as const)
  const agirAqui = async (fn: () => Promise<unknown>, ok: string) => { if (await agir(fn, ok)) { setManual(null); void recarregar() } }

  const semCompra = aberta ? plano.semOferta.map((x) => c.itens.find((i) => i.id === x)!.nome) : []

  return (
    <div className="com-nota">
      <div className="pagina">
        <Topo titulo={`Cotação ${c.id}`} sub={<>{c.solicitante}, {quando(c.criada_em)}{c.observacao && `. ${c.observacao}`}</>}><Status de={c.status} /></Topo>
        <div className="rolagem"><table className="mapa">
          <thead><tr><td><small>{plural(c.itens.length, 'item', 'itens')}, {plural(c.fornecedores.length, 'convidado', 'convidados')}</small></td>{c.fornecedores.map((f) => (
            <th key={f.id} scope="col">
              <h3>{f.nome}</h3>
              {f.status === 'respondida' ? <p>{f.prazo_dias} dias, frete {dinheiro(f.frete)}</p> : <Status de={f.status} />}
              <p>mínimo {dinheiro(f.pedido_minimo)}</p>
              {aberta && <button type="button" className="ligacao" onClick={() => setRespondendo(f)}>{f.status === 'respondida' ? 'Editar resposta' : 'Pôr resposta'}</button>}
            </th>))}</tr></thead>
          <tbody>
            {c.itens.map((i) => {
              const totais = c.fornecedores.map((f) => {
                const p = c.ofertas.find((o) => o.fornecedorId === f.id)?.precos.find((x) => x.itemId === i.id)
                if (!p) return null
                const qtd = ajustarLote(i.qtd, p.multiplo, p.minimo)
                return { ...p, qtd, total: qtd * p.preco }
              })
              const menor = Math.min(...totais.flatMap((t) => t ? [t.total] : []))
              return (
                <tr key={i.id}><th scope="row"><strong>{i.nome}</strong><small>{numero(i.qtd)} {i.unidade}</small></th>
                  {totais.map((t, k) => {
                    const f = c.fornecedores[k]!
                    const vende = c.vendem.some((v) => v.item_id === i.id && v.fornecedor_id === f.id)
                    if (!t) return <td key={f.id} className="sem-oferta" data-forn={f.nome}>{vende ? 'Sem preço' : 'Não vende'}</td>
                    const marcada = escolhas.some((e) => e.itemId === i.id && e.fornecedorId === f.id)
                    return (
                      <td key={f.id} data-forn={f.nome}><button type="button" className="oferta" disabled={!aberta} aria-pressed={marcada} aria-label={`${i.nome} com ${f.nome}`}
                        onClick={() => setManual([...escolhas.filter((e) => e.itemId !== i.id), ...(marcada ? [] : [{ itemId: i.id, fornecedorId: f.id }])])}>
                        <b>{dinheiro(t.total)}</b><small>{t.qtd !== i.qtd ? `${numero(t.qtd)} × ` : ''}{dinheiro(t.preco)}</small>{t.total === menor && <em>menor</em>}</button></td>
                    )
                  })}</tr>
              )
            })}
          </tbody>
        </table></div>
      </div>
      <Nota titulo={aberta ? 'Compra escolhida' : c.status === 'cancelada' ? 'Cotação cancelada' : 'Compra fechada'} total={dinheiro(plano.total)} resumo={`${plural(plano.partes.length, 'ordem', 'ordens')}, com frete`} acoes={aberta && <>
        <Botao tipo="primario" disabled={!plano.linhas.length} onClick={() => agirAqui(() => api(`/api/cotacoes/${c.id}/fechar`, 'POST', { escolhas }), 'Cotação fechada')}>Fechar e criar ordens</Botao>
        <Botao tipo="perigo" onClick={() => agirAqui(() => api(`/api/cotacoes/${c.id}/cancelar`, 'POST'), 'Cotação cancelada')}>Cancelar cotação</Botao></>}>
        {aberta && c.ofertas.length > 0 && (
          <div className="caminhos">{estrategias.map(([rotulo, p]) => p && (
            <button type="button" key={rotulo} aria-pressed={mesma(escolhas, escolhasDe(p))} onClick={() => setManual(escolhasDe(p))}>
              <i aria-hidden="true" /><span>{rotulo}{(p.semOferta.length > 0 || !p.atendeMinimo) && <small className="tom-ruim">{p.semOferta.length ? plural(p.semOferta.length, 'item sem preço', 'itens sem preço') : 'abaixo do pedido mínimo'}</small>}</span><b>{dinheiro(p.total)}</b>
            </button>))}</div>
        )}
        {plano.partes.map((p) => (
          <section key={p.fornecedorId} className="nota-grupo">
            <header><h3>{nome(p.fornecedorId)}</h3><b>{dinheiro(p.itens + p.frete)}</b></header>
            {aberta && p.faltaParaMinimo > 0 && <p className="tom-ruim">faltam {dinheiro(p.faltaParaMinimo)} para o mínimo</p>}
            <p>{plural(plano.linhas.filter((l) => l.fornecedorId === p.fornecedorId).length, 'item', 'itens')}, frete {dinheiro(p.frete)}</p>
          </section>
        ))}
        {semCompra.length > 0 && <p className="tom-ruim">Sem compra: {semCompra.join(', ')}</p>}
        {c.ordens.length > 0 && <p className="linha-flex">{c.ordens.map((o) => <a key={o.id} href={`#/ordens/${o.id}`}>Ordem {o.id}</a>)}</p>}
      </Nota>
      {respondendo && <Responder c={c} f={respondendo} aoFechar={() => setRespondendo(null)} aoGravar={() => { setRespondendo(null); setManual(null); void recarregar() }} />}
    </div>
  )
}

function Responder({ c, f, aoFechar, aoGravar }: { c: Dados; f: Convidado; aoFechar: () => void; aoGravar: () => void }) {
  const itens = c.itens.filter((i) => c.vendem.some((v) => v.item_id === i.id && v.fornecedor_id === f.id))
  const oferta = c.ofertas.find((o) => o.fornecedorId === f.id)
  const [prazo, setPrazo] = useState<number | null>(f.prazo_dias ?? f.prazo_cadastro)
  const [frete, setFrete] = useState<number | null>(f.frete)
  const [precos, setPrecos] = useState<Record<number, number | null>>(() => Object.fromEntries(itens.map((i) => [i.id, oferta?.precos.find((p) => p.itemId === i.id)?.preco ?? null])))
  const dados = Object.entries(precos).flatMap(([i, preco]) => preco ? [{ itemId: Number(i), preco }] : [])
  return (
    <Dialogo titulo={f.nome} aoFechar={aoFechar} pe={<>
      <Botao tipo="perigo" onClick={async () => { if (await agir(() => api(`/api/cotacoes/${c.id}/respostas/${f.id}/recusar`, 'POST'), 'Recusa registrada')) aoGravar() }}>Não vai cotar</Botao>
      <Botao tipo="primario" disabled={!prazo || frete === null || !dados.length} onClick={async () => { if (await agir(() => api(`/api/cotacoes/${c.id}/respostas/${f.id}`, 'PUT', { prazo, frete, precos: dados }), 'Resposta gravada')) aoGravar() }}>Gravar</Botao></>}>
      <div className="grade g2">
        <Campo rotulo="Prazo, em dias">{(x) => <CampoInteiro id={x} min={1} valor={prazo} aoMudar={setPrazo} />}</Campo>
        <Campo rotulo="Frete">{(x) => <CampoDinheiro id={x} valor={frete} aoMudar={setFrete} />}</Campo>
      </div>
      <ul className="rol">{itens.map((i) => <li key={i.id}><span>{i.nome}<small className="mudo"> {numero(i.qtd)} {i.unidade}</small></span><CampoDinheiro rotulo={`Preço de ${i.nome}`} valor={precos[i.id] ?? null} aoMudar={(v) => setPrecos((p) => ({ ...p, [i.id]: v }))} /></li>)}</ul>
    </Dialogo>
  )
}
