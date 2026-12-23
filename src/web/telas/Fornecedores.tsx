import { useState } from 'react'
import type { Prazo } from '../../core/reposicao.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, pct } from '../kit/formato.ts'
import { Botao, Campo, Dialogo, Estado, Topo, Vazio } from '../kit/ui.tsx'
import { CampoDinheiro, CampoInteiro, agir, decimal, diaCurto, plural } from '../util.tsx'

interface Fornecedor {
  id: number; nome: string; cnpj: string; email: string; telefone: string; prazo_dias: number; ciclo_dias: number; pedido_minimo: number; itens: number; divergencias: number
  prazo: Prazo; entregas: { ordemId: number; dia: string; dias: number; prometido: number }[]
}

export function Fornecedores() {
  const { dados, recarregar, ...estado } = useDados<Fornecedor[]>('/api/fornecedores')
  const [editando, setEditando] = useState<Fornecedor | 'novo' | null>(null)
  const maior = Math.max(10, ...(dados ?? []).flatMap((f) => [f.prazo_dias, ...f.entregas.map((e) => e.dias)])) + 2
  const marcas = [0, 7, 14, 21, 28, 35, 42, 49, 56].filter((d) => d < maior - 1)
  return (
    <div className="pagina">
      <Topo titulo="Fornecedores" sub="Dias entre o envio da ordem e a primeira entrega"><Botao tipo="primario" onClick={() => setEditando('novo')}>Novo fornecedor</Botao></Topo>
      <Estado {...estado}>
        {!dados?.length && <Vazio>Nenhum fornecedor</Vazio>}
        {!!dados?.length && <div className="raias">
          <div className="raia raia-topo"><span /><div className="raia-eixo">{marcas.map((d) => <span key={d} style={{ left: `${(d / maior) * 100}%` }}>{d ? `${d} d` : 'Envio'}</span>)}</div><ul className="legenda"><li><i className="no-prazo" />No prazo</li><li><i className="tarde" />Atrasou</li><li><i className="combinado-marca" />Combinado</li></ul></div>
          {dados.map((f) => {
            const vezes = (dias: number, ate: number) => f.entregas.slice(0, ate).filter((e) => e.dias === dias).length
            const degrau = Math.min(14, 98 / Math.max(1, ...f.entregas.map((e) => vezes(e.dias, f.entregas.length))))
            const pontuais = f.entregas.filter((e) => e.dias <= e.prometido).length
            return (
              <section key={f.id} className="raia">
                <div className="raia-nome"><h2>{f.nome}</h2><p className="mudo">{f.email}<br />{f.telefone}</p><button type="button" className="ligacao" onClick={() => setEditando(f)}>Editar</button></div>
                <div className="raia-pista" role="img" aria-label={`${f.entregas.length} entregas, combinado ${f.prazo_dias} dias`}>
                  {marcas.map((d) => <i key={d} style={{ left: `${(d / maior) * 100}%` }} />)}
                  <span className="combinado" style={{ left: `${(f.prazo_dias / maior) * 100}%` }}>{f.prazo_dias} d</span>
                  {f.entregas.map((e, k) => <a key={e.ordemId} href={`#/ordens/${e.ordemId}`} className={e.dias > e.prometido ? 'tarde' : 'no-prazo'} title={`Ordem ${e.ordemId}, ${diaCurto(e.dia)}: ${plural(e.dias, 'dia', 'dias')}`}
                    aria-label={`Ordem ${e.ordemId}: ${plural(e.dias, 'dia', 'dias')}`} style={{ left: `${(e.dias / maior) * 100}%`, bottom: `${6 + degrau * vezes(e.dias, k)}px` }} />)}
                </div>
                <div className="raia-dados">
                  <p><strong>{f.entregas.length ? pct(pontuais / f.entregas.length, 0) : 'Sem entregas'}</strong>{f.entregas.length > 0 && ' no prazo'}</p>
                  <p>{f.prazo.origem === 'historico' ? `${decimal(f.prazo.media)} ± ${decimal(f.prazo.desvio)} dias medidos` : 'poucas entregas para medir'}</p>
                  <p>{plural(f.itens, 'item', 'itens')}, compra a cada {f.ciclo_dias} dias</p>
                  <p>mínimo {dinheiro(f.pedido_minimo)}{f.divergencias > 0 && `, ${plural(f.divergencias, 'divergência', 'divergências')}`}</p>
                </div>
              </section>
            )
          })}
        </div>}
      </Estado>
      {editando && <Editar f={editando === 'novo' ? undefined : editando} aoFechar={() => setEditando(null)} aoGravar={() => { setEditando(null); void recarregar() }} />}
    </div>
  )
}

function Editar({ f, aoFechar, aoGravar }: { f?: Fornecedor; aoFechar: () => void; aoGravar: () => void }) {
  const [x, setX] = useState({
    nome: f?.nome ?? '', cnpj: f?.cnpj ?? '', email: f?.email ?? '', telefone: f?.telefone ?? '',
    prazo_dias: (f?.prazo_dias ?? 7) as number | null, ciclo_dias: (f?.ciclo_dias ?? 30) as number | null, pedido_minimo: (f?.pedido_minimo ?? 0) as number | null,
  })
  const texto = (chave: 'nome' | 'cnpj' | 'email' | 'telefone', rotulo: string) => <Campo rotulo={rotulo}>{(id) => <input id={id} value={x[chave]} onChange={(e) => setX({ ...x, [chave]: e.target.value })} />}</Campo>
  return (
    <Dialogo titulo={f ? 'Editar fornecedor' : 'Novo fornecedor'} aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!x.nome.trim() || !x.cnpj || !x.email || !x.prazo_dias || !x.ciclo_dias || x.pedido_minimo === null} onClick={async () => {
      if (await agir(() => api(`/api/fornecedores${f ? `/${f.id}` : ''}`, f ? 'PUT' : 'POST', x), 'Fornecedor gravado')) aoGravar()
    }}>Gravar</Botao>}>
      {texto('nome', 'Nome')}
      <div className="grade g2">{texto('cnpj', 'CNPJ')}{texto('telefone', 'Telefone')}</div>
      {texto('email', 'E-mail')}
      <div className="grade g3">
        <Campo rotulo="Prazo, em dias">{(id) => <CampoInteiro id={id} min={1} valor={x.prazo_dias} aoMudar={(prazo_dias) => setX({ ...x, prazo_dias })} />}</Campo>
        <Campo rotulo="Compra a cada" dica="dias que cada compra dura">{(id) => <CampoInteiro id={id} min={1} valor={x.ciclo_dias} aoMudar={(ciclo_dias) => setX({ ...x, ciclo_dias })} />}</Campo>
        <Campo rotulo="Pedido mínimo">{(id) => <CampoDinheiro id={id} valor={x.pedido_minimo} aoMudar={(pedido_minimo) => setX({ ...x, pedido_minimo })} />}</Campo>
      </div>
    </Dialogo>
  )
}
