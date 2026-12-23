import type { ReactNode } from 'react'
import type { Trecho } from '../core/cobertura.ts'
import type { Analise } from '../server/analise.ts'
import { numero } from './kit/formato.ts'
import { daqui, decimal, plural } from './util.tsx'

export type Resumida = Omit<Analise, 'vendas'>
export const HORIZONTE = 75
const MARCAS = [0, 15, 30, 45, 60]
const NOMES: Record<Trecho['tipo'], string> = { estoque: 'Na prateleira', caminho: 'A caminho', falta: 'Falta', compra: 'Compra sugerida' }

export const Legenda = (p: { potes?: boolean }) => (
  <ul className="legenda">{(['estoque', 'caminho', 'compra', 'falta'] as const).filter((t) => !p.potes || t !== 'falta').map((t) => <li key={t}><i className={`t-${t}`} />{p.potes && t === 'compra' ? 'No pedido' : NOMES[t]}</li>)}
    {p.potes && <li><i className="t-ponto" />Ponto de pedido</li>}</ul>
)

export const Eixo = (p: { hoje: string }) => (
  <div className="eixo" aria-hidden="true">{MARCAS.map((d) => <span key={d} style={{ left: `${(d / HORIZONTE) * 100}%` }}><b>{d === 0 ? 'Hoje' : daqui(p.hoje, d)}</b>{d > 0 && <small>{d} dias</small>}</span>)}</div>
)

export function Regua(p: { trechos: Trecho[]; hoje: string; alta?: boolean; curta?: boolean }) {
  const visiveis = p.trechos.filter((t) => t.de < HORIZONTE)
  const resumo = visiveis.map((t) => `${NOMES[t.tipo]}: ${daqui(p.hoje, t.de)} a ${daqui(p.hoje, t.ate)}`).join('; ')
  return (
    <div className={`regua ${p.alta ? 'regua-alta' : ''}`} role="img" aria-label={resumo || 'Sem venda no período'}>
      {visiveis.map((t, i) => {
        const largura = ((Math.min(t.ate, HORIZONTE) - t.de) / HORIZONTE) * 100
        return (
          <i key={i} className={`t-${t.tipo} ${t.ate > HORIZONTE ? 'continua' : ''}`} title={`${NOMES[t.tipo]}: ${daqui(p.hoje, t.de)} a ${daqui(p.hoje, t.ate)}`}
            style={{ left: `${(t.de / HORIZONTE) * 100}%`, width: `${largura}%` }}>{largura > (p.curta ? 18 : 7) && <b>{decimal(t.ate - t.de, 0)} d</b>}</i>
        )
      })}
    </div>
  )
}

const Parcela = (p: { sinal?: string; valor: ReactNode; nome: string; conta: ReactNode; final?: boolean }) => (
  <div className={p.final ? 'parcela final' : 'parcela'}>{p.sinal && <i aria-hidden="true">{p.sinal}</i>}<dt>{p.nome}</dt><dd>{p.valor}</dd><small>{p.conta}</small></div>
)
/** A conta da sugestão escrita como conta: duas linhas, cada uma terminando no seu resultado. */
export function Conta({ item: i }: { item: Resumida }) {
  const s = i.sugestao
  const f = i.fornecedor
  if (!s || !f) return <p className="mudo">Sem fornecedor preferido com preço, não há o que calcular.</p>
  const nivel = i.nivel * 100
  return (
    <div className="conta">
      <dl>
        <Parcela valor={decimal(s.consumoNoPrazo)} nome="Venda no prazo" conta={<>{decimal(i.demanda.media)} ± {decimal(i.demanda.desvio)} por dia, em {plural(i.demanda.amostras, 'dia', 'dias')}<br />{decimal(f.prazo.media)}{f.prazo.origem === 'historico' ? ` ± ${decimal(f.prazo.desvio)} dias, em ${plural(f.prazo.amostras, 'entrega', 'entregas')}` : ' dias combinados'}</>} />
        <Parcela sinal="+" valor={decimal(s.seguranca)} nome="Segurança" conta={`classe ${i.abc.classe}, ${decimal(nivel, nivel % 1 ? 1 : 0)}% de serviço`} />
        <Parcela final sinal="=" valor={numero(s.ponto)} nome="Ponto de pedido" conta={`posição de hoje: ${numero(s.posicao)}`} />
      </dl>
      <dl>
        <Parcela valor={numero(s.alvo)} nome="Alvo" conta={`ponto + ${f.ciclo} dias de venda`} />
        <Parcela sinal="−" valor={numero(s.posicao)} nome="Posição" conta={`${numero(i.saldo)} na loja, ${numero(i.aCaminho)} a caminho`} />
        <Parcela final sinal="=" valor={numero(s.qtd)} nome="Comprar" conta={s.necessidade ? `faltam ${numero(s.necessidade)}, caixa de ${f.multiplo}, mínimo ${f.minimo}` : 'posição acima do ponto'} />
      </dl>
      {(i.demanda.diasSemEstoque > 0 || i.demanda.amostras < 14) && (
        <p className="mudo">{i.demanda.diasSemEstoque > 0 && `${plural(i.demanda.diasSemEstoque, 'dia sem estoque ficou', 'dias sem estoque ficaram')} fora da média. `}{i.demanda.amostras < 14 && 'Pouco histórico: confira a quantidade.'}</p>
      )}
    </div>
  )
}
