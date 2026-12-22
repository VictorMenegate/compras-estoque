import { useState } from 'react'
import type { ItemContado } from '../../server/contagem.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero, pct } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Selo, Tabela, Topo } from '../kit/ui.tsx'
import type { Resumida } from '../regua.tsx'
import { CampoInteiro, Status, agir, plural, quando, useNome } from '../util.tsx'

interface Linha { id: number; nome: string; responsavel: string; criada_em: string; status: string; itens: number; contados: number; certos: number | null; ajuste: number | null }

export function Contagens() {
  const { dados, ...estado } = useDados<Linha[]>('/api/contagens')
  const [nova, setNova] = useState(false)
  return (
    <>
      <Topo titulo="Contagens"><Botao tipo="primario" onClick={() => setNova(true)}>Nova contagem</Botao></Topo>
      <Cartao><Estado {...estado}><Tabela linhas={dados ?? []} chave={(c) => c.id} aoAbrir={(c) => ir(`/contagens/${c.id}`)} vazio="Nenhuma contagem" colunas={[
        { titulo: 'Contagem', ver: (c) => <a href={`#/contagens/${c.id}`}><strong>{c.nome}</strong><small>{c.responsavel}, {quando(c.criada_em)}</small></a> },
        { titulo: 'Situação', ver: (c) => <Status de={c.status} /> },
        { titulo: 'Contados', num: true, ver: (c) => `${c.contados} de ${c.itens}` },
        { titulo: 'Acerto', num: true, ver: (c) => c.status === 'fechada' ? pct((c.certos ?? 0) / c.contados, 0) : '' },
        { titulo: 'Ajuste', num: true, ver: (c) => c.status === 'fechada' ? dinheiro(c.ajuste ?? 0) : '' },
      ]} /></Estado></Cartao>
      {nova && <Nova aoFechar={() => setNova(false)} />}
    </>
  )
}

function Nova({ aoFechar }: { aoFechar: () => void }) {
  const { dados, ...estado } = useDados<{ itens: Resumida[] }>('/api/itens')
  const [responsavel, setResponsavel] = useNome()
  const [nome, setNome] = useState('')
  const [filtro, setFiltro] = useState('')
  const ativos = dados?.itens.filter((i) => i.ativo) ?? []
  const corredores = [...new Set(ativos.map((i) => i.local.split('-')[0]!).filter(Boolean))].sort()
  const [tipo, valor] = filtro.split(':')
  const itens = ativos.filter((i) => !filtro || (tipo === 'classe' ? i.abc.classe === valor : i.local.split('-')[0] === valor))
  const escolher = (f: string, rotulo: string) => { setFiltro(f); setNome(rotulo) }
  return (
    <Dialogo titulo="Nova contagem" aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!nome.trim() || !responsavel.trim() || !itens.length} onClick={() => agir(async () => {
      const { id } = await api<{ id: number }>('/api/contagens', 'POST', { nome, responsavel, itens: itens.map((i) => i.id) })
      ir(`/contagens/${id}`)
    })}>Contar {plural(itens.length, 'item', 'itens')}</Botao>}>
      <Estado {...estado}>
        <Campo rotulo="O que contar">{(id) => <select id={id} value={filtro} onChange={(e) => escolher(e.target.value, e.target.value ? e.target.selectedOptions[0]!.text : 'Geral')}>
          <option value="">Todos os itens</option>{corredores.map((c) => <option key={c} value={`local:${c}`}>Corredor {c}</option>)}{['A', 'B', 'C'].map((c) => <option key={c} value={`classe:${c}`}>Classe {c}</option>)}</select>}</Campo>
        <Campo rotulo="Nome">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
        <Campo rotulo="Responsável">{(id) => <input id={id} value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />}</Campo>
      </Estado>
    </Dialogo>
  )
}

interface Dados { id: number; nome: string; responsavel: string; criada_em: string; status: string; itens: ItemContado[] }
export function Contagem({ id }: { id: string }) {
  const { dados: c, recarregar, ...estado } = useDados<Dados>(`/api/contagens/${id}`)
  if (!c) return <><Topo titulo="Contagem" /><Estado {...estado}>{null}</Estado></>
  const aberta = c.status === 'aberta'
  const contados = c.itens.filter((i) => i.contado !== null)
  const valor = contados.reduce((s, i) => s + (i.diferenca_valor ?? 0), 0)
  const acao = async (passo: string, ok: string) => { if (await agir(() => api(`/api/contagens/${c.id}/${passo}`, 'POST'), ok)) void recarregar() }
  return (
    <>
      <Topo titulo={c.nome} sub={`${c.responsavel}, ${quando(c.criada_em)}`}>
        <Status de={c.status} />
        {aberta && <><Botao tipo="perigo" onClick={() => acao('cancelar', 'Contagem cancelada')}>Cancelar</Botao><Botao tipo="primario" disabled={!contados.length} onClick={() => acao('fechar', 'Estoque ajustado')}>Fechar e ajustar</Botao></>}
      </Topo>
      <div className="andamento"><span className="progresso"><i style={{ width: `${(contados.length / c.itens.length) * 100}%` }} /></span>
        <span>{contados.length} de {c.itens.length} contados</span>{contados.length > 0 && <span className={valor ? 'tom-aviso' : 'mudo'}>diferença de {dinheiro(valor)}</span>}
        {aberta && contados.length < c.itens.length && <span className="mudo">item não contado fica como está</span>}</div>
      <ul className="fichas">{c.itens.map((i) => <Ficha key={i.item_id} i={i} aberta={aberta} aoContar={async (contado) => {
        if (await agir(() => api(`/api/contagens/${c.id}/itens/${i.item_id}`, 'PUT', { contado }))) void recarregar()
      }} />)}</ul>
    </>
  )
}

function Ficha({ i, aberta, aoContar }: { i: ItemContado; aberta: boolean; aoContar: (n: number | null) => void }) {
  const [n, setN] = useState(i.contado)
  const dif = i.contado === null ? 0 : i.contado - i.sistema!
  return (
    <li className={i.contado === null ? '' : dif ? 'difere' : 'confere'}>
      <span className="local">{i.local || '?'}</span>
      <div className="ficha-nome"><strong>{i.nome}</strong><small className="mudo">{i.sku}{i.contado_em && `, contado ${quando(i.contado_em)}`}</small></div>
      {i.contado !== null && <div className="ficha-dif">{dif === 0 ? <Selo tom="bom">Confere</Selo> : <Selo tom="ruim">{dif > 0 ? 'Sobram' : 'Faltam'} {numero(Math.abs(dif))}</Selo>}<small className="mudo">sistema {numero(i.sistema!)}{dif !== 0 && `, ${dinheiro(i.diferenca_valor ?? 0)}`}</small></div>}
      {aberta ? <form onSubmit={(e) => { e.preventDefault(); if (n !== null) aoContar(n) }}>
        <CampoInteiro rotulo={`Contado de ${i.nome}`} valor={n} aoMudar={setN} />
        <Botao type="submit" pequeno tipo={i.contado === null ? 'primario' : 'comum'} disabled={n === null || n < 0}>{i.contado === null ? 'Contei' : 'Recontar'}</Botao>
      </form> : <b>{i.contado === null ? 'Não contado' : `${numero(i.contado)} ${i.unidade}`}</b>}
    </li>
  )
}
