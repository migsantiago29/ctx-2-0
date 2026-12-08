import { useCallback, useEffect, useState } from 'react'
import type { RecordModel } from 'pocketbase'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'

/** Abas da Navegação Principal que o administrador pode ocultar da equipe (Meu Painel fica sempre visível) */
export const ABAS_CONFIGURAVEIS = [
  { path: '/projetos', nome: 'Projetos' },
  { path: '/pulso-ctx', nome: 'Pulso CTX' },
  { path: '/fluxograma', nome: 'Fluxograma' },
  { path: '/organograma', nome: 'Organograma' },
  { path: '/tarefas', nome: 'Tarefas' },
]

// Guardado na coleção "configuracoes" (todos leem, só admin altera): valor = JSON com os caminhos ocultos
const CHAVE = 'abas_ocultas'

interface ConfigRecord extends RecordModel {
  chave: string
  valor?: string
}

const lerValor = (valor?: string): string[] => {
  try {
    const lista = JSON.parse(valor || '[]')
    return Array.isArray(lista) ? lista.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
}

/**
 * Abas ocultas para quem não é administrador. Administradores continuam vendo tudo.
 * `carregado` evita mostrar por um instante uma aba que está oculta.
 */
export function useAbasOcultas() {
  const [ocultas, setOcultas] = useState<string[]>([])
  const [registroId, setRegistroId] = useState<string | null>(null)
  const [carregado, setCarregado] = useState(false)

  useEffect(() => {
    let ativo = true
    pb.collection('configuracoes')
      .getFirstListItem<ConfigRecord>(`chave = "${CHAVE}"`)
      .then((r) => {
        if (!ativo) return
        setRegistroId(r.id)
        setOcultas(lerValor(r.valor))
      })
      .catch(() => {
        /* ainda não existe: nenhuma aba oculta */
      })
      .finally(() => ativo && setCarregado(true))
    return () => {
      ativo = false
    }
  }, [])

  // Quando o admin muda, todos os usuários conectados recebem na hora
  useRealtime<ConfigRecord>('configuracoes', (e) => {
    if (e.record.chave !== CHAVE) return
    if (e.action === 'delete') {
      setRegistroId(null)
      setOcultas([])
    } else {
      setRegistroId(e.record.id)
      setOcultas(lerValor(e.record.valor))
    }
  })

  const isOculta = useCallback(
    (pathname: string) => ocultas.some((p) => pathname === p || pathname.startsWith(`${p}/`)),
    [ocultas],
  )

  /** Só funciona para administradores (regra da coleção configuracoes) */
  const salvar = async (novas: string[]) => {
    const valor = JSON.stringify(novas)
    if (registroId) {
      await pb.collection('configuracoes').update(registroId, { valor })
    } else {
      const r = await pb.collection('configuracoes').create<ConfigRecord>({ chave: CHAVE, valor })
      setRegistroId(r.id)
    }
    setOcultas(novas)
  }

  return { ocultas, isOculta, carregado, salvar }
}
