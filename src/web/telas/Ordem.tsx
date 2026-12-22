import { useState } from 'react'
import { RESOLUCOES, conferir, type Resolucao, type TipoDivergencia } from '../../core/recebimento.ts'
import { diasEntre } from '../../core/tempo.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Selo, Tabela, Topo, avisar } from '../kit/ui.tsx'
import { CampoDinheiro, CampoInteiro, Status, agir, agoraNoCampo, campoParaInstante, diaCurto, plural, quando, useNome } from '../util.tsx'

interface Linha { id: number; item_id: number; nome: string; sku: string; unidade: string; qtd: number; preco: number; recebida: number; baixada: number; pendente: number; multiplo: number; minimo: number }
interface Recebido { id: number; nota: string; frete: number; recebido_em: string; conferente: string; estornado_em: string | null; itens: { ordem_item_id: number; nome: string; unidade: string; qtd_entrada: number; preco_nota: number }[] }
interface Dados {
  id: number; fornecedor: string; email: string; telefone: string; pedido_minimo: number; status: string; hoje: string; criada_em: string; enviada_em: string | null; prevista: string | null; frete: number; cotacao_id: number | null
  itens: Linha[]; recebimentos: Recebido[]
  divergencias: { id: number; tipo: TipoDivergencia; qtd: number; valor: number; resolucao: Resolucao | null; nome: string; unidade: string; nota: string }[]
}
const DIVERGENCIA: Record<TipoDivergencia, string> = { falta: 'Falta', avaria: 'Avaria', sobra: 'Sobra', preco: 'Preço' }
const RESOLUCAO: Record<Resolucao, [string, string]> = { credito: ['Crédito', 'Crédito'], reposicao: ['Repor', 'Reposição'], aceita: ['Aceitar', 'Aceita'], devolvida: ['Devolver', 'Devolvida'] }

export function Ordem({ id }: { id: string }) {
  const { dados: o, recarregar, ...estado } = useDados<Dados>(`/api/ordens/${id}`)
  const [recebendo, setRecebendo] = useState(false)
  const [estornando, setEstornando] = useState<Recebido | null>(null)
  if (!o) return <><Topo titulo={`Ordem ${id}`} /><Estado {...estado}>{null}</Estado></>
  const acao = async (fn: () => Promise<unknown>, ok: string) => { const deu = await agir(fn, ok); if (deu) void recarregar(); return deu }
  const mudarStatus = (passo: string, ok: string) => acao(() => api(`/api/ordens/${o.id}/${passo}`, 'POST'), ok)
  const total = o.itens.reduce((s, i) => s + i.qtd * i.preco, 0)
  const aberta = o.status === 'enviada' || o.status === 'parcial'
  const atraso = aberta && o.prevista ? diasEntre(o.prevista, o.hoje) : 0
  const copiar = async () => {
    const texto = [`Pedido ${o.id}`, ...o.itens.map((i) => `${i.sku}  ${i.nome}: ${i.qtd} ${i.unidade} a ${dinheiro(i.preco)}`), `Total: ${dinheiro(total + o.frete)}`].join('\n')
    try { await navigator.clipboard.writeText(texto); avisar('Pedido copiado') } catch { avisar('O navegador não deixou copiar', 'ruim') }
  }

  return (
    <>
      <Topo titulo={`Ordem ${o.id}`} sub={<>{o.fornecedor}, {o.email}{o.cotacao_id && <>, <a href={`#/cotacoes/${o.cotacao_id}`}>cotação {o.cotacao_id}</a></>}</>}>
        <Status de={o.status} />
        <Botao onClick={copiar}>Copiar pedido</Botao>
        {(o.status === 'rascunho' || o.status === 'enviada') && <Botao tipo="perigo" onClick={() => mudarStatus('cancelar', 'Ordem cancelada')}>Cancelar</Botao>}
        {o.status === 'parcial' && <Botao onClick={() => mudarStatus('encerrar', 'Ordem encerrada')}>Encerrar saldo</Botao>}
        {o.status === 'rascunho' && <Botao tipo="primario" onClick={() => mudarStatus('enviar', 'Ordem enviada')}>Marcar enviada</Botao>}
        {aberta && <Botao tipo="primario" onClick={() => setRecebendo(true)}>Receber</Botao>}
      </Topo>
      <ol className="etapas">
        <li className="feita"><b>Criada</b><small>{quando(o.criada_em)}</small></li>
        <li className={o.enviada_em ? 'feita' : ''}><b>Enviada</b><small>{o.enviada_em ? quando(o.enviada_em) : ''}</small></li>
        {o.recebimentos.filter((r) => !r.estornado_em).map((r) => <li key={r.id} className="feita"><b>Nota {r.nota}</b><small>{quando(r.recebido_em)}</small></li>)}
        {aberta && <li className={atraso > 0 ? 'atrasada' : ''}><b>{atraso > 0 ? `Atrasada ${plural(atraso, 'dia', 'dias')}` : 'Prevista'}</b><small>{o.prevista && diaCurto(o.prevista)}</small></li>}
      </ol>
      {o.divergencias.length > 0 && (
        <Cartao titulo="Divergências"><Tabela linhas={o.divergencias} chave={(d) => d.id} colunas={[
          { titulo: 'Item', ver: (d) => <>{d.nome}<small>nota {d.nota}</small></> },
          { titulo: 'Tipo', ver: (d) => <Selo tom={d.resolucao ? 'neutro' : 'ruim'}>{DIVERGENCIA[d.tipo]}</Selo> },
          { titulo: 'Quantidade', num: true, ver: (d) => `${numero(d.qtd)} ${d.unidade}` },
          { titulo: 'Valor', num: true, ver: (d) => dinheiro(d.valor) },
          { titulo: 'Resolução', ver: (d) => d.resolucao ? RESOLUCAO[d.resolucao][1] : <span className="linha-flex">{RESOLUCOES[d.tipo].map((r) => <Botao key={r} pequeno onClick={() => acao(() => api(`/api/divergencias/${d.id}/resolver`, 'POST', { resolucao: r }), 'Divergência resolvida')}>{RESOLUCAO[r][0]}</Botao>)}</span> },
        ]} /></Cartao>
      )}
      {o.status === 'rascunho' ? <Rascunho key={o.id} o={o} aoGravar={(frete, itens) => acao(() => api(`/api/ordens/${o.id}`, 'PUT', { frete, itens }), 'Ordem gravada')} /> : (
        <Cartao titulo="Itens" acao={<strong>{dinheiro(total + o.frete)}{o.frete > 0 && <small className="mudo"> com {dinheiro(o.frete)} de frete</small>}</strong>}>
          <Tabela linhas={o.itens} chave={(i) => i.id} colunas={[
            { titulo: 'Item', ver: (i) => <a href={`#/estoque/${i.item_id}`}>{i.nome}</a> },
            { titulo: 'Pedido', num: true, ver: (i) => `${numero(i.qtd)} ${i.unidade}` },
            { titulo: 'Recebido', num: true, ver: (i) => <>{numero(i.recebida)}{i.baixada > 0 && <small>{numero(i.baixada)} em crédito</small>}</> },
            { titulo: 'Falta', num: true, ver: (i) => i.pendente && aberta ? <b>{numero(i.pendente)}</b> : numero(i.pendente) },
            { titulo: 'Preço', num: true, ver: (i) => dinheiro(i.preco) },
            { titulo: 'Total', num: true, ver: (i) => dinheiro(i.qtd * i.preco) },
          ]} />
        </Cartao>
      )}
      {o.recebimentos.length > 0 && (
        <Cartao titulo="Recebimentos"><Tabela linhas={o.recebimentos} chave={(r) => r.id} colunas={[
          { titulo: 'Nota', ver: (r) => <strong className={r.estornado_em ? 'riscado' : ''}>{r.nota}</strong> },
          { titulo: 'Recebida', ver: (r) => <>{quando(r.recebido_em)}<small>{r.conferente}</small></> },
          { titulo: 'Entrou no estoque', ver: (r) => r.itens.filter((i) => i.qtd_entrada).map((i) => <div key={i.ordem_item_id}>{numero(i.qtd_entrada)} {i.unidade}, {i.nome}</div>) },
          { titulo: 'Frete', num: true, ver: (r) => dinheiro(r.frete) },
          { titulo: '', ver: (r) => r.estornado_em ? <Selo>Estornado</Selo> : o.status !== 'encerrada' && <Botao pequeno tipo="perigo" onClick={() => setEstornando(r)}>Estornar</Botao> },
        ]} /></Cartao>
      )}
      {recebendo && <Receber o={o} aoFechar={() => setRecebendo(false)} aoGravar={() => { setRecebendo(false); void recarregar() }} />}
      {estornando && <Estornar titulo={`Estornar a nota ${estornando.nota}`} aoFechar={() => setEstornando(null)} aoConfirmar={async (autor) => {
        if (await acao(() => api(`/api/recebimentos/${estornando.id}/estornar`, 'POST', { autor }), 'Recebimento estornado')) setEstornando(null)
      }} />}
    </>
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

function Rascunho({ o, aoGravar }: { o: Dados; aoGravar: (frete: number, itens: { id: number; qtd: number; preco: number }[]) => Promise<boolean> }) {
  const [frete, setFrete] = useState<number | null>(o.frete)
  const [itens, setItens] = useState<{ id: number; qtd: number | null; preco: number | null }[]>(() => o.itens.map(({ id, qtd, preco }) => ({ id, qtd, preco })))
  const trocar = (id: number, x: object) => setItens((l) => l.map((i) => i.id === id ? { ...i, ...x } : i))
  const produtos = itens.reduce((s, i) => s + (i.qtd ?? 0) * (i.preco ?? 0), 0)
  const mudou = frete !== o.frete || itens.length !== o.itens.length || itens.some((i) => { const a = o.itens.find((x) => x.id === i.id)!; return a.qtd !== i.qtd || a.preco !== i.preco })
  const valido = frete !== null && itens.length > 0 && itens.every((i) => i.qtd && i.preco)
  const falta = o.pedido_minimo - produtos
  return (
    <Cartao titulo="Itens" acao={<Botao pequeno tipo="primario" disabled={!mudou || !valido} onClick={() => aoGravar(frete!, itens as { id: number; qtd: number; preco: number }[])}>Gravar</Botao>}>
      <Tabela linhas={itens} chave={(i) => i.id} colunas={[
        { titulo: 'Item', ver: (i) => { const a = o.itens.find((x) => x.id === i.id)!; return <>{a.nome}<small>caixa de {a.multiplo}, mínimo {a.minimo}</small></> } },
        { titulo: 'Quantidade', num: true, ver: (i) => { const a = o.itens.find((x) => x.id === i.id)!; return <CampoInteiro rotulo={`Quantidade de ${a.nome}`} min={a.multiplo} passo={a.multiplo} valor={i.qtd} aoMudar={(qtd) => trocar(i.id, { qtd })} /> } },
        { titulo: 'Preço', num: true, ver: (i) => <CampoDinheiro rotulo="Preço" valor={i.preco} aoMudar={(preco) => trocar(i.id, { preco })} /> },
        { titulo: 'Total', num: true, ver: (i) => dinheiro((i.qtd ?? 0) * (i.preco ?? 0)) },
        { titulo: '', ver: (i) => itens.length > 1 && <Botao pequeno tipo="fantasma" aria-label="Tirar da ordem" onClick={() => setItens((l) => l.filter((x) => x.id !== i.id))}>×</Botao> },
      ]} />
      <div className="fecho fecho-dentro">
        <label className="linha-flex">Frete <CampoDinheiro valor={frete} aoMudar={setFrete} /></label>
        <strong>{dinheiro(produtos + (frete ?? 0))}</strong>
        {falta > 0 && <span className="tom-aviso">faltam {dinheiro(falta)} para o mínimo</span>}
      </div>
    </Cartao>
  )
}

function Receber({ o, aoFechar, aoGravar }: { o: Dados; aoFechar: () => void; aoGravar: () => void }) {
  const [nome, setNome] = useNome()
  const [nota, setNota] = useState('')
  const [data, setData] = useState(agoraNoCampo)
  const [frete, setFrete] = useState<number | null>(0)
  const [linhas, setLinhas] = useState(() => o.itens.filter((i) => i.pendente > 0).map((i) => ({
    ordemItemId: i.id, pendente: i.pendente, precoOrdem: i.preco, qtdNota: i.pendente as number | null, qtdContada: null as number | null, qtdAvariada: 0 as number | null, precoNota: i.preco as number | null, aceitarSobra: false,
  })))
  const trocar = (id: number, x: object) => setLinhas((l) => l.map((i) => i.ordemItemId === id ? { ...i, ...x } : i))
  const completas = linhas.every((l) => l.qtdNota !== null && l.qtdContada !== null && l.qtdAvariada !== null && l.precoNota)
  let resultado: ReturnType<typeof conferir> | undefined
  let erro = ''
  if (completas) try { resultado = conferir(linhas as Parameters<typeof conferir>[0], frete ?? 0) } catch (e) { erro = (e as Error).message }
  return (
    <Dialogo largo titulo={`Receber a ordem ${o.id}`} aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!resultado || !nota.trim() || !nome.trim() || !data || frete === null} onClick={async () => {
      if (await agir(() => api(`/api/ordens/${o.id}/recebimentos`, 'POST', {
        nota, conferente: nome, frete, recebidoEm: campoParaInstante(data), linhas: linhas.map(({ pendente: _, precoOrdem: __, ...l }) => l),
      }), 'Recebimento lançado')) aoGravar()
    }}>Lançar no estoque</Botao>}>
      <div className="grade g4">
        <Campo rotulo="Nota">{(id) => <input id={id} value={nota} onChange={(e) => setNota(e.target.value)} />}</Campo>
        <Campo rotulo="Chegou em">{(id) => <input id={id} type="datetime-local" value={data} max={agoraNoCampo()} onChange={(e) => setData(e.target.value)} />}</Campo>
        <Campo rotulo="Frete">{(id) => <CampoDinheiro id={id} valor={frete} aoMudar={setFrete} />}</Campo>
        <Campo rotulo="Quem conferiu">{(id) => <input id={id} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
      </div>
      <div className="rolagem"><table className="conferencia">
        <thead><tr><th>Item</th><th className="num">Falta</th><th>Na nota</th><th>Contado</th><th>Avariado</th><th>Preço da nota</th></tr></thead>
        <tbody>{linhas.map((l) => {
          const i = o.itens.find((x) => x.id === l.ordemItemId)!
          const avisos = resultado?.divergencias.filter((d) => d.ordemItemId === l.ordemItemId) ?? []
          return (
            <tr key={l.ordemItemId}><td>{i.nome}
              {avisos.length > 0 && <span className="linha-flex">{avisos.map((d) => <Selo key={d.tipo} tom="aviso">{DIVERGENCIA[d.tipo]} {d.tipo === 'preco' ? dinheiro(d.valor) : d.qtd}</Selo>)}
                {avisos.some((d) => d.tipo === 'sobra') && <label className="linha-flex"><input type="checkbox" checked={l.aceitarSobra} onChange={(e) => trocar(l.ordemItemId, { aceitarSobra: e.target.checked })} />Aceitar</label>}</span>}</td>
              <td className="num">{l.pendente}</td>
              <td><CampoInteiro rotulo={`Na nota, ${i.nome}`} valor={l.qtdNota} aoMudar={(qtdNota) => trocar(l.ordemItemId, { qtdNota })} /></td>
              <td><CampoInteiro rotulo={`Contado, ${i.nome}`} valor={l.qtdContada} aoMudar={(qtdContada) => trocar(l.ordemItemId, { qtdContada })} /></td>
              <td><CampoInteiro rotulo={`Avariado, ${i.nome}`} valor={l.qtdAvariada} aoMudar={(qtdAvariada) => trocar(l.ordemItemId, { qtdAvariada })} /></td>
              <td><CampoDinheiro rotulo={`Preço da nota, ${i.nome}`} valor={l.precoNota} aoMudar={(precoNota) => trocar(l.ordemItemId, { precoNota })} /></td></tr>
          )
        })}</tbody>
      </table></div>
      {erro && <p className="tom-ruim">{erro}</p>}
      {resultado && <p className="mudo">Entram {numero(resultado.entradas.reduce((s, e) => s + e.qtd, 0))} unidades, custo de {dinheiro(resultado.entradas.reduce((s, e) => s + e.custo, 0))} com frete.</p>}
    </Dialogo>
  )
}
