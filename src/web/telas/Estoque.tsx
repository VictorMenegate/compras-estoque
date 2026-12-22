import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Numeros, Tabela, Topo } from '../kit/ui.tsx'
import { Regua, type Resumida } from '../regua.tsx'
import { Classe, SeloSituacao, agir, plural } from '../util.tsx'

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Estoque() {
  const { dados, ...estado } = useDados<{ hoje: string; itens: Resumida[] }>('/api/itens')
  const [busca, setBusca] = useState('')
  const [classe, setClasse] = useState('')
  const [situacao, setSituacao] = useState('')
  const [novo, setNovo] = useState(false)
  const ativos = dados?.itens.filter((i) => i.ativo) ?? []
  const lista = (dados?.itens ?? []).filter((i) => (situacao === 'inativo' ? !i.ativo : i.ativo && (!situacao || i.situacao === situacao))
    && (!classe || i.abc.classe === classe) && semAcento(`${i.nome} ${i.sku} ${i.local}`).includes(semAcento(busca)))
  const excesso = ativos.filter((i) => i.situacao === 'excesso' || i.situacao === 'parado')
  return (
    <>
      <Topo titulo="Estoque"><Botao tipo="primario" onClick={() => setNovo(true)}>Novo item</Botao></Topo>
      <Estado {...estado}>
        <Numeros itens={[
          { rotulo: 'Valor em estoque', valor: dinheiro(ativos.reduce((s, i) => s + i.valor, 0)) },
          { rotulo: 'Em falta', valor: ativos.filter((i) => i.saldo === 0).length, nota: `de ${plural(ativos.length, 'item', 'itens')}` },
          { rotulo: 'Excesso ou sem venda', valor: dinheiro(excesso.reduce((s, i) => s + i.valor, 0)), nota: plural(excesso.length, 'item', 'itens') },
        ]} />
        <Cartao>
          <div className="filtros">
            <input type="search" aria-label="Buscar item" placeholder="Nome, código ou local" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select aria-label="Classe" value={classe} onChange={(e) => setClasse(e.target.value)}><option value="">Todas as classes</option>{['A', 'B', 'C'].map((c) => <option key={c} value={c}>Classe {c}</option>)}</select>
            <select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}><option value="">Toda situação</option><option value="falta">Vai faltar</option><option value="comprar">Comprar</option><option value="caminho">A caminho</option><option value="bom">Coberto</option><option value="excesso">Excesso</option><option value="parado">Sem venda</option><option value="inativo">Inativos</option></select>
          </div>
          <Tabela linhas={lista} chave={(i) => i.id} aoAbrir={(i) => ir(`/estoque/${i.id}`)} vazio="Nenhum item com esse filtro" colunas={[
            { titulo: 'Item', ver: (i) => <a className="item-nome" href={`#/estoque/${i.id}`}><Classe de={i.abc.classe} /><span>{i.nome}<small>{i.sku}, {i.local || 'sem local'}</small></span></a> },
            { titulo: 'Situação', ver: (i) => <SeloSituacao de={i.situacao} saldo={i.saldo} /> },
            { titulo: 'Cobertura', largura: '200px', ver: (i) => <Regua curta trechos={i.trechos.filter((t) => t.tipo !== 'compra')} hoje={dados!.hoje} /> },
            { titulo: 'Saldo', num: true, ver: (i) => <>{numero(i.saldo)} {i.unidade}{i.aCaminho > 0 && <small>+{numero(i.aCaminho)}</small>}</> },
            { titulo: 'Custo médio', num: true, ver: (i) => dinheiro(i.medio) },
            { titulo: 'Valor', num: true, ver: (i) => dinheiro(i.valor) },
          ]} />
        </Cartao>
      </Estado>
      {novo && <EditarItem aoFechar={() => setNovo(false)} aoGravar={(id) => ir(`/estoque/${id}`)} />}
    </>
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
