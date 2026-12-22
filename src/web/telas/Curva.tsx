import { useDados } from '../kit/api.ts'
import { dinheiro, pct } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Cartao, Estado, Tabela, Topo, Vazio } from '../kit/ui.tsx'
import type { Resumida } from '../regua.tsx'
import type { Parametros } from '../../server/analise.ts'
import { Classe, decimal, plural } from '../util.tsx'

const L = 900
const A = 300
export function Curva() {
  const { dados, ...estado } = useDados<{ itens: Resumida[] }>('/api/itens')
  const { dados: par } = useDados<Parametros>('/api/parametros')
  const itens = (dados?.itens ?? []).filter((i) => i.ativo).sort((a, b) => b.abc.valor - a.abc.valor || a.id - b.id)
  const total = itens.reduce((s, i) => s + i.abc.valor, 0)
  const estoque = itens.reduce((s, i) => s + i.valor, 0)
  const passo = L / Math.max(1, itens.length)
  const y = (f: number) => A - f * A
  return (
    <>
      <Topo titulo="Curva ABC" sub={par && `Consumo ao custo médio nos últimos ${par.janela_dias} dias`} />
      <Estado {...estado}>
        {total === 0 ? <Cartao><Vazio>Nenhuma venda no período</Vazio></Cartao> : <>
          <div className="classes">{(['A', 'B', 'C'] as const).map((c) => {
            const da = itens.filter((i) => i.abc.classe === c)
            const consumo = da.reduce((s, i) => s + i.abc.valor, 0)
            const parado = da.reduce((s, i) => s + i.valor, 0)
            return (
              <section key={c} className={`cartao bloco-classe bloco-${c}`}>
                <header><Classe de={c} /><h2>{plural(da.length, 'item', 'itens')}</h2>{par && <small className="mudo">{decimal(par[`nivel_${c.toLowerCase() as 'a' | 'b' | 'c'}`], 0)}% de serviço</small>}</header>
                {[['do consumo', consumo / total], ['do estoque', estoque ? parado / estoque : 0]].map(([r, f]) => <div key={r} className="medida"><i style={{ width: `${Number(f) * 100}%` }} /><span><b>{pct(Number(f), 0)}</b> {r}</span></div>)}
              </section>
            )
          })}</div>
          <Cartao titulo="Acumulado do consumo">
            <div className="rolagem"><svg className="pareto" viewBox={`-44 -8 ${L + 52} ${A + 46}`} role="img" aria-label={`Curva ABC de ${itens.length} itens`}>
              {[0, 0.5, 1].map((f) => <g key={f}><line x1="0" x2={L} y1={y(f)} y2={y(f)} /><text x="-8" y={y(f) + 4} textAnchor="end">{pct(f, 0)}</text></g>)}
              {par && [par.corte_a / 100, par.corte_b / 100].map((f) => <g key={f} className="corte"><line x1="0" x2={L} y1={y(f)} y2={y(f)} /><text x={L} y={y(f) + 13} textAnchor="end">{pct(f, 0)}</text></g>)}
              {itens.map((i, k) => <rect key={i.id} className={`barra-${i.abc.classe}`} x={k * passo + 3} width={passo - 6} y={y(i.abc.fracao)} height={i.abc.fracao * A} rx="2"><title>{`${i.nome}: ${dinheiro(i.abc.valor)}, ${pct(i.abc.fracao)}`}</title></rect>)}
              <path d={`M0,${A}${itens.map((i, k) => `L${(k + 1) * passo},${y(i.abc.acumulado)}`).join('')}`} />
              {itens.map((i, k) => <text key={i.id} className="codigo" x={(k + 0.5) * passo} y={A + 16} textAnchor="middle">{i.sku.split('-').map((s, n) => <tspan key={n} x={(k + 0.5) * passo} dy={n * 12}>{s}</tspan>)}</text>)}
            </svg></div>
          </Cartao>
          <Cartao><Tabela linhas={itens} chave={(i) => i.id} aoAbrir={(i) => ir(`/estoque/${i.id}`)} colunas={[
            { titulo: 'Item', ver: (i) => <a className="item-nome" href={`#/estoque/${i.id}`}><Classe de={i.abc.classe} /><span>{i.nome}<small>{i.sku}</small></span></a> },
            { titulo: 'Consumo', num: true, ver: (i) => dinheiro(i.abc.valor) },
            { titulo: 'Parte', num: true, ver: (i) => pct(i.abc.fracao) },
            { titulo: 'Acumulado', num: true, ver: (i) => pct(i.abc.acumulado) },
            { titulo: 'Em estoque', num: true, ver: (i) => dinheiro(i.valor) },
          ]} /></Cartao>
        </>}
      </Estado>
    </>
  )
}
