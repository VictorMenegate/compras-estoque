import { useState } from 'react'
import { fatorDeServico } from '../../core/reposicao.ts'
import type { Parametros } from '../../server/analise.ts'
import { api, useDados } from '../kit/api.ts'
import { Botao, Estado, Topo } from '../kit/ui.tsx'
import { CampoInteiro, agir, decimal } from '../util.tsx'

export function Regras() {
  const { dados, recarregar, ...estado } = useDados<Parametros>('/api/parametros')
  return <div className="pagina"><Topo titulo="Regras" /><Estado {...estado}>{dados && <Formulario key={JSON.stringify(dados)} inicial={dados} aoGravar={recarregar} />}</Estado></div>
}

function Formulario({ inicial, aoGravar }: { inicial: Parametros; aoGravar: () => void }) {
  const [p, setP] = useState(inicial)
  const mudar = (x: Partial<Record<keyof Parametros, number | string | null>>) => setP((a) => ({ ...a, ...x }) as Parametros)
  const niveis = [['A', 'nivel_a'], ['B', 'nivel_b'], ['C', 'nivel_c']] as const
  const valido = p.janela_dias >= 14 && p.corte_a > 0 && p.corte_a < p.corte_b && p.corte_b <= 100 && niveis.every(([, k]) => p[k] >= 50 && p[k] <= 99.9)
  const mudou = JSON.stringify(p) !== JSON.stringify(inicial)
  const a = Math.min(100, Math.max(0, p.corte_a || 0))
  const b = Math.min(100, Math.max(a, p.corte_b || 0))
  const faixas = { A: ['Do começo até', a, 'corte_a'], B: ['Daí até', b - a, 'corte_b'], C: ['O resto', 100 - b, null] } as const
  return (
    <form className="regras" onSubmit={async (e) => { e.preventDefault(); if (await agir(() => api('/api/parametros', 'PUT', p), 'Regras gravadas')) aoGravar() }}>
      <section>
        <h2>Classes</h2>
        <div>
          <div className="corte" aria-hidden="true">{niveis.map(([c]) => <span key={c} className={`corte-${c}`} style={{ width: `${faixas[c][1]}%` }}>{faixas[c][1] > 4 && c}</span>)}</div>
          <div className="classes">{niveis.map(([c, k]) => {
            const [texto, , corte] = faixas[c]
            return (
              <fieldset key={c}><legend>Classe {c}</legend>
                <label className="frase">{texto} {corte ? <><CampoInteiro rotulo={`Classe ${c} até, em %`} min={1} valor={p[corte]} aoMudar={(v) => mudar({ [corte]: v })} /><span>% do consumo</span></> : 'do consumo'}</label>
                <label className="nivel"><strong>{decimal(p[k], p[k] % 1 ? 1 : 0)}%</strong> das vezes sem faltar
                  <input type="range" min="50" max="99.5" step="0.5" value={p[k]} aria-label={`Nível de serviço da classe ${c}`} onChange={(e) => mudar({ [k]: Number(e.target.value) })} />
                  <small className="mudo">segurança de {decimal(p[k] >= 50 && p[k] < 100 ? fatorDeServico(p[k] / 100) : 0, 2)} desvios</small></label>
              </fieldset>
            )
          })}</div>
        </div>
      </section>
      <section><h2>Demanda</h2><label className="frase">Média dos últimos <CampoInteiro rotulo="Dias de venda na média" min={14} valor={p.janela_dias} aoMudar={(v) => mudar({ janela_dias: v })} /> dias de venda</label></section>
      <section><h2>Fechamento</h2><div className="frase"><label htmlFor="fechado">Nada é lançado nem estornado até</label> <input id="fechado" type="date" value={p.fechado_ate ?? ''} onChange={(e) => mudar({ fechado_ate: e.target.value || null })} /></div></section>
      <Botao type="submit" tipo="primario" disabled={!valido || !mudou}>Gravar</Botao>
    </form>
  )
}
