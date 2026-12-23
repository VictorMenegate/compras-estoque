import { useDados } from '../kit/api.ts'
import { dinheiro, pct } from '../kit/formato.ts'
import { useLargura } from '../kit/graficos.tsx'
import { ir } from '../kit/rota.ts'
import { Estado, Tabela, Topo, Vazio } from '../kit/ui.tsx'
import type { Resumida } from '../regua.tsx'
import type { Parametros } from '../../server/analise.ts'
import { Classe, decimal, plural } from '../util.tsx'

const A = 330
export function Curva() {
  const { dados, ...estado } = useDados<{ itens: Resumida[] }>('/api/itens')
  const { dados: par } = useDados<Parametros>('/api/parametros')
  const itens = (dados?.itens ?? []).filter((i) => i.ativo).sort((a, b) => b.abc.valor - a.abc.valor || a.id - b.id)
  const total = itens.reduce((s, i) => s + i.abc.valor, 0)
  const estoque = itens.reduce((s, i) => s + i.valor, 0)
  const zonas = (['A', 'B', 'C'] as const).map((c) => ({ c, da: itens.filter((i) => i.abc.classe === c), de: itens.findIndex((i) => i.abc.classe === c) })).filter((z) => z.da.length)
  return (
    <div className="pagina">
      <Topo titulo="Curva ABC" sub={par && `Consumo ao custo médio nos últimos ${par.janela_dias} dias`} />
      <Estado {...estado}>
        {total === 0 ? <Vazio>Nenhuma venda no período</Vazio> : <>
          <div>
            <div className="zonas" style={{ gridTemplateColumns: zonas.map((z) => `${z.da.length}fr`).join(' ') }}>{zonas.map(({ c, da }) => (
              <section key={c} className={`zona zona-${c}`}>
                <h2>{c}</h2><p><b>{plural(da.length, 'item', 'itens')}</b>{par && <> com {decimal(par[`nivel_${c.toLowerCase() as 'a' | 'b' | 'c'}`], 0)}% de serviço</>}</p>
                <p><b>{pct(da.reduce((s, i) => s + i.abc.valor, 0) / total, 0)}</b> do consumo, <b>{pct(estoque ? da.reduce((s, i) => s + i.valor, 0) / estoque : 0, 0)}</b> do estoque</p>
              </section>
            ))}</div>
            <Pareto itens={itens} zonas={zonas.map((z) => ({ c: z.c, de: z.de, n: z.da.length }))} cortes={par ? [par.corte_a / 100, par.corte_b / 100] : []} />
          </div>
          <Tabela linhas={itens} chave={(i) => i.id} aoAbrir={(i) => ir(`/estoque/${i.id}`)} colunas={[
            { titulo: 'Item', ver: (i) => <a className="item-nome" href={`#/estoque/${i.id}`}><Classe de={i.abc.classe} /><span><strong>{i.nome}</strong><small>{i.sku}</small></span></a> },
            { titulo: 'Consumo', num: true, ver: (i) => dinheiro(i.abc.valor) },
            { titulo: 'Parte', num: true, ver: (i) => pct(i.abc.fracao) },
            { titulo: 'Acumulado', num: true, ver: (i) => pct(i.abc.acumulado) },
            { titulo: 'Em estoque', num: true, ver: (i) => dinheiro(i.valor) },
          ]} />
        </>}
      </Estado>
    </div>
  )
}

function Pareto({ itens, zonas, cortes }: { itens: Resumida[]; zonas: { c: string; de: number; n: number }[]; cortes: number[] }) {
  const [ref, L] = useLargura<HTMLDivElement>(1040)
  const passo = L / Math.max(1, itens.length)
  const vao = passo > 24 ? 4 : 1.5
  const y = (f: number) => A - f * A
  return (
    <div ref={ref}><svg className="pareto" viewBox={`0 0 ${L} ${passo > 30 ? A + 34 : A}`} role="img" aria-label={`Curva ABC de ${itens.length} itens`}>
      {zonas.map((z) => <rect key={z.c} className={`fundo-${z.c}`} x={z.de * passo} width={z.n * passo} y="0" height={A} />)}
      {cortes.map((f) => <g key={f}><line x1="0" x2={L} y1={y(f)} y2={y(f)} /><text x="8" y={y(f) + 16}>{pct(f, 0)} do consumo</text></g>)}
      {itens.map((i, k) => <a key={i.id} href={`#/estoque/${i.id}`} aria-label={i.nome}><rect className={`barra-${i.abc.classe}`} x={k * passo + vao} width={passo - vao * 2} y={y(i.abc.fracao)} height={i.abc.fracao * A}><title>{`${i.nome}: ${dinheiro(i.abc.valor)}, ${pct(i.abc.fracao)}`}</title></rect></a>)}
      <path d={`M0,${A}${itens.map((i, k) => `L${(k + 1) * passo},${y(i.abc.acumulado)}`).join('')}`} />
      {passo > 30 && itens.map((i, k) => <text key={i.id} className="codigo" x={(k + 0.5) * passo} y={A + 15} textAnchor="middle">{i.sku.split('-').map((s, n) => <tspan key={n} x={(k + 0.5) * passo} dy={n * 13}>{s}</tspan>)}</text>)}
    </svg></div>
  )
}
