import { useEffect, useRef } from 'react'
import { diasEntre } from '../../core/tempo.ts'
import { useDados } from '../kit/api.ts'
import { dinheiro } from '../kit/formato.ts'
import { ir, useRota } from '../kit/rota.ts'
import { Abas, Estado, Vazio } from '../kit/ui.tsx'
import { Status, diaCurto, plural } from '../util.tsx'
import { Ordem } from './Ordem.tsx'

export interface LinhaOrdem { id: number; fornecedor: string; status: string; criada_em: string; prevista: string | null; itens: number; total: number; frete: number; pedido: number; recebida: number; divergencias: number }
type Aba = 'abertas' | 'rascunho' | 'divergencias' | 'todas'
export const FILTROS: Record<Aba, (l: LinhaOrdem) => boolean> = {
  abertas: (l) => l.status === 'enviada' || l.status === 'parcial', rascunho: (l) => l.status === 'rascunho', divergencias: (l) => l.divergencias > 0, todas: () => true,
}

/** Lista e documento lado a lado; no celular, um de cada vez. */
export function Ordens({ id }: { id?: string }) {
  const { dados, recarregar, ...estado } = useDados<{ hoje: string; ordens: LinhaOrdem[] }>('/api/ordens')
  useEffect(() => { addEventListener('mudou', recarregar); return () => removeEventListener('mudou', recarregar) }, [recarregar])
  const pedida = useRota().busca.get('aba')
  const ordens = dados?.ordens ?? []
  const atual = ordens.find((o) => String(o.id) === id)
  const padrao = (atual ? (['rascunho', 'abertas'] as const).find((a) => FILTROS[a](atual)) ?? 'todas' : ordens.some(FILTROS.rascunho) ? 'rascunho' : 'abertas') satisfies Aba
  const aba: Aba = pedida && pedida in FILTROS ? pedida as Aba : padrao
  const lista = ordens.filter(FILTROS[aba])
  const mostrada = id ?? lista[0]?.id.toString()
  const conta = (a: Aba) => dados && ordens.filter(FILTROS[a]).length
  const marcada = useRef<HTMLAnchorElement>(null)
  useEffect(() => marcada.current?.scrollIntoView({ block: 'nearest' }), [mostrada, !dados])
  const chegada = (l: LinhaOrdem) => {
    if (!l.prevista || !FILTROS.abertas(l)) return null
    const d = diasEntre(dados!.hoje, l.prevista)
    return d < 0 ? <b className="tom-ruim">atrasada {plural(-d, 'dia', 'dias')}</b> : <>chega {d === 0 ? 'hoje' : diaCurto(l.prevista)}</>
  }
  const Titulo = id ? 'h2' : 'h1'
  return (
    <div className="mestre" data-detalhe={!!id}>
      <section className="mestre-lista" aria-label="Ordens de compra">
        <header><Titulo>Ordens</Titulo>
          <Abas<Aba> atual={aba} aoTrocar={(a) => ir(`/ordens?aba=${a}`)} itens={[
            { id: 'rascunho', rotulo: 'Rascunhos', conta: conta('rascunho') }, { id: 'abertas', rotulo: 'Enviadas', conta: conta('abertas') },
            { id: 'divergencias', rotulo: 'Divergência', conta: conta('divergencias') }, { id: 'todas', rotulo: 'Todas', conta: conta('todas') }]} />
        </header>
        <Estado {...estado}>
          {!lista.length && <Vazio>Nenhuma ordem</Vazio>}
          <ul>{lista.map((l) => (
            <li key={l.id}><a ref={String(l.id) === mostrada ? marcada : undefined} aria-current={String(l.id) === mostrada ? 'true' : undefined} data-escolhida={String(l.id) === id} href={`#/ordens/${l.id}?aba=${aba}`}>
              <strong>{l.id}</strong><span>{l.fornecedor}</span><b>{dinheiro((l.total ?? 0) + l.frete)}</b>
              <small><Status de={l.status} />{chegada(l)}{l.divergencias > 0 && <em className="tom-ruim">{plural(l.divergencias, 'divergência', 'divergências')}</em>}</small>
            </a></li>
          ))}</ul>
        </Estado>
      </section>
      {mostrada ? <Ordem key={mostrada} id={mostrada} voltar={`/ordens?aba=${aba}`} /> : <div className="folha-area" />}
    </div>
  )
}
