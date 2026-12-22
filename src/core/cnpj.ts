export function cnpjValido(texto: string): boolean {
  const n = texto.replace(/\D/g, '')
  if (n.length !== 14 || /^(\d)\1+$/.test(n)) return false
  const digito = (base: string) => {
    const soma = [...base].reverse().reduce((s, c, i) => s + Number(c) * ((i % 8) + 2), 0) % 11
    return String(soma < 2 ? 0 : 11 - soma)
  }
  const d1 = digito(n.slice(0, 12))
  return n.endsWith(d1 + digito(n.slice(0, 12) + d1))
}
export const formatarCnpj = (texto: string) => texto.replace(/\D/g, '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
