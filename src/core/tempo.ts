/** Instantes trafegam em ISO UTC; o dia do negócio é o de Brasília, sem horário de verão desde 2019. */
const FUSO_MS = 3 * 3600_000
const DIA_MS = 86_400_000

export const diaDe = (instante: Date | string) => new Date(new Date(instante).getTime() - FUSO_MS).toISOString().slice(0, 10)
export const somarDias = (dia: string, n: number) => new Date(Date.parse(dia) + n * DIA_MS).toISOString().slice(0, 10)
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / DIA_MS)
/** Hora local do dia ("2026-03-10", "14:30") como instante. */
export const instante = (dia: string, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`).toISOString()
export const diaBr = (dia: string) => dia.split('-').reverse().join('/')
