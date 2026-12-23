import { useEffect } from 'react'
import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Casca, Topo, Vazio } from './kit/ui.tsx'
import { useMontagem } from './montagem.ts'
import { Comprar } from './telas/Comprar.tsx'
import { Contagem, Contagens } from './telas/Contagens.tsx'
import { Cotacao } from './telas/Cotacao.tsx'
import { Cotacoes } from './telas/Cotacoes.tsx'
import { Curva } from './telas/Curva.tsx'
import { Estoque } from './telas/Estoque.tsx'
import { Fornecedores } from './telas/Fornecedores.tsx'
import { Item } from './telas/Item.tsx'
import { Ordens } from './telas/Ordens.tsx'
import { Chegadas, Conferencia } from './telas/Receber.tsx'
import { Regras } from './telas/Regras.tsx'

function Tela() {
  const { partes: [tela, id] } = useRota()
  const montagem = useMontagem()
  if (!tela) return <Comprar montagem={montagem} />
  if (tela === 'cotacoes') return id ? <Cotacao key={id} id={id} /> : <Cotacoes />
  if (tela === 'ordens') return <Ordens id={id} />
  if (tela === 'receber') return id ? <Conferencia key={id} id={id} /> : <Chegadas />
  if (tela === 'estoque') return id ? <Item key={id} id={id} /> : <Estoque />
  if (tela === 'contagens') return id ? <Contagem key={id} id={id} /> : <Contagens />
  if (tela === 'curva') return <Curva />
  if (tela === 'fornecedores') return <Fornecedores />
  if (tela === 'regras') return <Regras />
  return <div className="pagina"><Topo titulo="Página não encontrada" /><Vazio><a href="#/">Ir para Comprar</a></Vazio></div>
}

export function App() {
  const { dados, recarregar } = useDados<{ comprar: number; cotacoes: number; atrasadas: number; contagens: number }>('/api/resumo')
  const ordens = useDados<{ ordens: { status: string }[] }>('/api/ordens')
  const recarregarOrdens = ordens.recarregar
  useEffect(() => {
    const f = () => { void recarregar(); void recarregarOrdens() }
    addEventListener('mudou', f)
    return () => removeEventListener('mudou', f)
  }, [recarregar, recarregarOrdens])
  return (
    <Casca nome="Compras e Estoque" etapas={[
      { para: '/', rotulo: 'Comprar', conta: dados?.comprar }, { para: '/cotacoes', rotulo: 'Cotar', conta: dados?.cotacoes },
      { para: '/ordens', rotulo: 'Pedir', conta: ordens.dados?.ordens.filter((o) => o.status === 'rascunho').length }, { para: '/receber', rotulo: 'Receber', conta: dados?.atrasadas },
    ]} outros={[
      { para: '/estoque', rotulo: 'Estoque' }, { para: '/contagens', rotulo: 'Contagens', conta: dados?.contagens }, { para: '/curva', rotulo: 'Curva ABC' },
      { para: '/fornecedores', rotulo: 'Fornecedores' }, { para: '/regras', rotulo: 'Regras' },
    ]}><Tela /></Casca>
  )
}
