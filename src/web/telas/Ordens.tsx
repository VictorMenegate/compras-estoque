import { diasEntre } from '../../core/tempo.ts'
import { useDados } from '../kit/api.ts'
import { dinheiro } from '../kit/formato.ts'
import { ir, useRota } from '../kit/rota.ts'
import { Abas, Cartao, Estado, Selo, Tabela, Topo } from '../kit/ui.tsx'
import { Status, diaCurto, plural, quando } from '../util.tsx'

interface Linha { id: number; fornecedor: string; status: string; criada_em: string; prevista: string | null; itens: number; total: number; frete: number; pedido: number; recebida: number; divergencias: number }
type Aba = 'abertas' | 'rascunho' | 'divergencias' | 'todas'
const FILTROS: Record<Aba, (l: Linha) => boolean> = {
  abertas: (l) => l.status === 'enviada' || l.status === 'parcial', rascunho: (l) => l.status === 'rascunho', divergencias: (l) => l.divergencias > 0, todas: () => true,
}

export function Ordens() {
  const { dados, ...estado } = useDados<{ hoje: string; ordens: Linha[] }>('/api/ordens')
  const pedida = useRota().busca.get('aba')
  const aba: Aba = pedida && pedida in FILTROS ? pedida as Aba : 'abertas'
  const conta = (a: Aba) => dados?.ordens.filter(FILTROS[a]).length
  const chegada = (l: Linha) => {
    if (!l.prevista) return ''
    const d = diasEntre(dados!.hoje, l.prevista)
    if (!FILTROS.abertas(l)) return diaCurto(l.prevista)
    return <>{diaCurto(l.prevista)}<small>{d < 0 ? <b className="tom-ruim">atrasada {plural(-d, 'dia', 'dias')}</b> : d === 0 ? 'hoje' : `em ${plural(d, 'dia', 'dias')}`}</small></>
  }
  return (
    <>
      <Topo titulo="Ordens de compra" />
      <Abas<Aba> atual={aba} aoTrocar={(a) => ir(`/ordens?aba=${a}`)} itens={[
        { id: 'abertas', rotulo: 'A receber', conta: conta('abertas') }, { id: 'rascunho', rotulo: 'Rascunhos', conta: conta('rascunho') },
        { id: 'divergencias', rotulo: 'Com divergência', conta: conta('divergencias') }, { id: 'todas', rotulo: 'Todas', conta: conta('todas') }]} />
      <Cartao><Estado {...estado}>
        <Tabela linhas={dados?.ordens.filter(FILTROS[aba]) ?? []} chave={(l) => l.id} aoAbrir={(l) => ir(`/ordens/${l.id}`)} vazio="Nenhuma ordem" colunas={[
          { titulo: 'Ordem', ver: (l) => <a href={`#/ordens/${l.id}`}><strong>{l.id}</strong></a> },
          { titulo: 'Fornecedor', ver: (l) => <>{l.fornecedor}<small>criada {quando(l.criada_em)}</small></> },
          { titulo: 'Situação', ver: (l) => <span className="linha-flex"><Status de={l.status} />{l.divergencias > 0 && <Selo tom="ruim">{plural(l.divergencias, 'divergência', 'divergências')}</Selo>}</span> },
          { titulo: 'Chega', ver: chegada },
          { titulo: 'Recebido', largura: '130px', ver: (l) => <span className="progresso" title={`${l.recebida} de ${l.pedido}`}><i style={{ width: `${l.pedido ? Math.min(100, (l.recebida / l.pedido) * 100) : 0}%` }} /></span> },
          { titulo: 'Itens', num: true, ver: (l) => l.itens },
          { titulo: 'Total', num: true, ver: (l) => dinheiro((l.total ?? 0) + l.frete) },
        ]} />
      </Estado></Cartao>
    </>
  )
}
