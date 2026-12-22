import { useState } from 'react'
import { fatorDeServico } from '../../core/reposicao.ts'
import type { Parametros } from '../../server/analise.ts'
import { api, useDados } from '../kit/api.ts'
import { Botao, Campo, Cartao, Estado, Topo } from '../kit/ui.tsx'
import { CampoInteiro, Classe, agir, decimal } from '../util.tsx'

export function Regras() {
  const { dados, recarregar, ...estado } = useDados<Parametros>('/api/parametros')
  return <><Topo titulo="Regras" /><Estado {...estado}>{dados && <Formulario key={JSON.stringify(dados)} inicial={dados} aoGravar={recarregar} />}</Estado></>
}

function Formulario({ inicial, aoGravar }: { inicial: Parametros; aoGravar: () => void }) {
  const [p, setP] = useState(inicial)
  const mudar = (x: Partial<Record<keyof Parametros, number | string | null>>) => setP((a) => ({ ...a, ...x }) as Parametros)
  const niveis = [['A', 'nivel_a'], ['B', 'nivel_b'], ['C', 'nivel_c']] as const
  const valido = p.janela_dias >= 14 && p.corte_a > 0 && p.corte_a < p.corte_b && p.corte_b <= 100 && niveis.every(([, k]) => p[k] >= 50 && p[k] <= 99.9)
  return (
    <form className="regras" onSubmit={async (e) => { e.preventDefault(); if (await agir(() => api('/api/parametros', 'PUT', p), 'Regras gravadas')) aoGravar() }}>
      <Cartao titulo="Nível de serviço">
        <div className="niveis">{niveis.map(([c, k]) => (
          <label key={k}><Classe de={c} /><input type="range" min="50" max="99.5" step="0.5" value={p[k]} aria-label={`Nível de serviço da classe ${c}`} onChange={(e) => mudar({ [k]: Number(e.target.value) })} />
            <b>{decimal(p[k], p[k] % 1 ? 1 : 0)}%</b><small className="mudo">{decimal(p[k] >= 50 && p[k] < 100 ? fatorDeServico(p[k] / 100) : 0, 2)} desvios</small></label>))}</div>
      </Cartao>
      <Cartao titulo="Demanda e curva ABC"><div className="grade g3">
        <Campo rotulo="Dias de venda na média">{(id) => <CampoInteiro id={id} min={14} valor={p.janela_dias} aoMudar={(v) => mudar({ janela_dias: v })} />}</Campo>
        <Campo rotulo="Classe A até, em %">{(id) => <CampoInteiro id={id} min={1} valor={p.corte_a} aoMudar={(v) => mudar({ corte_a: v })} />}</Campo>
        <Campo rotulo="Classe B até, em %">{(id) => <CampoInteiro id={id} min={2} valor={p.corte_b} aoMudar={(v) => mudar({ corte_b: v })} />}</Campo>
      </div></Cartao>
      <Cartao titulo="Fechamento"><Campo rotulo="Estoque fechado até" dica="Nada é lançado nem estornado até essa data">{(id) => <input id={id} type="date" value={p.fechado_ate ?? ''} onChange={(e) => mudar({ fechado_ate: e.target.value || null })} />}</Campo></Cartao>
      <Botao type="submit" tipo="primario" disabled={!valido}>Gravar</Botao>
    </form>
  )
}
