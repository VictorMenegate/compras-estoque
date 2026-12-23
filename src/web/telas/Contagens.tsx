import { useState } from 'react'
import type { ItemContado } from '../../server/contagem.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero, pct } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Estado, Nota, Parte, Selo, Topo, Vazio } from '../kit/ui.tsx'
import type { Resumida } from '../regua.tsx'
import { CampoInteiro, Status, agir, plural, quando, useNome } from '../util.tsx'

interface Linha { id: number; nome: string; responsavel: string; criada_em: string; status: string; itens: number; contados: number; certos: number | null; ajuste: number | null }

export function Contagens() {
  const { dados, ...estado } = useDados<Linha[]>('/api/contagens')
  const abertas = dados?.filter((c) => c.status === 'aberta') ?? []
  const passadas = dados?.filter((c) => c.status !== 'aberta') ?? []
  return (
    <div className="com-nota">
      <div className="pagina">
        <Topo titulo="Contagens" />
        <Estado {...estado}>
          {abertas.map((c) => (
            <a key={c.id} className="contando" href={`#/contagens/${c.id}`}>
              <h2>{c.nome}</h2><p>{c.responsavel}, {quando(c.criada_em)}</p>
              <span className="casas" aria-hidden="true">{Array.from({ length: Math.min(60, c.itens) }, (_, k) => <i key={k} data-cheia={k < (c.contados / c.itens) * Math.min(60, c.itens)} />)}</span>
              <strong>{c.contados} de {c.itens}</strong><span className="btn btn-primario">Continuar</span>
            </a>
          ))}
          {!dados?.length && <Vazio>Nenhuma contagem</Vazio>}
          {passadas.length > 0 && <Parte titulo="Encerradas"><ul className="acertos">{passadas.map((c) => (
            <li key={c.id}><a href={`#/contagens/${c.id}`}>
              <strong>{c.status === 'fechada' ? pct((c.certos ?? 0) / c.contados, 0) : <span className="mudo">Cancelada</span>}</strong>
              <span><b>{c.nome}</b><small className="mudo">{c.responsavel}, {quando(c.criada_em)}</small></span>
              {c.status === 'fechada' && <span>{c.certos} de {c.contados} certos<small className="mudo">ajuste de {dinheiro(c.ajuste ?? 0)}</small></span>}
            </a></li>
          ))}</ul></Parte>}
        </Estado>
      </div>
      <Nova />
    </div>
  )
}

function Nova() {
  const { dados } = useDados<{ itens: Resumida[] }>('/api/itens')
  const [responsavel, setResponsavel] = useNome()
  const [nome, setNome] = useState('Geral')
  const [filtro, setFiltro] = useState('')
  const ativos = dados?.itens.filter((i) => i.ativo) ?? []
  const corredores = [...new Set(ativos.map((i) => i.local.split('-')[0]!).filter(Boolean))].sort()
  const [tipo, valor] = filtro.split(':')
  const itens = ativos.filter((i) => !filtro || (tipo === 'classe' ? i.abc.classe === valor : i.local.split('-')[0] === valor))
  const opcao = (f: string, rotulo: string, nomeNovo: string) => <button key={f} type="button" aria-pressed={filtro === f} aria-label={nomeNovo} onClick={() => { setFiltro(f); setNome(nomeNovo) }}>{rotulo}</button>
  return (
    <Nota solta titulo="Nova contagem" acoes={<Botao tipo="primario" disabled={!nome.trim() || !responsavel.trim() || !itens.length} onClick={() => agir(async () => {
      const { id } = await api<{ id: number }>('/api/contagens', 'POST', { nome, responsavel, itens: itens.map((i) => i.id) })
      ir(`/contagens/${id}`)
    })}>Contar {plural(itens.length, 'item', 'itens')}</Botao>}>
      <div className="grade">
        <div className="escolha" role="group" aria-label="O que contar">{opcao('', 'Tudo', 'Geral')}</div>
        <div className="escolha" role="group" aria-label="Corredor"><span>Corredor</span>{corredores.map((c) => opcao(`local:${c}`, c, `Corredor ${c}`))}</div>
        <div className="escolha" role="group" aria-label="Classe"><span>Classe</span>{['A', 'B', 'C'].map((c) => opcao(`classe:${c}`, c, `Classe ${c}`))}</div>
        <Campo rotulo="Nome">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
        <Campo rotulo="Responsável">{(id) => <input id={id} value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />}</Campo>
      </div>
    </Nota>
  )
}

interface Dados { id: number; nome: string; responsavel: string; criada_em: string; status: string; itens: ItemContado[] }
export function Contagem({ id }: { id: string }) {
  const { dados: c, recarregar, ...estado } = useDados<Dados>(`/api/contagens/${id}`)
  if (!c) return <div className="pagina"><Topo titulo="Contagem" /><Estado {...estado}>{null}</Estado></div>
  const aberta = c.status === 'aberta'
  const contados = c.itens.filter((i) => i.contado !== null)
  const difere = contados.filter((i) => i.contado !== i.sistema)
  const valor = contados.reduce((s, i) => s + (i.diferenca_valor ?? 0), 0)
  const acao = async (passo: string, ok: string) => { if (await agir(() => api(`/api/contagens/${c.id}/${passo}`, 'POST'), ok)) void recarregar() }
  return (
    <div className="com-nota">
      <div className="pagina">
        <Topo titulo={c.nome} sub={`${c.responsavel}, ${quando(c.criada_em)}`}><Status de={c.status} /></Topo>
        <div className="locais">{[...Map.groupBy(c.itens, (i) => i.local)].map(([local, itens]) => (
          <section key={local}><h2>{local || 'Sem local'}</h2><ul>{itens.map((i) => <Ficha key={i.item_id} i={i} aberta={aberta} aoContar={async (contado) => {
            if (await agir(() => api(`/api/contagens/${c.id}/itens/${i.item_id}`, 'PUT', { contado }))) void recarregar()
          }} />)}</ul></section>
        ))}</div>
      </div>
      <Nota titulo={aberta ? 'Contando' : 'Resultado'} total={`${contados.length} de ${c.itens.length}`} resumo="itens contados" acoes={aberta && <>
        <Botao tipo="primario" disabled={!contados.length} onClick={() => acao('fechar', 'Estoque ajustado')}>Fechar e ajustar</Botao><Botao tipo="perigo" onClick={() => acao('cancelar', 'Contagem cancelada')}>Cancelar</Botao></>}>
        {difere.length ? <ul className="rol">{difere.map((i) => <li key={i.item_id}><span>{i.nome}<small>{dinheiro(i.diferenca_valor ?? 0)}</small></span><b className="diferenca">{i.contado! > i.sistema! ? '+' : '−'}{numero(Math.abs(i.contado! - i.sistema!))}</b></li>)}</ul> : <p className="nota-vazia">Nenhuma diferença</p>}
        {difere.length > 0 && <p className="nota-soma">Diferença <b>{dinheiro(valor)}</b></p>}
        {aberta && contados.length < c.itens.length && <p>Item não contado fica como está.</p>}
      </Nota>
    </div>
  )
}

function Ficha({ i, aberta, aoContar }: { i: ItemContado; aberta: boolean; aoContar: (n: number | null) => void }) {
  const [n, setN] = useState(i.contado)
  const dif = i.contado === null ? 0 : i.contado - i.sistema!
  return (
    <li>
      <div className="ficha-nome"><strong>{i.nome}</strong><small className="mudo">{i.sku}{i.contado_em && `, contado ${quando(i.contado_em)}`}</small></div>
      <div className="ficha-dif">{i.contado !== null && <>{dif === 0 ? <Selo tom="bom">Confere</Selo> : <Selo tom="ruim">{dif > 0 ? 'Sobram' : 'Faltam'} {numero(Math.abs(dif))}</Selo>}<small className="mudo">sistema {numero(i.sistema!)}</small></>}</div>
      {aberta ? <form onSubmit={(e) => { e.preventDefault(); if (n !== null) aoContar(n) }}>
        <CampoInteiro className="grande" rotulo={`Contado de ${i.nome}`} valor={n} aoMudar={setN} />
        <Botao type="submit" tipo={i.contado === null ? 'primario' : 'comum'} disabled={n === null || n < 0}>{i.contado === null ? 'Contei' : 'Recontar'}</Botao>
      </form> : <b className="contado">{i.contado === null ? 'Não contado' : `${numero(i.contado)} ${i.unidade}`}</b>}
    </li>
  )
}
