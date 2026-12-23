import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Dialogo, Estado, Topo, Vazio } from '../kit/ui.tsx'
import { Regua, type Resumida } from '../regua.tsx'
import { Classe, SITUACAO, SeloSituacao, agir, plural } from '../util.tsx'

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const corredor = (i: Resumida) => i.local.split('-')[0] || ''

/** O estoque na ordem em que se anda por ele: corredor por corredor. */
export function Estoque() {
  const { dados, ...estado } = useDados<{ hoje: string; itens: Resumida[] }>('/api/itens')
  const [busca, setBusca] = useState('')
  const [classe, setClasse] = useState('')
  const [situacao, setSituacao] = useState('')
  const [novo, setNovo] = useState(false)
  const todos = dados?.itens ?? []
  const ativos = todos.filter((i) => i.ativo)
  const daSituacao = (i: Resumida, s: string) => (s === 'inativo' ? !i.ativo : !!i.ativo && (!s || i.situacao === s))
  const lista = todos.filter((i) => daSituacao(i, situacao) && (!classe || i.abc.classe === classe) && semAcento(`${i.nome} ${i.sku} ${i.local}`).includes(semAcento(busca)))
  const encalhe = ativos.filter((i) => i.situacao === 'excesso' || i.situacao === 'parado')
  const zerados = ativos.filter((i) => i.saldo === 0).length
  const faceta = (titulo: string, atual: string, trocar: (v: string) => void, opcoes: [string, string, number][]) => (
    <fieldset className="faceta"><legend>{titulo}</legend>{opcoes.map(([v, r, n]) => <button key={v} type="button" aria-pressed={atual === v} onClick={() => trocar(atual === v ? '' : v)}>{r}<b>{n}</b></button>)}</fieldset>
  )
  return (
    <div className="pagina">
      <Topo titulo="Estoque" sub={dados && <><b>{dinheiro(ativos.reduce((s, i) => s + i.valor, 0))}</b> em {plural(ativos.length, 'item', 'itens')}, {zerados ? <b className="tom-ruim">{plural(zerados, 'zerado', 'zerados')}</b> : 'nenhum zerado'}{encalhe.length > 0 && <>, {dinheiro(encalhe.reduce((s, i) => s + i.valor, 0))} em excesso ou sem venda</>}</>}>
        <Botao tipo="primario" onClick={() => setNovo(true)}>Novo item</Botao>
      </Topo>
      <Estado {...estado}><div className="deposito">
        <aside className="facetas">
          <input type="search" aria-label="Buscar item" placeholder="Nome, código ou local" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {faceta('Situação', situacao, setSituacao, [...Object.entries(SITUACAO).map(([k, [r]]): [string, string, number] => [k, r, todos.filter((i) => daSituacao(i, k)).length]), ['inativo', 'Inativo', todos.length - ativos.length] as [string, string, number]].filter(([k, , n]) => n > 0 || k === situacao))}
          {faceta('Classe', classe, setClasse, ['A', 'B', 'C'].map((c) => [c, `Classe ${c}`, ativos.filter((i) => i.abc.classe === c).length]))}
        </aside>
        <div className="corredores">
          {!lista.length && <Vazio>Nenhum item com esse filtro</Vazio>}
          {[...Map.groupBy(lista.toSorted((a, b) => a.local.localeCompare(b.local) || a.id - b.id), corredor)].map(([c, itens]) => (
            <section key={c} className="corredor">
              <h2 aria-label={c ? `Corredor ${c}` : 'Sem local'}>{c || '?'}</h2>
              <ul>{itens.map((i) => (
                <li key={i.id}><a href={`#/estoque/${i.id}`}>
                  <Classe de={i.abc.classe} />
                  <span className="deposito-nome"><strong>{i.nome}</strong><small>{i.sku}{i.local && `, ${i.local}`}</small></span>
                  <span className="deposito-sit"><SeloSituacao de={i.situacao} saldo={i.saldo} /></span>
                  <Regua curta trechos={i.trechos.filter((t) => t.tipo !== 'compra')} hoje={dados!.hoje} />
                  <span className="num"><b>{numero(i.saldo)} {i.unidade}</b>{i.aCaminho > 0 && <small>+{numero(i.aCaminho)}</small>}</span>
                  <span className="num">{dinheiro(i.valor)}<small>{dinheiro(i.medio)} cada</small></span>
                </a></li>
              ))}</ul>
            </section>
          ))}
        </div>
      </div></Estado>
      {novo && <EditarItem aoFechar={() => setNovo(false)} aoGravar={(id) => ir(`/estoque/${id}`)} />}
    </div>
  )
}

export function EditarItem(p: { item?: Resumida; aoFechar: () => void; aoGravar: (id: number) => void }) {
  const [f, setF] = useState(() => ({ sku: p.item?.sku ?? '', nome: p.item?.nome ?? '', unidade: p.item?.unidade ?? 'un', categoria: p.item?.categoria ?? '', local: p.item?.local ?? '', ativo: p.item ? !!p.item.ativo : true }))
  const campo = (chave: 'sku' | 'nome' | 'unidade' | 'categoria' | 'local', rotulo: string) => <Campo rotulo={rotulo}>{(id) => <input id={id} value={f[chave]} onChange={(e) => setF({ ...f, [chave]: e.target.value })} />}</Campo>
  return (
    <Dialogo titulo={p.item ? 'Editar item' : 'Novo item'} aoFechar={p.aoFechar} pe={<Botao tipo="primario" disabled={![f.sku, f.nome, f.unidade, f.categoria].every((x) => x.trim())} onClick={async () => {
      let id = p.item?.id ?? 0
      if (await agir(async () => { if (id) await api(`/api/itens/${id}`, 'PUT', f); else id = (await api<{ id: number }>('/api/itens', 'POST', f)).id }, 'Item gravado')) p.aoGravar(id)
    }}>Gravar</Botao>}>
      {campo('nome', 'Nome')}
      <div className="grade g2">{campo('sku', 'Código')}{campo('categoria', 'Categoria')}{campo('unidade', 'Unidade')}{campo('local', 'Local')}</div>
      {p.item && <label className="linha-flex"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />Ativo</label>}
    </Dialogo>
  )
}
