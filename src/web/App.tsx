import { useEffect } from 'react'
import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Casca, Topo, Vazio } from './kit/ui.tsx'
import { Comprar } from './telas/Comprar.tsx'
import { Contagem, Contagens } from './telas/Contagens.tsx'
import { Cotacao } from './telas/Cotacao.tsx'
import { Cotacoes } from './telas/Cotacoes.tsx'
import { Curva } from './telas/Curva.tsx'
import { Estoque } from './telas/Estoque.tsx'
import { Fornecedores } from './telas/Fornecedores.tsx'
import { Item } from './telas/Item.tsx'
import { Ordem } from './telas/Ordem.tsx'
import { Ordens } from './telas/Ordens.tsx'
import { Regras } from './telas/Regras.tsx'

function Tela() {
  const { partes: [tela, id] } = useRota()
  if (!tela) return <Comprar />
  if (tela === 'cotacoes') return id ? <Cotacao key={id} id={id} /> : <Cotacoes />
  if (tela === 'ordens') return id ? <Ordem key={id} id={id} /> : <Ordens />
  if (tela === 'estoque') return id ? <Item key={id} id={id} /> : <Estoque />
  if (tela === 'contagens') return id ? <Contagem key={id} id={id} /> : <Contagens />
  if (tela === 'curva') return <Curva />
  if (tela === 'fornecedores') return <Fornecedores />
  if (tela === 'regras') return <Regras />
  return <><Topo titulo="Página não encontrada" /><Vazio><a href="#/">Ir para Comprar</a></Vazio></>
}

export function App() {
  const { dados, recarregar } = useDados<{ comprar: number; cotacoes: number; atrasadas: number; contagens: number }>('/api/resumo')
  useEffect(() => { addEventListener('mudou', recarregar); return () => removeEventListener('mudou', recarregar) }, [recarregar])
  return (
    <Casca nome="Compras e Estoque" itens={[
      { para: '/', rotulo: 'Comprar', conta: dados?.comprar }, { para: '/cotacoes', rotulo: 'Cotações', conta: dados?.cotacoes }, { para: '/ordens', rotulo: 'Ordens', conta: dados?.atrasadas },
      { para: '/estoque', rotulo: 'Estoque' }, { para: '/curva', rotulo: 'Curva ABC' }, { para: '/contagens', rotulo: 'Contagens', conta: dados?.contagens },
      { para: '/fornecedores', rotulo: 'Fornecedores' }, { para: '/regras', rotulo: 'Regras' },
    ]}><Tela /></Casca>
  )
}
