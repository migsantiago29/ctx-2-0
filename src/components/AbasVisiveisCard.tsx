import { useState } from 'react'
import { Eye, EyeOff, LayoutList } from 'lucide-react'
import { ABAS_CONFIGURAVEIS, useAbasOcultas } from '@/hooks/use-abas-ocultas'
import { toast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'

/** Administrador escolhe quais abas da Navegação Principal a equipe vê (Meu Painel fica sempre visível) */
export function AbasVisiveisCard() {
  const { ocultas, carregado, salvar } = useAbasOcultas()
  const [salvando, setSalvando] = useState<string | null>(null)

  const alternar = async (path: string, nome: string) => {
    const vaiOcultar = !ocultas.includes(path)
    const novas = vaiOcultar ? [...ocultas, path] : ocultas.filter((p) => p !== path)
    setSalvando(path)
    try {
      await salvar(novas)
      toast({
        title: vaiOcultar ? `${nome} oculta para a equipe` : `${nome} liberada para a equipe`,
        description: 'Vale na hora para todos os usuários conectados.',
      })
    } catch (err) {
      toast({ title: 'Não foi possível salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSalvando(null)
    }
  }

  return (
    <div className="bg-ctx-111111 border border-ctx-262626 rounded-2xl p-6 md:p-8 space-y-6 shadow-xl">
      <div className="border-b border-ctx-262626 pb-4">
        <h2 className="text-lg font-bold text-ctx-fg flex items-center gap-2">
          <LayoutList className="w-5 h-5 text-ctx-brand" />
          Abas visíveis para a equipe
        </h2>
        <p className="text-xs text-ctx-9ca3af mt-1">
          Escolha quais abas da Navegação Principal os colaboradores veem. Abas ocultas somem do menu
          e mostram "Aba indisponível" se alguém abrir o endereço direto. Administradores continuam
          vendo todas, com a marca "oculta" no menu. O Meu Painel fica sempre visível.
        </p>
      </div>

      <ul className="divide-y divide-ctx-1f1f1f rounded-xl border border-ctx-262626 overflow-hidden">
        {ABAS_CONFIGURAVEIS.map(({ path, nome }) => {
          const visivel = !ocultas.includes(path)
          return (
            <li key={path} className="flex items-center justify-between gap-4 px-4 py-3 bg-ctx-141414">
              <div className="flex items-center gap-3">
                {visivel ? (
                  <Eye className="w-4 h-4 text-[#22C55E]" />
                ) : (
                  <EyeOff className="w-4 h-4 text-ctx-777777" />
                )}
                <span className="text-sm font-semibold text-ctx-fg">{nome}</span>
                <span
                  className={`text-[11px] font-semibold uppercase tracking-wide ${
                    visivel ? 'text-[#22C55E]' : 'text-ctx-777777'
                  }`}
                >
                  {visivel ? 'Visível' : 'Oculta'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={visivel}
                aria-label={`${nome}: ${visivel ? 'visível' : 'oculta'} para a equipe`}
                disabled={!carregado || salvando !== null}
                onClick={() => alternar(path, nome)}
                className={`relative w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${
                  visivel ? 'bg-[#22C55E]' : 'bg-ctx-333333'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    visivel ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
