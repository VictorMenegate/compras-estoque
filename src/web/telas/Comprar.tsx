import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Campo, Cartao, Dialogo, Estado, Topo, Vazio } from '../kit/ui.tsx'
import { Conta, Eixo, Legenda, Regua, type Resumida } from '../regua.tsx'
import { CampoInteiro, Classe, SeloSituacao, agir, daqui, plural, useNome } from '../util.tsx'

type Aba = 'comprar' | 'andamento' | 'todos'
const emAndamento = (i: Resumida) => i.aCaminho > 0 || i.solicitacao !== null || i.rascunho !== null
const livre = (i: Resumida) => !!i.sugestao?.qtd && i.solicitacao === null && i.rascunho === null
/** Dias até acabar, contando o que chega a tempo. */
const acabaEm = (i: Resumida) => i.trechos.find((t) => t.tipo === 'falta')?.de ?? i.trechos.filter((t) => t.tipo !== 'compra').at(-1)?.ate ?? (i.saldo ? Infinity : 0)

export function Comprar() {
  const { dados, recarregar, ...estado } = useDados<{ hoje: string; itens: Resumida[] }>('/api/itens')
  const [aba, setAba] = useState<Aba>('comprar')
  const [fora, setFora] = useState<Set<number>>(new Set())
  const [quantidades, setQuantidades] = useState<Record<number, number | null>>({})
  const [aberto, setAberto] = useState<number | null>(null)
  const [cotando, setCotando] = useState(false)
  const [gravando, setGravando] = useState(false)

  const itens = (dados?.itens ?? []).filter((i) => i.ativo && i.fornecedor)
  const listas: Record<Aba, Resumida[]> = { comprar: itens.filter(livre), andamento: itens.filter(emAndamento), todos: itens }
  const qtd = (i: Resumida) => (i.id in quantidades ? quantidades[i.id]! : i.sugestao!.qtd)
  const loteCerto = (i: Resumida) => { const q = qtd(i); return !!q && q % i.fornecedor!.multiplo === 0 && q >= i.fornecedor!.minimo }
  const marcados = listas.comprar.filter((i) => !fora.has(i.id))
  const total = (l: Resumida[]) => l.reduce((s, i) => s + (qtd(i) ?? 0) * i.fornecedor!.preco, 0)
  const pronto = marcados.length > 0 && marcados.every(loteCerto) && !gravando

  const grupos = [...Map.groupBy(listas[aba], (i) => i.fornecedor!.id).values()]
    .map((l) => l.sort((a, b) => acabaEm(a) - acabaEm(b)))
    .sort((a, b) => acabaEm(a[0]!) - acabaEm(b[0]!))
  const alternar = (id: number) => setFora((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n })
  const criarOrdens = async () => {
    setGravando(true)
    const deu = await agir(() => api('/api/ordens', 'POST', { itens: marcados.map((i) => ({ itemId: i.id, fornecedorId: i.fornecedor!.id, qtd: qtd(i) })) }), 'Ordens em rascunho')
    setGravando(false)
    if (deu) ir('/ordens?aba=rascunho')
  }

  return (
    <>
      <Topo titulo="O que comprar hoje" sub={dados && (listas.comprar.length ? `${plural(listas.comprar.length, 'item', 'itens')} no ponto de pedido, ${listas.comprar.filter((i) => i.diasDeFalta > 0).length} já sem tempo` : 'Nenhum item no ponto de pedido')}>
        <Legenda />
      </Topo>
      <Estado {...estado}>
        <Abas<Aba> atual={aba} aoTrocar={setAba} itens={[{ id: 'comprar', rotulo: 'Comprar', conta: listas.comprar.length }, { id: 'andamento', rotulo: 'Em andamento', conta: listas.andamento.length }, { id: 'todos', rotulo: 'Todos', conta: listas.todos.length }]} />
        {dados && !grupos.length && <Cartao><Vazio>{aba === 'comprar' ? 'Tudo coberto por hoje' : 'Nada por aqui'}</Vazio></Cartao>}
        {dados && grupos.length > 0 && (
          <section className="mesa">
            <div className="mesa-linha mesa-topo"><span /><span /><Eixo hoje={dados.hoje} /><span className="num">{aba === 'comprar' && 'Quantidade'}</span></div>
            {grupos.map((linhas) => {
              const f = linhas[0]!.fornecedor!
              const escolhidos = linhas.filter((i) => livre(i) && !fora.has(i.id))
              return (
                <div key={f.id} className="mesa-grupo">
                  <header>
                    <h2>{f.nome}</h2><span className="mudo">entrega em {Math.ceil(f.prazo.media)} dias, {daqui(dados.hoje, Math.ceil(f.prazo.media))}</span>
                    {aba === 'comprar' && <Minimo total={total(escolhidos)} minimo={f.pedidoMinimo} />}
                  </header>
                  {linhas.map((i) => (
                    <div key={i.id} className={`mesa-item ${fora.has(i.id) && aba === 'comprar' ? 'fora' : ''}`}>
                      <div className="mesa-linha">
                        {aba === 'comprar' ? <input type="checkbox" aria-label={`Comprar ${i.nome}`} checked={!fora.has(i.id)} onChange={() => alternar(i.id)} /> : <span />}
                        <button type="button" className="mesa-nome" aria-expanded={aberto === i.id} onClick={() => setAberto(aberto === i.id ? null : i.id)}>
                          <strong><Classe de={i.abc.classe} />{i.nome}</strong>
                          <small><Prazo item={i} hoje={dados.hoje} /></small>
                        </button>
                        <Regua trechos={i.trechos} hoje={dados.hoje} />
                        <div className="mesa-qtd">
                          {aba === 'comprar'
                            ? <><CampoInteiro rotulo={`Quantidade de ${i.nome}`} valor={qtd(i)} passo={i.fornecedor!.multiplo} min={i.fornecedor!.multiplo} className={loteCerto(i) ? '' : 'errado'} aoMudar={(v) => setQuantidades((q) => ({ ...q, [i.id]: v }))} />
                              <small>{loteCerto(i) ? dinheiro(qtd(i)! * i.fornecedor!.preco) : `caixa ${i.fornecedor!.multiplo}, mín. ${i.fornecedor!.minimo}`}</small></>
                            : <Andamento item={i} />}
                        </div>
                      </div>
                      {aberto === i.id && <div className="mesa-conta"><Conta item={i} /><a href={`#/estoque/${i.id}`}>Abrir o item</a></div>}
                    </div>
                  ))}
                </div>
              )
            })}
          </section>
        )}
        {aba === 'comprar' && listas.comprar.length > 0 && (
          <div className="cesta">
            <div><strong>{dinheiro(total(marcados))}</strong><span className="mudo">{plural(marcados.length, 'item', 'itens')}, {plural(new Set(marcados.map((i) => i.fornecedor!.id)).size, 'fornecedor', 'fornecedores')}</span></div>
            <Botao disabled={!pronto} onClick={() => setCotando(true)}>Pedir cotação</Botao>
            <Botao tipo="primario" disabled={!pronto} onClick={criarOrdens}>Criar ordens</Botao>
          </div>
        )}
      </Estado>
      {cotando && <PedirCotacao itens={marcados.map((i) => ({ item: i, qtd: qtd(i)! }))} aoFechar={() => setCotando(false)} aoCriar={() => { setCotando(false); void recarregar(); ir('/cotacoes') }} />}
    </>
  )
}

function Prazo({ item: i, hoje }: { item: Resumida; hoje: string }) {
  const tem = `${numero(i.saldo)} ${i.unidade}`
  if (i.situacao === 'parado') return <>{tem}, sem venda no período</>
  const atraso = Math.max(0, ...i.chegadas.map((c) => c.atraso))
  if (i.saldo === 0) return <><b className="tom-ruim">Em falta</b>{atraso > 0 && `, entrega atrasada ${atraso} d`}</>
  const falta = i.trechos.find((t) => t.tipo === 'falta')
  if (falta) return <>{tem}, <b className="tom-ruim">acaba em {daqui(hoje, falta.de)}</b></>
  return <>{tem}, dura até {daqui(hoje, acabaEm(i))}{atraso > 0 && <b className="tom-aviso">, entrega atrasada {atraso} d</b>}</>
}

function Andamento({ item: i }: { item: Resumida }) {
  if (i.rascunho) return <a href={`#/ordens/${i.rascunho}`}>Rascunho {i.rascunho}</a>
  if (i.chegadas[0]) return <><a href={`#/ordens/${i.chegadas[0].ordemId}`}>Ordem {i.chegadas[0].ordemId}</a><small>{numero(i.aCaminho)} {i.unidade}</small></>
  if (i.solicitacao) return <a href="#/cotacoes">Solicitação {i.solicitacao}</a>
  return <SeloSituacao de={i.situacao} saldo={i.saldo} />
}

function Minimo({ total, minimo }: { total: number; minimo: number }) {
  const falta = minimo - total
  return (
    <span className="minimo">
      <b>{dinheiro(total)}</b>
      {minimo > 0 && <><i className={falta > 0 ? 'curto' : ''}><i style={{ width: `${Math.min(100, (total / minimo) * 100)}%` }} /></i>
        <small className={falta > 0 ? 'tom-aviso' : 'mudo'}>{falta > 0 ? `faltam ${dinheiro(falta)} para o mínimo` : 'mínimo atingido'}</small></>}
    </span>
  )
}

function PedirCotacao(p: { itens: { item: Resumida; qtd: number }[]; aoFechar: () => void; aoCriar: () => void }) {
  const [nome, setNome] = useNome()
  const [observacao, setObservacao] = useState('')
  return (
    <Dialogo titulo="Pedir cotação" aoFechar={p.aoFechar} pe={<Botao tipo="primario" disabled={!nome.trim()} onClick={async () => {
      if (await agir(() => api('/api/solicitacoes', 'POST', { solicitante: nome, observacao, itens: p.itens.map((x) => ({ itemId: x.item.id, qtd: x.qtd })) }), 'Solicitação criada')) p.aoCriar()
    }}>Criar solicitação</Botao>}>
      <ul className="lista-simples">{p.itens.map((x) => <li key={x.item.id}><span>{x.item.nome}</span><b>{numero(x.qtd)} {x.item.unidade}</b></li>)}</ul>
      <Campo rotulo="Solicitante">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
      <Campo rotulo="Observação">{(id) => <input id={id} value={observacao} onChange={(e) => setObservacao(e.target.value)} />}</Campo>
    </Dialogo>
  )
}
