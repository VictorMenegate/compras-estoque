import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useRota } from './rota.ts'

export type Tom = 'neutro' | 'bom' | 'aviso' | 'ruim' | 'destaque'

interface Destino { para: string; rotulo: string; conta?: number }
const Marca = () => (
  <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
    <path d="M7 5h7v9H7zM18 8h7v6h-7zM7 19h9v7H7zM20 17h5v9h-5z" fill="var(--sobre-faixa)" /><path d="M3 14h26v3H3zM3 26h26v3H3z" fill="var(--mostarda)" />
  </svg>
)
/** As etapas da compra são um caminho ligado por linha; o resto é consulta e fica embaixo, solto. */
export function Casca(p: { nome: string; etapas: Destino[]; outros: Destino[]; children: ReactNode }) {
  const { caminho } = useRota()
  const [aberto, setAberto] = useState(false)
  useEffect(() => setAberto(false), [caminho])
  const ativo = (d: Destino) => (d.para === '/' ? caminho === '/' : caminho === d.para || caminho.startsWith(`${d.para}/`))
  const elo = (d: Destino) => <a key={d.para} href={`#${d.para}`} aria-current={ativo(d) ? 'page' : undefined}><span data-rotulo={d.rotulo}>{d.rotulo}</span>{d.conta ? <b>{d.conta}</b> : null}</a>
  return (
    <div className="casca">
      <aside className="faixa">
        <a className="marca" href="#/"><Marca />{p.nome}</a>
        <nav className="etapas-nav" aria-label="Etapas da compra">{p.etapas.map(elo)}
          <button type="button" className="mais" aria-expanded={aberto} aria-current={p.outros.some(ativo) ? 'page' : undefined} onClick={() => setAberto(!aberto)}><span data-rotulo="Mais">Mais</span></button></nav>
        <nav className="outros-nav" data-aberto={aberto} aria-label="Consulta e cadastro">{p.outros.map(elo)}</nav>
      </aside>
      {aberto && <div className="veu" onClick={() => setAberto(false)} />}
      <main>{p.children}</main>
    </div>
  )
}
export const Topo = (p: { titulo: string; sub?: ReactNode; children?: ReactNode }) => (
  <header className="topo"><div><h1>{p.titulo}</h1>{p.sub && <p>{p.sub}</p>}</div>{p.children && <div className="acoes">{p.children}</div>}</header>
)
/** Papel preso à direita com a decisão em montagem. No celular vira uma barra que abre, ou fica no fim da página se `solta`. */
export function Nota(p: { titulo: string; resumo?: ReactNode; total?: ReactNode; children?: ReactNode; acoes?: ReactNode; solta?: boolean }) {
  const [aberta, setAberta] = useState(false)
  return (
    <aside className={p.solta ? 'nota nota-solta' : 'nota'} data-aberta={aberta} aria-label={p.titulo}>
      <button type="button" className="nota-alca" aria-expanded={aberta} onClick={() => setAberta(!aberta)}><strong>{p.total ?? p.titulo}</strong><span>{p.resumo}</span><i aria-hidden="true" /></button>
      <header><h2>{p.titulo}</h2></header>
      <div className="nota-corpo">{p.children}</div>
      <footer>{p.total && <div className="nota-total"><strong>{p.total}</strong>{p.resumo && <span>{p.resumo}</span>}</div>}{p.acoes && <div className="nota-acoes">{p.acoes}</div>}</footer>
    </aside>
  )
}
export function Botao({ tipo = 'comum', pequeno, className = '', ...r }: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: 'comum' | 'primario' | 'perigo' | 'fantasma'; pequeno?: boolean }) {
  return <button type="button" {...r} className={`btn btn-${tipo} ${pequeno ? 'btn-p' : ''} ${className}`} />
}
export const Selo = (p: { tom?: Tom; children: ReactNode }) => <span className={`selo selo-${p.tom ?? 'neutro'}`}>{p.children}</span>
/** Trecho da página aberto por um filete, com o título em cima. */
export const Parte = (p: { titulo?: ReactNode; acao?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`parte ${p.className ?? ''}`}>{(p.titulo || p.acao) && <header><h2>{p.titulo}</h2>{p.acao}</header>}{p.children}</section>
)
export interface Coluna<T> { titulo: string; ver: (l: T) => ReactNode; num?: boolean; largura?: string }
export function Tabela<T>(p: { linhas: T[]; colunas: Coluna<T>[]; chave: (l: T) => string | number; aoAbrir?: (l: T) => void; vazio?: string }) {
  if (!p.linhas.length) return <Vazio>{p.vazio ?? 'Nada por aqui'}</Vazio>
  return (
    <div className="rolagem"><table className="tabela">
      <thead><tr>{p.colunas.map((c, i) => <th key={i} className={c.num ? 'num' : ''} style={{ width: c.largura }}>{c.titulo}</th>)}</tr></thead>
      <tbody>{p.linhas.map((l) => (
        <tr key={p.chave(l)} className={p.aoAbrir ? 'abre' : ''} tabIndex={p.aoAbrir ? 0 : undefined}
          onClick={p.aoAbrir && ((e) => { if (!(e.target as HTMLElement).closest('button,a,input,select')) p.aoAbrir!(l) })}
          onKeyDown={p.aoAbrir && ((e) => { if (e.key === 'Enter' && e.target === e.currentTarget) p.aoAbrir!(l) })}>
          {p.colunas.map((c, i) => <td key={i} className={c.num ? 'num' : ''} data-titulo={c.titulo}>{c.ver(l)}</td>)}
        </tr>))}</tbody>
    </table></div>
  )
}
export const Vazio = (p: { children: ReactNode }) => <div className="vazio">{p.children}</div>
export function Estado(p: { carregando: boolean; erro?: string; children: ReactNode }) {
  if (p.erro) return <div className="erro" role="alert">{p.erro}</div>
  if (p.carregando) return <div className="carregando" role="status" aria-label="Carregando"><i /><i /><i /></div>
  return <>{p.children}</>
}
export function Campo(p: { rotulo: string; dica?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="campo"><label htmlFor={id}>{p.rotulo}</label>{p.children(id)}{p.dica && <small>{p.dica}</small>}</div>
}
export const Abas = <T extends string>(p: { itens: { id: T; rotulo: string; conta?: number }[]; atual: T; aoTrocar: (id: T) => void }) => (
  <div className="abas" role="tablist">{p.itens.map((i) => (
    <button type="button" role="tab" aria-selected={i.id === p.atual} key={i.id} onClick={() => p.aoTrocar(i.id)}><span data-rotulo={i.rotulo}>{i.rotulo}</span>{i.conta !== undefined && <b>{i.conta}</b>}</button>
  ))}</div>
)
export function Dialogo(p: { titulo: string; aoFechar: () => void; children: ReactNode; pe?: ReactNode; largo?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} className={p.largo ? 'largo' : ''} aria-label={p.titulo} onCancel={(e) => { e.preventDefault(); p.aoFechar() }} onMouseDown={(e) => { if (e.target === ref.current) p.aoFechar() }}>
      <div className="dialogo"><header><h2>{p.titulo}</h2><Botao tipo="fantasma" pequeno aria-label="Fechar" className="fechar" onClick={p.aoFechar}>×</Botao></header><div className="dialogo-corpo">{p.children}</div>{p.pe && <footer>{p.pe}</footer>}</div>
    </dialog>
  )
}

type Aviso = { id: number; texto: string; tom: Tom }
let publicar: ((a: Aviso) => void) | undefined
let seq = 0
export const avisar = (texto: string, tom: Tom = 'bom') => publicar?.({ id: ++seq, texto, tom })
/** Roda a ação e mostra o erro da API na tela. Devolve se deu certo. */
export async function tentar(fn: () => Promise<unknown>, ok?: string) {
  try { await fn(); if (ok) avisar(ok); return true } catch (e) { avisar((e as Error).message, 'ruim'); return false }
}
export function Avisos() {
  const [lista, setLista] = useState<Aviso[]>([])
  useEffect(() => {
    publicar = (a) => { setLista((l) => [...l.slice(-3), a]); setTimeout(() => setLista((l) => l.filter((x) => x.id !== a.id)), 4500) }
    return () => { publicar = undefined }
  }, [])
  const caixa = useRef<HTMLDivElement>(null)
  // Um diálogo modal cobre o resto da página: reabrir como popover põe o aviso por cima dele.
  useEffect(() => {
    const c = caixa.current!
    if (c.matches(':popover-open')) c.hidePopover()
    if (lista.length) c.showPopover()
  }, [lista])
  return <div ref={caixa} popover="manual" className="avisos" aria-live="polite">{lista.map((a) => <div key={a.id} className={`aviso aviso-${a.tom}`}>{a.texto}</div>)}</div>
}
