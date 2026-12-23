import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Campo, Dialogo, Estado, Nota, Topo, Vazio } from '../kit/ui.tsx'
import type { Montagem } from '../montagem.ts'
import { Pote } from '../pote.tsx'
import { Conta, Eixo, Legenda, Regua, type Resumida } from '../regua.tsx'
import { CampoInteiro, Classe, SITUACAO, agir, daqui, plural, useNome } from '../util.tsx'

type Aba = 'todos' | 'comprar' | 'andamento'
type Modo = 'prateleira' | 'lista'
const emAndamento = (i: Resumida) => i.aCaminho > 0 || i.solicitacao !== null || i.rascunho !== null
const livre = (i: Resumida) => !!i.sugestao?.qtd && i.solicitacao === null && i.rascunho === null
/** Dias até acabar, contando o que chega a tempo. */
const acabaEm = (i: Resumida) => i.trechos.find((t) => t.tipo === 'falta')?.de ?? i.trechos.filter((t) => t.tipo !== 'compra').at(-1)?.ate ?? (i.saldo ? Infinity : 0)

export function Comprar({ montagem: m }: { montagem: Montagem }) {
  const { dados, recarregar, ...estado } = useDados<{ hoje: string; itens: Resumida[] }>('/api/itens')
  const [aba, setAba] = useState<Aba>('todos')
  const [modo, setModo] = useState<Modo>('prateleira')
  const [aberto, setAberto] = useState<number | null>(null)
  const [cotando, setCotando] = useState(false)
  const [gravando, setGravando] = useState(false)

  const itens = (dados?.itens ?? []).filter((i) => i.ativo && i.fornecedor)
  const listas: Record<Aba, Resumida[]> = { todos: itens, comprar: itens.filter(livre), andamento: itens.filter(emAndamento) }
  const qtd = (i: Resumida) => (i.id in m.quantidades ? m.quantidades[i.id]! : i.sugestao!.qtd)
  const loteCerto = (i: Resumida) => { const q = qtd(i); return !!q && q % i.fornecedor!.multiplo === 0 && q >= i.fornecedor!.minimo }
  const noPedido = (i: Resumida) => livre(i) && !m.fora.has(i.id)
  const marcados = listas.comprar.filter(noPedido)
  const total = (l: Resumida[]) => l.reduce((s, i) => s + (qtd(i) ?? 0) * i.fornecedor!.preco, 0)
  const pronto = marcados.length > 0 && marcados.every(loteCerto) && !gravando
  const semTempo = listas.comprar.filter((i) => i.diasDeFalta > 0).length

  const porFornecedor = (l: Resumida[]) => [...Map.groupBy(l, (i) => i.fornecedor!.id).values()]
    .map((g) => g.sort((a, b) => acabaEm(a) - acabaEm(b)))
    .sort((a, b) => acabaEm(a[0]!) - acabaEm(b[0]!))
  const criarOrdens = async () => {
    setGravando(true)
    const deu = await agir(() => api('/api/ordens', 'POST', { itens: marcados.map((i) => ({ itemId: i.id, fornecedorId: i.fornecedor!.id, qtd: qtd(i) })) }), 'Ordens em rascunho')
    setGravando(false)
    if (deu) { m.limpar(); ir('/ordens?aba=rascunho') }
  }
  const acao = (i: Resumida) => livre(i)
    ? <button type="button" className="por" aria-pressed={noPedido(i)} aria-label={`${i.nome} no pedido`} onClick={() => m.alternar(i.id)}><i aria-hidden="true" />{noPedido(i) ? `${numero(qtd(i) ?? 0)} no pedido` : `Pôr ${numero(qtd(i) ?? 0)}`}</button>
    : <Andamento item={i} />

  return (
    <div className="com-nota">
      <div className="pagina">
        <Topo titulo="O que comprar hoje" sub={dados && (listas.comprar.length ? <>{plural(listas.comprar.length, 'item', 'itens')} no ponto de pedido{semTempo > 0 && <>, <b className="tom-ruim">{semTempo} já sem tempo</b></>}</> : 'Nenhum item no ponto de pedido')}>
          <div className="chave" role="group" aria-label="Ver como">{(['prateleira', 'lista'] as const).map((x) => <button key={x} type="button" aria-pressed={modo === x} onClick={() => setModo(x)}>{x === 'lista' ? 'Lista' : 'Prateleira'}</button>)}</div>
        </Topo>
        <Estado {...estado}>
          <div className="barra-filtro">
            <Abas<Aba> atual={aba} aoTrocar={(a) => { setAba(a); setAberto(null) }} itens={[{ id: 'todos', rotulo: 'Todos', conta: listas.todos.length }, { id: 'comprar', rotulo: 'Para comprar', conta: listas.comprar.length }, { id: 'andamento', rotulo: 'Em andamento', conta: listas.andamento.length }]} />
            <Legenda potes={modo === 'prateleira'} />
          </div>
          {dados && !listas[aba].length && <Vazio>{aba === 'comprar' ? 'Tudo coberto por hoje' : 'Nada por aqui'}</Vazio>}
          {dados && modo === 'lista' && listas[aba].length > 0 && <div className="tempo tempo-topo"><Eixo hoje={dados.hoje} /></div>}
          {dados && porFornecedor(listas[aba]).map((linhas) => {
            const f = linhas[0]!.fornecedor!
            const detalhe = linhas.find((i) => i.id === aberto)
            const abrir = (i: Resumida) => setAberto(aberto === i.id ? null : i.id)
            return (
              <section key={f.id} className="fornecedor-bloco">
                <header><h2>{f.nome}</h2><span className="mudo">pedindo hoje, chega {daqui(dados.hoje, Math.ceil(f.prazo.media))}</span></header>
                {modo === 'prateleira' ? <>
                  <ul className="prateleira">{linhas.map((i) => (
                    <li key={i.id} data-aberto={aberto === i.id}>
                      <button type="button" className="pote-botao" aria-expanded={aberto === i.id} aria-label={`Ver a conta de ${i.nome}`} onClick={() => abrir(i)}><Pote item={i} compra={noPedido(i) ? qtd(i) ?? 0 : 0} /></button>
                      <div className="etiqueta"><a href={`#/estoque/${i.id}`}>{i.nome}</a><p><b>{numero(i.saldo)} {i.unidade}</b><Prazo item={i} hoje={dados.hoje} /></p>{acao(i)}</div>
                    </li>
                  ))}</ul>
                  {detalhe && <Detalhe item={detalhe} hoje={dados.hoje} aoFechar={() => setAberto(null)} />}
                </> : linhas.map((i) => (
                  <div key={i.id} className="tempo-item">
                    <div className="tempo">
                      <button type="button" className="tempo-nome" aria-expanded={aberto === i.id} onClick={() => abrir(i)}><Classe de={i.abc.classe} /><span><strong>{i.nome}</strong><small>{numero(i.saldo)} {i.unidade}, <Prazo item={i} hoje={dados.hoje} /></small></span></button>
                      <Regua trechos={i.trechos} hoje={dados.hoje} />
                      <div className="tempo-acao">{acao(i)}</div>
                    </div>
                    {aberto === i.id && <Detalhe semRegua item={i} hoje={dados.hoje} aoFechar={() => setAberto(null)} />}
                  </div>
                ))}
              </section>
            )
          })}
        </Estado>
      </div>
      <Nota titulo="Pedido em montagem" total={dinheiro(total(marcados))} resumo={`${plural(marcados.length, 'item', 'itens')}, ${plural(new Set(marcados.map((i) => i.fornecedor!.id)).size, 'fornecedor', 'fornecedores')}`}
        acoes={<><Botao tipo="primario" disabled={!pronto} onClick={criarOrdens}>Criar ordens</Botao><Botao disabled={!pronto} onClick={() => setCotando(true)}>Pedir cotação</Botao></>}>
        {!marcados.length && dados && <p className="nota-vazia">Nada no pedido</p>}
        {porFornecedor(listas.comprar).map((g) => g.filter(noPedido)).filter((l) => l.length).map((l) => {
          const f = l[0]!.fornecedor!
          const falta = f.pedidoMinimo - total(l)
          return (
            <section key={f.id} className="nota-grupo">
              <header><h3>{f.nome}</h3><b>{dinheiro(total(l))}</b></header>
              {falta > 0 && <p className="tom-ruim">faltam {dinheiro(falta)} para o mínimo</p>}
              <ul>{l.map((i) => (
                <li key={i.id}>
                  <CampoInteiro rotulo={`Quantidade de ${i.nome}`} valor={qtd(i)} passo={i.fornecedor!.multiplo} min={i.fornecedor!.multiplo} className={loteCerto(i) ? '' : 'errado'} aoMudar={(v) => m.mudarQtd(i.id, v)} />
                  <span>{i.nome}<small className={loteCerto(i) ? '' : 'tom-ruim'}>{loteCerto(i) ? dinheiro(qtd(i)! * i.fornecedor!.preco) : `caixa ${i.fornecedor!.multiplo}, mínimo ${i.fornecedor!.minimo}`}</small></span>
                  <button type="button" className="tirar" aria-label={`Tirar ${i.nome}`} onClick={() => m.alternar(i.id)}>×</button>
                </li>
              ))}</ul>
            </section>
          )
        })}
      </Nota>
      {cotando && <PedirCotacao itens={marcados.map((i) => ({ item: i, qtd: qtd(i)! }))} aoFechar={() => setCotando(false)} aoCriar={() => { setCotando(false); m.limpar(); void recarregar(); ir('/cotacoes') }} />}
    </div>
  )
}

function Detalhe({ item: i, hoje, semRegua, aoFechar }: { item: Resumida; hoje: string; semRegua?: boolean; aoFechar: () => void }) {
  return (
    <div className="detalhe">
      <header><h3>{i.nome}</h3><a href={`#/estoque/${i.id}`}>Abrir o item</a><Botao pequeno tipo="fantasma" className="fechar" aria-label="Fechar a conta" onClick={aoFechar}>×</Botao></header>
      {!semRegua && <div><Eixo hoje={hoje} /><Regua trechos={i.trechos} hoje={hoje} /></div>}
      <Conta item={i} />
    </div>
  )
}

function Prazo({ item: i, hoje }: { item: Resumida; hoje: string }) {
  if (i.situacao === 'parado') return <span>sem venda</span>
  if (i.saldo === 0) return <span className="tom-ruim">em falta</span>
  const falta = i.trechos.find((t) => t.tipo === 'falta')
  if (falta) return <span className="tom-ruim">acaba {daqui(hoje, falta.de)}</span>
  return <span>até {daqui(hoje, acabaEm(i))}</span>
}

function Andamento({ item: i }: { item: Resumida }) {
  const chega = i.chegadas[0]
  if (i.rascunho) return <a className="andando" href={`#/ordens/${i.rascunho}`}>Rascunho {i.rascunho}</a>
  if (chega) return <a className="andando" href={`#/ordens/${chega.ordemId}`}>+{numero(i.aCaminho)}, ordem {chega.ordemId}{chega.atraso > 0 && <b className="tom-ruim"> atrasada {chega.atraso} d</b>}</a>
  if (i.solicitacao) return <a className="andando" href="#/cotacoes">Em cotação</a>
  return <span className="andando mudo">{SITUACAO[i.situacao]![0]}</span>
}

function PedirCotacao(p: { itens: { item: Resumida; qtd: number }[]; aoFechar: () => void; aoCriar: () => void }) {
  const [nome, setNome] = useNome()
  const [observacao, setObservacao] = useState('')
  return (
    <Dialogo titulo="Pedir cotação" aoFechar={p.aoFechar} pe={<Botao tipo="primario" disabled={!nome.trim()} onClick={async () => {
      if (await agir(() => api('/api/solicitacoes', 'POST', { solicitante: nome, observacao, itens: p.itens.map((x) => ({ itemId: x.item.id, qtd: x.qtd })) }), 'Solicitação criada')) p.aoCriar()
    }}>Criar solicitação</Botao>}>
      <ul className="rol">{p.itens.map((x) => <li key={x.item.id}><span>{x.item.nome}</span><b>{numero(x.qtd)} {x.item.unidade}</b></li>)}</ul>
      <Campo rotulo="Solicitante">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
      <Campo rotulo="Observação">{(id) => <input id={id} value={observacao} onChange={(e) => setObservacao(e.target.value)} />}</Campo>
    </Dialogo>
  )
}
