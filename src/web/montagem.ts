import { useState } from 'react'

/** O pedido em montagem mora acima das telas: sair para olhar um item não o desfaz. */
export function useMontagem() {
  const [fora, setFora] = useState<Set<number>>(new Set())
  const [quantidades, setQuantidades] = useState<Record<number, number | null>>({})
  return {
    fora, quantidades,
    alternar: (id: number) => setFora((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n }),
    mudarQtd: (id: number, v: number | null) => setQuantidades((q) => ({ ...q, [id]: v })),
    limpar: () => { setFora(new Set()); setQuantidades({}) },
  }
}
export type Montagem = ReturnType<typeof useMontagem>
