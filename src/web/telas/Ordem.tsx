import { useState } from 'react'
import { RESOLUCOES, type Resolucao, type TipoDivergencia } from '../../core/recebimento.ts'
import { diasEntre } from '../../core/tempo.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Dialogo, Estado, Parte, Selo, Tabela, Topo, avisar } from '../kit/ui.tsx'
import { CampoDinheiro, CampoInteiro, Status, agir, diaCurto, plural, quando, useNome } from '../util.tsx'

export interface LinhaDaOrdem { id: number; item_id: number; nome: string; sku: string; unidade: string; qtd: number; preco: number; recebida: number; baixada: number; pendente: number; multiplo: number; minimo: number }
export interface Recebido { id: number; nota: string; frete: number; recebido_em: string; conferente: string; estornado_em: string | null; itens: { ordem_item_id: number; nome: string; unidade: string; qtd_entrada: number; preco_nota: number }[] }
export interface DadosDaOrdem {
  id: number; fornecedor: string; email: string; telefone: string; pedido_minimo: number; status: string; hoje: string; criada_em: string; enviada_em: string | null; prevista: string | null; frete: number; cotacao_id: number | null
  itens: LinhaDaOrdem[]; recebimentos: Recebido[]
  divergencias: { id: number; tipo: TipoDivergencia; qtd: number; valor: number; resolucao: Resolucao | null; nome: string; unidade: string; nota: string }[]
}
export const DIVERGENCIA: Record<TipoDivergencia, string> = { falta: 'Falta', avaria: 'Avaria', sobra: 'Sobra', preco: 'Preço' }
const RESOLUCAO: Record<Resolucao, [string, string]> = { credito: ['Crédito', 'Crédito'], reposicao: ['Repor', 'Reposição'], aceita: ['Aceitar', 'Aceita'], devolvida: ['Devolver', 'Devolvida'] }

/** A ordem como documento: cabeçalho, itens, notas recebidas e o andamento na margem. */
export function Ordem({ id, voltar }: { id: string; voltar: string }) {
  const { dados: o, recarregar, ...estado } = useDados<DadosDaOrdem>(`/api/ordens/${id}`)
  const [estornando, setEstornando] = useState<Recebido | null>(null)
  if (!o) return <div className="folha-area"><Topo titulo={`Ordem ${id}`} /><Estado {...estado}>{null}</Estado></div>
  // Fixa a ordem no endereço: ao mudar de filtro, ela sai da lista mas continua aberta.
  const acao = async (fn: () => Promise<unknown>, ok: string, depois = voltar.replace('/ordens', `/ordens/${o.id}`)) => {
    const deu = await agir(fn, ok)
    if (deu) { ir(depois); void recarregar() }
    return deu
  }
  const mudarStatus = (passo: string, ok: string) => acao(() => api(`/api/ordens/${o.id}/${passo}`, 'POST'), ok, `/ordens/${o.id}`)
  const total = o.itens.reduce((s, i) => s + i.qtd * i.preco, 0)
  const aberta = o.status === 'enviada' || o.status === 'parcial'
  const atraso = aberta && o.prevista ? diasEntre(o.prevista, o.hoje) : 0
  const copiar = async () => {
    const texto = [`Pedido ${o.id}`, ...o.itens.map((i) => `${i.sku}  ${i.nome}: ${i.qtd} ${i.unidade} a ${dinheiro(i.preco)}`), `Total: ${dinheiro(total + o.frete)}`].join('\n')
    try { await navigator.clipboard.writeText(texto); avisar('Pedido copiado') } catch { avisar('O navegador não deixou copiar', 'ruim') }
  }

  return (
    <div className="folha-area">
      <div className="folha-barra">
        <a className="voltar" href={`#${voltar}`}>Todas as ordens</a>
        {aberta && <a className="btn btn-primario" href={`#/receber/${o.id}`}>Receber</a>}
        {o.status === 'rascunho' && <Botao tipo="primario" onClick={() => mudarStatus('enviar', 'Ordem enviada')}>Marcar enviada</Botao>}
        <Botao onClick={copiar}>Copiar pedido</Botao>
        {o.status === 'parcial' && <Botao onClick={() => mudarStatus('encerrar', 'Ordem encerrada')}>Encerrar saldo</Botao>}
        {(o.status === 'rascunho' || o.status === 'enviada') && <Botao tipo="perigo" onClick={() => mudarStatus('cancelar', 'Ordem cancelada')}>Cancelar</Botao>}
      </div>
      <article className="folha">
        <header>
          <div><h1>Ordem {o.id}</h1><Status de={o.status} /></div>
          <address><strong>{o.fornecedor}</strong><span>{o.email}</span><span>{o.telefone}</span>{o.cotacao_id && <a href={`#/cotacoes/${o.cotacao_id}`}>Cotação {o.cotacao_id}</a>}</address>
        </header>
        <ol className="passos">
          <li className="feita"><b>Criada</b><small>{quando(o.criada_em)}</small></li>
          {o.status !== 'cancelada' && <li className={o.enviada_em ? 'feita' : ''}><b>Enviada</b><small>{o.enviada_em ? quando(o.enviada_em) : 'falta enviar'}</small></li>}
          {o.recebimentos.filter((r) => !r.estornado_em).map((r) => <li key={r.id} className="feita"><b>Nota {r.nota}</b><small>{quando(r.recebido_em)}</small></li>)}
          {aberta && <li className={atraso > 0 ? 'atrasada' : ''}><b>{atraso > 0 ? `Atrasada ${plural(atraso, 'dia', 'dias')}` : 'Prevista'}</b><small>{o.prevista && diaCurto(o.prevista)}</small></li>}
        </ol>
        {o.divergencias.length > 0 && (
          <Parte titulo="Divergências"><ul className="divergencias">{o.divergencias.map((d) => (
            <li key={d.id} data-resolvida={!!d.resolucao}>
              <strong>{DIVERGENCIA[d.tipo]}</strong><span>{numero(d.qtd)} {d.unidade}, {d.nome}<small>nota {d.nota}, {dinheiro(d.valor)}</small></span>
              {d.resolucao ? <b className="mudo">{RESOLUCAO[d.resolucao][1]}</b> : <span className="linha-flex">{RESOLUCOES[d.tipo].map((r) => <Botao key={r} pequeno onClick={() => acao(() => api(`/api/divergencias/${d.id}/resolver`, 'POST', { resolucao: r }), 'Divergência resolvida')}>{RESOLUCAO[r][0]}</Botao>)}</span>}
            </li>
          ))}</ul></Parte>
        )}
        <Parte titulo="Itens">
          {o.status === 'rascunho' ? <Rascunho key={o.id} o={o} aoGravar={(frete, itens) => acao(() => api(`/api/ordens/${o.id}`, 'PUT', { frete, itens }), 'Ordem gravada')} /> : <>
            <Tabela linhas={o.itens} chave={(i) => i.id} colunas={[
              { titulo: 'Item', ver: (i) => <a href={`#/estoque/${i.item_id}`}>{i.nome}</a> },
              { titulo: 'Pedido', num: true, ver: (i) => `${numero(i.qtd)} ${i.unidade}` },
              { titulo: 'Recebido', num: true, ver: (i) => <>{numero(i.recebida)}{i.baixada > 0 && <small>{numero(i.baixada)} em crédito</small>}</> },
              { titulo: 'Falta', num: true, ver: (i) => i.pendente && aberta ? <b className={i.recebida ? 'tom-ruim' : ''}>{numero(i.pendente)}</b> : numero(i.pendente) },
              { titulo: 'Preço', num: true, ver: (i) => dinheiro(i.preco) },
              { titulo: 'Total', num: true, ver: (i) => dinheiro(i.qtd * i.preco) },
            ]} />
            <div className="folha-soma">{o.frete > 0 && <span className="mudo">com {dinheiro(o.frete)} de frete</span>}<strong>{dinheiro(total + o.frete)}</strong></div>
          </>}
        </Parte>
        {o.recebimentos.length > 0 && (
          <Parte titulo="Notas recebidas"><ul className="notas-recebidas">{o.recebimentos.map((r) => (
            <li key={r.id}>
              <div><strong className={r.estornado_em ? 'riscado' : ''}>{r.nota}</strong><small className="mudo">{quando(r.recebido_em)}<br />{r.conferente}</small></div>
              <div>{r.itens.filter((i) => i.qtd_entrada).map((i) => <p key={i.ordem_item_id}><b>{numero(i.qtd_entrada)} {i.unidade}</b> {i.nome}</p>)}<small className="mudo">frete {dinheiro(r.frete)}</small></div>
              {r.estornado_em ? <Selo>Estornado</Selo> : o.status !== 'encerrada' && <Botao pequeno tipo="perigo" onClick={() => setEstornando(r)}>Estornar</Botao>}
            </li>
          ))}</ul></Parte>
        )}
      </article>
      {estornando && <Estornar titulo={`Estornar a nota ${estornando.nota}`} aoFechar={() => setEstornando(null)} aoConfirmar={async (autor) => {
        if (await acao(() => api(`/api/recebimentos/${estornando.id}/estornar`, 'POST', { autor }), 'Recebimento estornado')) setEstornando(null)
      }} />}
    </div>
  )
}

export function Estornar(p: { titulo: string; aoFechar: () => void; aoConfirmar: (autor: string) => void }) {
  const [nome, setNome] = useNome()
  return (
    <Dialogo titulo={p.titulo} aoFechar={p.aoFechar} pe={<Botao tipo="primario" disabled={!nome.trim()} onClick={() => p.aoConfirmar(nome)}>Estornar</Botao>}>
      <p>O lançamento original fica no livro. O estorno entra na mesma data e os custos seguintes são recalculados.</p>
      <Campo rotulo="Seu nome">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
    </Dialogo>
  )
}

function Rascunho({ o, aoGravar }: { o: DadosDaOrdem; aoGravar: (frete: number, itens: { id: number; qtd: number; preco: number }[]) => Promise<boolean> }) {
  const [frete, setFrete] = useState<number | null>(o.frete)
  const [itens, setItens] = useState<{ id: number; qtd: number | null; preco: number | null }[]>(() => o.itens.map(({ id, qtd, preco }) => ({ id, qtd, preco })))
  const trocar = (id: number, x: object) => setItens((l) => l.map((i) => i.id === id ? { ...i, ...x } : i))
  const produtos = itens.reduce((s, i) => s + (i.qtd ?? 0) * (i.preco ?? 0), 0)
  const mudou = frete !== o.frete || itens.length !== o.itens.length || itens.some((i) => { const a = o.itens.find((x) => x.id === i.id)!; return a.qtd !== i.qtd || a.preco !== i.preco })
  const valido = frete !== null && itens.length > 0 && itens.every((i) => i.qtd && i.preco)
  const falta = o.pedido_minimo - produtos
  return (
    <>
      <Tabela linhas={itens} chave={(i) => i.id} colunas={[
        { titulo: 'Item', ver: (i) => { const a = o.itens.find((x) => x.id === i.id)!; return <><strong>{a.nome}</strong><small>caixa de {a.multiplo}, mínimo {a.minimo}</small></> } },
        { titulo: 'Quantidade', num: true, ver: (i) => { const a = o.itens.find((x) => x.id === i.id)!; return <CampoInteiro rotulo={`Quantidade de ${a.nome}`} min={a.multiplo} passo={a.multiplo} valor={i.qtd} aoMudar={(qtd) => trocar(i.id, { qtd })} /> } },
        { titulo: 'Preço', num: true, ver: (i) => <CampoDinheiro rotulo="Preço" valor={i.preco} aoMudar={(preco) => trocar(i.id, { preco })} /> },
        { titulo: 'Total', num: true, ver: (i) => dinheiro((i.qtd ?? 0) * (i.preco ?? 0)) },
        { titulo: '', ver: (i) => itens.length > 1 && <Botao pequeno tipo="fantasma" aria-label="Tirar da ordem" onClick={() => setItens((l) => l.filter((x) => x.id !== i.id))}>×</Botao> },
      ]} />
      <div className="folha-soma">
        <label className="linha-flex">Frete <CampoDinheiro valor={frete} aoMudar={setFrete} /></label>
        {falta > 0 && <span className="tom-aviso">faltam {dinheiro(falta)} para o mínimo</span>}
        <strong>{dinheiro(produtos + (frete ?? 0))}</strong>
        <Botao tipo="primario" disabled={!mudou || !valido} onClick={() => aoGravar(frete!, itens as { id: number; qtd: number; preco: number }[])}>Gravar</Botao>
      </div>
    </>
  )
}
