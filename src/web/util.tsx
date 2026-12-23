import { useEffect, useState } from 'react'
import type { TipoMovimento } from '../core/livro.ts'
import { diaDe, instante, somarDias } from '../core/tempo.ts'
import { centavos } from './kit/formato.ts'
import { Selo, tentar, type Tom } from './kit/ui.tsx'

export const decimal = (n: number, casas = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
/** "24/12", ou com o ano quando não é o corrente. */
export const diaCurto = (dia: string) => dia.slice(5).split('-').reverse().join('/')
export const quando = (iso: string) => {
  const local = new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString()
  return `${diaCurto(local.slice(0, 10))} ${local.slice(11, 16)}`
}
export const daqui = (hoje: string, dias: number) => diaCurto(somarDias(hoje, Math.floor(dias)))
/** Valor de um campo datetime-local, no horário da loja. */
export const agoraNoCampo = () => {
  const agora = new Date()
  return `${diaDe(agora)}T${new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(11, 16)}`
}
export const campoParaInstante = (v: string) => instante(v.slice(0, 10), v.slice(11, 16))

export const mudou = () => dispatchEvent(new Event('mudou'))
/** Ação que grava: mostra o erro ou o aviso e atualiza os contadores do menu. */
export async function agir(fn: () => Promise<unknown>, ok?: string) {
  const deu = await tentar(fn, ok)
  if (deu) mudou()
  return deu
}

/** O nome de quem opera fica lembrado neste navegador. */
export function useNome() {
  const [nome, setNome] = useState(() => { try { return localStorage.getItem('nome') ?? '' } catch { return '' } })
  useEffect(() => { try { localStorage.setItem('nome', nome) } catch { /* navegação privada */ } }, [nome])
  return [nome, setNome] as const
}

export function CampoDinheiro(p: { id?: string; valor: number | null; aoMudar: (v: number | null) => void; rotulo?: string; vazioVale?: boolean }) {
  const [texto, setTexto] = useState(p.valor === null ? '' : (p.valor / 100).toFixed(2).replace('.', ','))
  const invalido = texto.trim() !== '' && centavos(texto) === null
  return <input id={p.id} className="dinheiro" inputMode="decimal" aria-label={p.rotulo} aria-invalid={invalido} value={texto} placeholder="0,00"
    onChange={(e) => { setTexto(e.target.value); p.aoMudar(centavos(e.target.value)) }} />
}
export function CampoInteiro(p: { id?: string; valor: number | null; aoMudar: (v: number | null) => void; rotulo?: string; min?: number; passo?: number; className?: string }) {
  return <input id={p.id} type="number" inputMode="numeric" className={`inteiro ${p.className ?? ''}`} aria-label={p.rotulo} min={p.min ?? 0} step={p.passo ?? 1} value={p.valor ?? ''}
    onChange={(e) => p.aoMudar(e.target.value === '' ? null : Math.trunc(Number(e.target.value)))} />
}

const ORDEM: Record<string, [string, Tom]> = {
  rascunho: ['Rascunho', 'neutro'], enviada: ['Enviada', 'destaque'], parcial: ['Parcial', 'aviso'], recebida: ['Recebida', 'bom'], encerrada: ['Encerrada', 'neutro'], cancelada: ['Cancelada', 'neutro'],
  aberta: ['Aberta', 'destaque'], cotando: ['Em cotação', 'aviso'], atendida: ['Atendida', 'bom'], fechada: ['Fechada', 'bom'],
  pendente: ['Sem resposta', 'aviso'], respondida: ['Respondeu', 'bom'], recusada: ['Recusou', 'neutro'],
}
export const Status = (p: { de: string }) => { const [r, t] = ORDEM[p.de] ?? [p.de, 'neutro']; return <Selo tom={t}>{r}</Selo> }
export const SITUACAO: Record<string, [string, Tom]> = {
  falta: ['Vai faltar', 'ruim'], comprar: ['Comprar', 'aviso'], caminho: ['A caminho', 'destaque'], bom: ['Coberto', 'bom'], excesso: ['Excesso', 'aviso'], parado: ['Sem venda', 'neutro'],
}
export const SeloSituacao = (p: { de: string; saldo?: number }) => { const [r, t] = p.saldo === 0 && p.de === 'falta' ? ['Em falta', 'ruim'] as const : SITUACAO[p.de]!; return <Selo tom={t}>{r}</Selo> }
export const Classe = (p: { de: string }) => <span className={`classe classe-${p.de}`} title={`Classe ${p.de}`}>{p.de}</span>
export const TIPOS: Record<TipoMovimento, string> = {
  inicial: 'Saldo inicial', compra: 'Compra', entrada: 'Entrada', venda: 'Venda', consumo: 'Consumo', perda: 'Perda', contagem: 'Contagem', estorno: 'Estorno',
}
