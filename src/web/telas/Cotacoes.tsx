import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Dialogo, Estado, Parte, Tabela, Topo, Vazio } from '../kit/ui.tsx'
import type { Resumida } from '../regua.tsx'
import { CampoInteiro, Status, agir, plural, quando, useNome } from '../util.tsx'

interface Solicitacao {
  id: number; solicitante: string; observacao: string; criada_em: string; status: string; cotacao_id: number | null
  itens: { item_id: number; nome: string; unidade: string; qtd: number }[]; fornecedores: { id: number; nome: string; itens: number }[]
}
interface Linha { id: number; status: string; criada_em: string; solicitante: string; itens: number; convidados: number; respostas: number }

export function Cotacoes() {
  const solicitacoes = useDados<Solicitacao[]>('/api/solicitacoes')
  const cotacoes = useDados<Linha[]>('/api/cotacoes')
  const [enviando, setEnviando] = useState<Solicitacao | null>(null)
  const [nova, setNova] = useState(false)
  const esperando = solicitacoes.dados?.filter((s) => s.status === 'aberta') ?? []
  const canceladas = solicitacoes.dados?.filter((s) => s.status === 'cancelada') ?? []
  const abertas = cotacoes.dados?.filter((c) => c.status === 'aberta') ?? []
  const passadas = cotacoes.dados?.filter((c) => c.status !== 'aberta') ?? []
  const itensDe = (c: Linha) => solicitacoes.dados?.find((s) => s.cotacao_id === c.id)?.itens ?? []
  return (
    <div className="pagina">
      <Topo titulo="Cotações"><Botao tipo="primario" onClick={() => setNova(true)}>Nova solicitação</Botao></Topo>
      <Estado carregando={solicitacoes.carregando || cotacoes.carregando} erro={solicitacoes.erro ?? cotacoes.erro}>
        <div className="mural">
          <Parte titulo="Comparando preços">
            <div className="papeis">
              {!abertas.length && <Vazio>Nenhuma cotação aberta</Vazio>}
              {abertas.map((c) => (
                <article key={c.id} className="papel papel-claro">
                  <header><h3><a href={`#/cotacoes/${c.id}`}>Cotação {c.id}</a></h3><small className="mudo">{c.solicitante}, {quando(c.criada_em)}</small></header>
                  <ul className="rol">{itensDe(c).map((i) => <li key={i.item_id}><span>{i.nome}</span><b>{numero(i.qtd)} {i.unidade}</b></li>)}</ul>
                  <div className="respostas"><span aria-hidden="true">{Array.from({ length: c.convidados }, (_, k) => <i key={k} data-veio={k < c.respostas} />)}</span>{c.respostas} de {plural(c.convidados, 'resposta', 'respostas')}</div>
                  <footer><a className="btn btn-primario" href={`#/cotacoes/${c.id}`}>Comparar</a></footer>
                </article>
              ))}
            </div>
          </Parte>
          <Parte titulo="Esperando cotação">
            <div className="papeis">
              {!esperando.length && <Vazio>Nada esperando</Vazio>}
              {esperando.map((s) => (
                <article key={s.id} className="papel">
                  <header><h3>Solicitação {s.id}</h3><small className="mudo">{s.solicitante}, {quando(s.criada_em)}</small></header>
                  {s.observacao && <p>“{s.observacao}”</p>}
                  <ul className="rol">{s.itens.map((i) => <li key={i.item_id}><span>{i.nome}</span><b>{numero(i.qtd)} {i.unidade}</b></li>)}</ul>
                  <p>{s.fornecedores.length ? s.fornecedores.map((f) => <span key={f.id} className="vende"><b>{f.nome}</b> vende {f.itens} de {s.itens.length}</span>) : 'Nenhum fornecedor cadastrado para estes itens'}</p>
                  <footer><Botao tipo="primario" onClick={() => setEnviando(s)}>Cotar</Botao>
                    <Botao tipo="fantasma" onClick={async () => { if (await agir(() => api(`/api/solicitacoes/${s.id}/cancelar`, 'POST'), 'Solicitação cancelada')) void solicitacoes.recarregar() }}>Cancelar</Botao></footer>
                </article>
              ))}
            </div>
          </Parte>
        </div>
        {passadas.length > 0 && <Parte titulo="Encerradas">
          <Tabela linhas={passadas} chave={(l) => l.id} aoAbrir={(l) => ir(`/cotacoes/${l.id}`)} colunas={[
            { titulo: 'Cotação', ver: (l) => <a href={`#/cotacoes/${l.id}`}><strong>Cotação {l.id}</strong></a> },
            { titulo: 'Pedida por', ver: (l) => <>{l.solicitante}<small>{quando(l.criada_em)}</small></> },
            { titulo: 'Itens', num: true, ver: (l) => l.itens },
            { titulo: 'Respostas', num: true, ver: (l) => `${l.respostas} de ${l.convidados}` },
            { titulo: 'Situação', ver: (l) => <Status de={l.status} /> },
          ]} />
        </Parte>}
        {canceladas.length > 0 && <p className="mudo">{plural(canceladas.length, 'solicitação cancelada', 'solicitações canceladas')}: {canceladas.map((s) => s.id).join(', ')}</p>}
      </Estado>
      {enviando && <Convidar s={enviando} aoFechar={() => setEnviando(null)} />}
      {nova && <Nova aoFechar={() => setNova(false)} aoCriar={() => { setNova(false); void solicitacoes.recarregar() }} />}
    </div>
  )
}

function Convidar({ s, aoFechar }: { s: Solicitacao; aoFechar: () => void }) {
  const [marcados, setMarcados] = useState(() => new Set(s.fornecedores.map((f) => f.id)))
  return (
    <Dialogo titulo={`Cotar a solicitação ${s.id}`} aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!marcados.size} onClick={() => agir(async () => {
      const { id } = await api<{ id: number }>(`/api/solicitacoes/${s.id}/cotar`, 'POST', { fornecedores: [...marcados] })
      ir(`/cotacoes/${id}`)
    })}>Abrir cotação</Botao>}>
      {s.fornecedores.length ? <ul className="escolhas">{s.fornecedores.map((f) => (
        <li key={f.id}><label><input type="checkbox" checked={marcados.has(f.id)} onChange={() => setMarcados((m) => { const n = new Set(m); if (!n.delete(f.id)) n.add(f.id); return n })} />{f.nome}<small className="mudo">vende {f.itens} de {s.itens.length}</small></label></li>
      ))}</ul> : <Vazio>Nenhum fornecedor cadastrado para estes itens</Vazio>}
    </Dialogo>
  )
}

function Nova({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: () => void }) {
  const { dados, ...estado } = useDados<{ itens: Resumida[] }>('/api/itens')
  const [nome, setNome] = useNome()
  const [observacao, setObservacao] = useState('')
  const [linhas, setLinhas] = useState<{ itemId: number; qtd: number | null }[]>([])
  const livres = (dados?.itens ?? []).filter((i) => i.ativo && !linhas.some((l) => l.itemId === i.id))
  const pronto = nome.trim() && linhas.length && linhas.every((l) => l.qtd && l.qtd > 0)
  return (
    <Dialogo titulo="Nova solicitação" aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!pronto} onClick={async () => {
      if (await agir(() => api('/api/solicitacoes', 'POST', { solicitante: nome, observacao, itens: linhas }), 'Solicitação criada')) aoCriar()
    }}>Criar</Botao>}>
      <Estado {...estado}>
        <Campo rotulo="Item">{(id) => <select id={id} value="" onChange={(e) => { const i = dados!.itens.find((x) => x.id === Number(e.target.value))!; setLinhas((l) => [...l, { itemId: i.id, qtd: i.sugestao?.qtd || i.fornecedor?.minimo || 1 }]) }}>
          <option value="" disabled>Escolher</option>{livres.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</select>}</Campo>
        {linhas.length > 0 && <ul className="rol">{linhas.map((l) => { const i = dados!.itens.find((x) => x.id === l.itemId)!; return (
          <li key={l.itemId}><span>{i.nome}</span><span className="linha-flex"><CampoInteiro rotulo={`Quantidade de ${i.nome}`} min={1} valor={l.qtd} aoMudar={(qtd) => setLinhas((t) => t.map((x) => x.itemId === l.itemId ? { ...x, qtd } : x))} />
            <Botao pequeno tipo="fantasma" aria-label={`Tirar ${i.nome}`} onClick={() => setLinhas((t) => t.filter((x) => x.itemId !== l.itemId))}>×</Botao></span></li>) })}</ul>}
        <Campo rotulo="Solicitante">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
        <Campo rotulo="Observação">{(id) => <input id={id} value={observacao} onChange={(e) => setObservacao(e.target.value)} />}</Campo>
      </Estado>
    </Dialogo>
  )
}
