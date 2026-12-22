import type { ReactNode } from 'react'
import type { Trecho } from '../core/cobertura.ts'
import type { Analise } from '../server/analise.ts'
import { dinheiro, numero } from './kit/formato.ts'
import { daqui, decimal, plural } from './util.tsx'

export type Resumida = Omit<Analise, 'vendas'>
export const HORIZONTE = 75
const MARCAS = [0, 15, 30, 45, 60]
const NOMES: Record<Trecho['tipo'], string> = { estoque: 'Na prateleira', caminho: 'A caminho', falta: 'Falta', compra: 'Compra sugerida' }

export const Legenda = () => <ul className="legenda">{(['estoque', 'caminho', 'compra', 'falta'] as const).map((t) => <li key={t}><i className={`t-${t}`} />{NOMES[t]}</li>)}</ul>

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

const Passo = (p: { rotulo: string; valor: ReactNode; conta: ReactNode; forte?: boolean }) => (
  <div className={p.forte ? 'passo forte' : 'passo'}><dt>{p.rotulo}</dt><dd>{p.valor}</dd><small>{p.conta}</small></div>
)
/** A conta da sugestão, na ordem em que é feita. */
export function Conta({ item: i }: { item: Resumida }) {
  const s = i.sugestao
  const f = i.fornecedor
  if (!s || !f) return <p className="mudo">Sem fornecedor preferido com preço, não há o que calcular.</p>
  return (
    <div className="conta">
      <dl>
        <Passo rotulo="Vende por dia" valor={decimal(i.demanda.media)} conta={`± ${decimal(i.demanda.desvio)} em ${plural(i.demanda.amostras, 'dia', 'dias')}`} />
        <Passo rotulo="Fornecedor leva" valor={`${decimal(f.prazo.media)} dias`} conta={f.prazo.origem === 'historico' ? `± ${decimal(f.prazo.desvio)} em ${plural(f.prazo.amostras, 'entrega', 'entregas')}` : 'prazo combinado'} />
        <Passo rotulo="Segurança" valor={decimal(s.seguranca)} conta={`classe ${i.abc.classe}, ${decimal(i.nivel * 100, i.nivel * 100 % 1 ? 1 : 0)}% de serviço`} />
        <Passo rotulo="Ponto de pedido" valor={numero(s.ponto)} conta={`${decimal(s.consumoNoPrazo)} no prazo + segurança`} />
        <Passo rotulo="Posição" valor={numero(s.posicao)} conta={`${numero(i.saldo)} na loja + ${numero(i.aCaminho)} a caminho`} />
        <Passo rotulo="Alvo" valor={numero(s.alvo)} conta={`ponto + ${f.ciclo} dias de venda`} />
        <Passo forte rotulo="Comprar" valor={numero(s.qtd)} conta={s.necessidade ? `faltam ${numero(s.necessidade)}, caixa de ${f.multiplo}, mínimo ${f.minimo}` : 'posição acima do ponto'} />
      </dl>
      {(i.demanda.diasSemEstoque > 0 || i.demanda.amostras < 14) && (
        <p className="mudo">{i.demanda.diasSemEstoque > 0 && `${plural(i.demanda.diasSemEstoque, 'dia sem estoque ficou', 'dias sem estoque ficaram')} fora da média. `}{i.demanda.amostras < 14 && 'Pouco histórico: confira a quantidade.'}</p>
      )}
    </div>
  )
}
export const valorDaCompra = (i: Resumida, qtd: number) => dinheiro(qtd * (i.fornecedor?.preco ?? 0))
