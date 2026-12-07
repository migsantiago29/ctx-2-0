import { useEffect, useMemo, useState } from 'react'
import {
  ListTodo,
  List,
  Columns3,
  Plus,
  Search,
  Pencil,
  Trash2,
  CalendarDays,
  Loader2,
  GripVertical,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useRealtime } from '@/hooks/use-realtime'
import { toast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import type { Tarefa, TarefaStatus, TarefaUrgencia } from '@/types/ctx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

// Urgência: sempre com rótulo em texto; Média em âmbar (cor de "Atenção", diferente do amarelo da marca)
const URGENCIAS: { value: TarefaUrgencia; label: string; cor: string }[] = [
  { value: 'alta', label: 'Alta', cor: '#EF4444' },
  { value: 'media', label: 'Média', cor: '#F59E0B' },
  { value: 'baixa', label: 'Baixa', cor: '#3B82F6' },
]
const STATUS: { value: TarefaStatus; label: string; cor: string }[] = [
  { value: 'a_fazer', label: 'A fazer', cor: '#9CA3AF' },
  { value: 'em_andamento', label: 'Em andamento', cor: '#3B82F6' },
  { value: 'concluida', label: 'Concluída', cor: '#22C55E' },
]
const urgenciaInfo = (u: TarefaUrgencia) => URGENCIAS.find((x) => x.value === u) ?? URGENCIAS[2]
const statusInfo = (s: TarefaStatus) => STATUS.find((x) => x.value === s) ?? STATUS[0]
const pesoUrgencia: Record<TarefaUrgencia, number> = { alta: 0, media: 1, baixa: 2 }

// Datas do PocketBase vêm como "2026-12-10 12:00:00.000Z": usamos só a parte AAAA-MM-DD
const diaDoPrazo = (prazo?: string) => (prazo ? prazo.slice(0, 10) : '')
const formatarData = (dia: string) => (dia ? dia.split('-').reverse().join('/') : '')
const hojeLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const estaAtrasada = (t: Tarefa) =>
  t.status !== 'concluida' && !!diaDoPrazo(t.prazo) && diaDoPrazo(t.prazo) < hojeLocal()

// Ordem: urgência (alta primeiro), depois prazo mais próximo (sem prazo por último)
const ordenar = (a: Tarefa, b: Tarefa) =>
  pesoUrgencia[a.urgencia] - pesoUrgencia[b.urgencia] ||
  (diaDoPrazo(a.prazo) || '9999').localeCompare(diaDoPrazo(b.prazo) || '9999') ||
  a.nome.localeCompare(b.nome)

interface FormState {
  nome: string
  descricao: string
  urgencia: TarefaUrgencia
  prazo: string
  status: TarefaStatus
}
const FORM_VAZIO: FormState = { nome: '', descricao: '', urgencia: 'media', prazo: '', status: 'a_fazer' }

function Etiqueta({ label, cor }: { label: string; cor: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap"
      style={{ color: cor, borderColor: `${cor}66`, background: `${cor}1A` }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: cor }} />
      {label}
    </span>
  )
}

function Prazo({ tarefa }: { tarefa: Tarefa }) {
  const dia = diaDoPrazo(tarefa.prazo)
  if (!dia) return <span className="text-xs text-ctx-666666">Sem prazo</span>
  const atrasada = estaAtrasada(tarefa)
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${atrasada ? 'text-[#EF4444] font-semibold' : 'text-ctx-9ca3af'}`}>
      <CalendarDays className="w-3.5 h-3.5" />
      {formatarData(dia)}
      {atrasada && <span className="uppercase text-[10px] tracking-wide">· Atrasada</span>}
    </span>
  )
}

export default function Tarefas() {
  const { user } = useAuth()
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [loading, setLoading] = useState(true)
  const [visao, setVisao] = useState<'lista' | 'kanban'>(() => {
    try {
      return localStorage.getItem('ctx-tarefas-visao') === 'kanban' ? 'kanban' : 'lista'
    } catch {
      return 'lista'
    }
  })
  const [busca, setBusca] = useState('')
  const [filtroUrgencia, setFiltroUrgencia] = useState<'todas' | TarefaUrgencia>('todas')
  const [soMinhas, setSoMinhas] = useState(false)

  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<Tarefa | null>(null)
  const [form, setForm] = useState<FormState>(FORM_VAZIO)
  const [salvando, setSalvando] = useState(false)
  const [excluindo, setExcluindo] = useState<Tarefa | null>(null)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [colunaAlvo, setColunaAlvo] = useState<TarefaStatus | null>(null)

  const carregar = async () => {
    try {
      const lista = await pb.collection('tarefas').getFullList<Tarefa>({ expand: 'criado_por' })
      setTarefas(lista)
    } catch (err) {
      toast({ title: 'Erro ao carregar tarefas', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [])

  // Atualiza sozinho quando alguém cria, move ou apaga uma tarefa
  useRealtime('tarefas', () => {
    carregar()
  })

  useEffect(() => {
    try {
      localStorage.setItem('ctx-tarefas-visao', visao)
    } catch {
      /* sem armazenamento: vale só nesta visita */
    }
  }, [visao])

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return tarefas
      .filter((t) => filtroUrgencia === 'todas' || t.urgencia === filtroUrgencia)
      .filter((t) => !soMinhas || t.criado_por === user?.id)
      .filter((t) => !q || t.nome.toLowerCase().includes(q) || (t.descricao || '').toLowerCase().includes(q))
      .sort(ordenar)
  }, [tarefas, busca, filtroUrgencia, soMinhas, user?.id])

  const podeExcluir = (t: Tarefa) => t.criado_por === user?.id || user?.role === 'admin'

  const abrirNova = (status: TarefaStatus = 'a_fazer') => {
    setEditando(null)
    setForm({ ...FORM_VAZIO, status })
    setFormAberto(true)
  }
  const abrirEdicao = (t: Tarefa) => {
    setEditando(t)
    setForm({
      nome: t.nome,
      descricao: t.descricao || '',
      urgencia: t.urgencia,
      prazo: diaDoPrazo(t.prazo),
      status: t.status,
    })
    setFormAberto(true)
  }

  const salvar = async () => {
    if (!form.nome.trim()) {
      toast({ title: 'Dê um nome à tarefa', variant: 'destructive' })
      return
    }
    setSalvando(true)
    const dados = {
      nome: form.nome.trim(),
      descricao: form.descricao.trim(),
      urgencia: form.urgencia,
      // meio-dia UTC: a data não "pula" um dia por causa do fuso horário
      prazo: form.prazo ? `${form.prazo} 12:00:00.000Z` : '',
      status: form.status,
    }
    try {
      if (editando) {
        await pb.collection('tarefas').update(editando.id, dados)
        toast({ title: 'Tarefa atualizada' })
      } else {
        await pb.collection('tarefas').create({ ...dados, criado_por: user?.id })
        toast({ title: 'Tarefa criada' })
      }
      setFormAberto(false)
      carregar()
    } catch (err) {
      toast({ title: 'Não foi possível salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  const mudarStatus = async (t: Tarefa, status: TarefaStatus) => {
    if (t.status === status) return
    setTarefas((prev) => prev.map((x) => (x.id === t.id ? { ...x, status } : x)))
    try {
      await pb.collection('tarefas').update(t.id, { status })
    } catch (err) {
      toast({ title: 'Não foi possível mover a tarefa', description: getErrorMessage(err), variant: 'destructive' })
      carregar()
    }
  }

  const confirmarExclusao = async () => {
    if (!excluindo) return
    try {
      await pb.collection('tarefas').delete(excluindo.id)
      toast({ title: 'Tarefa excluída' })
      setExcluindo(null)
      carregar()
    } catch (err) {
      toast({ title: 'Não foi possível excluir', description: getErrorMessage(err), variant: 'destructive' })
    }
  }

  const seletorStatus = (tarefa: Tarefa) => (
    <select
      value={tarefa.status}
      onChange={(e) => mudarStatus(tarefa, e.target.value as TarefaStatus)}
      onClick={(e) => e.stopPropagation()}
      aria-label="Status da tarefa"
      className="bg-ctx-171717 border border-ctx-262626 rounded-md px-2 py-1 text-xs text-ctx-d1d5db focus:outline-none focus:border-[#FFD400] cursor-pointer"
    >
      {STATUS.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </select>
  )

  const acoes = (tarefa: Tarefa) => (
    <div className="flex items-center gap-1">
      <button
        onClick={(e) => {
          e.stopPropagation()
          abrirEdicao(tarefa)
        }}
        className="p-1.5 rounded-md text-ctx-9ca3af hover:text-ctx-fg hover:bg-ctx-1f1f1f"
        aria-label="Editar tarefa"
        title="Editar"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
      {podeExcluir(tarefa) && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            setExcluindo(tarefa)
          }}
          className="p-1.5 rounded-md text-ctx-9ca3af hover:text-[#EF4444] hover:bg-ctx-1f1f1f"
          aria-label="Excluir tarefa"
          title="Excluir"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )

  const autor = (t: Tarefa) => t.expand?.criado_por?.name || t.expand?.criado_por?.email || '—'

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Cabeçalho */}
      <div className="border-b border-ctx-262626 pb-6 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FFD400]/10 border border-[#FFD400]/30 text-ctx-brand text-xs font-semibold mb-2">
            <ListTodo className="w-3.5 h-3.5" />
            Gestão de Tarefas
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-ctx-fg tracking-tight">Tarefas</h1>
          <p className="text-sm text-ctx-9ca3af mt-1">
            Quadro da equipe: crie tarefas, defina urgência e prazo e acompanhe o andamento.
          </p>
        </div>
        <button
          onClick={() => abrirNova()}
          className="self-start md:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#FFD400] hover:bg-[#E6BF00] text-black font-bold text-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Nova tarefa
        </button>
      </div>

      {/* Barra de controles */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="bg-ctx-141414 border border-ctx-262626 rounded-lg p-0.5 flex items-center text-xs">
          {(
            [
              ['lista', 'Lista', List],
              ['kanban', 'Kanban', Columns3],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              onClick={() => setVisao(v)}
              className={`px-3 py-1.5 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                visao === v ? 'bg-[#FFD400] text-black shadow-sm' : 'text-ctx-9ca3af hover:text-ctx-fg'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-ctx-9ca3af absolute left-3 pointer-events-none" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar tarefa..."
            className="bg-ctx-141414 border border-ctx-262626 rounded-lg pl-9 pr-3 py-1.5 text-xs text-ctx-fg placeholder:text-ctx-666666 focus:outline-none focus:border-[#FFD400] w-52"
          />
        </div>

        <select
          value={filtroUrgencia}
          onChange={(e) => setFiltroUrgencia(e.target.value as 'todas' | TarefaUrgencia)}
          className="bg-ctx-141414 border border-ctx-262626 rounded-lg px-2.5 py-1.5 text-xs text-ctx-d1d5db focus:outline-none focus:border-[#FFD400] cursor-pointer"
        >
          <option value="todas">Todas as urgências</option>
          {URGENCIAS.map((u) => (
            <option key={u.value} value={u.value}>
              Urgência {u.label}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 text-xs text-ctx-d1d5db cursor-pointer select-none px-2">
          <input
            type="checkbox"
            checked={soMinhas}
            onChange={(e) => setSoMinhas(e.target.checked)}
            className="accent-[#FFD400] w-3.5 h-3.5"
          />
          Só as que eu criei
        </label>

        <span className="ml-auto text-xs text-ctx-9ca3af">
          {filtradas.length} tarefa{filtradas.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-ctx-9ca3af gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando tarefas...
        </div>
      ) : visao === 'lista' ? (
        /* ===================== VISÃO LISTA ===================== */
        filtradas.length === 0 ? (
          <div className="bg-ctx-111111 border border-ctx-262626 rounded-2xl p-10 text-center space-y-3">
            <ListTodo className="w-8 h-8 text-ctx-brand mx-auto" />
            <p className="text-sm font-semibold text-ctx-fg">Nenhuma tarefa por aqui</p>
            <p className="text-xs text-ctx-9ca3af">Clique em "Nova tarefa" para criar a primeira.</p>
          </div>
        ) : (
          <div className="bg-ctx-111111 border border-ctx-262626 rounded-2xl overflow-hidden">
            {/* Tabela (computador) */}
            <table className="w-full text-sm hidden md:table">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-ctx-9ca3af border-b border-ctx-262626">
                  <th className="px-4 py-3 font-semibold">Tarefa</th>
                  <th className="px-4 py-3 font-semibold">Urgência</th>
                  <th className="px-4 py-3 font-semibold">Prazo</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Criada por</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtradas.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => abrirEdicao(t)}
                    className="border-b border-ctx-1f1f1f last:border-0 hover:bg-ctx-161616 cursor-pointer"
                  >
                    <td className="px-4 py-3 max-w-[420px]">
                      <p className={`font-semibold text-ctx-fg ${t.status === 'concluida' ? 'line-through opacity-60' : ''}`}>
                        {t.nome}
                      </p>
                      {t.descricao && <p className="text-xs text-ctx-9ca3af truncate mt-0.5">{t.descricao}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <Etiqueta {...urgenciaInfo(t.urgencia)} />
                    </td>
                    <td className="px-4 py-3">
                      <Prazo tarefa={t} />
                    </td>
                    <td className="px-4 py-3">
                      {seletorStatus(t)}
                    </td>
                    <td className="px-4 py-3 text-xs text-ctx-9ca3af">{autor(t)}</td>
                    <td className="px-4 py-3">
                      {acoes(t)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Cartões (celular) */}
            <ul className="md:hidden divide-y divide-ctx-1f1f1f">
              {filtradas.map((t) => (
                <li key={t.id} className="p-4 space-y-2" onClick={() => abrirEdicao(t)}>
                  <div className="flex items-start justify-between gap-2">
                    <p className={`font-semibold text-sm text-ctx-fg ${t.status === 'concluida' ? 'line-through opacity-60' : ''}`}>
                      {t.nome}
                    </p>
                    {acoes(t)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Etiqueta {...urgenciaInfo(t.urgencia)} />
                    <Prazo tarefa={t} />
                  </div>
                  {seletorStatus(t)}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        /* ===================== VISÃO KANBAN ===================== */
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          {STATUS.map((col) => {
            const doStatus = filtradas.filter((t) => t.status === col.value)
            const alvo = colunaAlvo === col.value && arrastando !== null
            return (
              <section
                key={col.value}
                data-coluna={col.value}
                onDragOver={(e) => {
                  e.preventDefault()
                  setColunaAlvo(col.value)
                }}
                onDragLeave={() => setColunaAlvo((c) => (c === col.value ? null : c))}
                onDrop={(e) => {
                  e.preventDefault()
                  const t = tarefas.find((x) => x.id === e.dataTransfer.getData('text/plain'))
                  if (t) mudarStatus(t, col.value)
                  setArrastando(null)
                  setColunaAlvo(null)
                }}
                className={`rounded-2xl border p-3 min-h-[240px] transition-colors ${
                  alvo ? 'border-[#FFD400]/70 bg-ctx-15140e' : 'border-ctx-262626 bg-ctx-0d0d0d'
                }`}
              >
                <header className="flex items-center justify-between px-1 pb-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: col.cor }}>
                    <span className="w-2 h-2 rounded-full" style={{ background: col.cor }} />
                    {col.label}
                    <span className="font-mono text-ctx-9ca3af">{doStatus.length}</span>
                  </h2>
                  <button
                    onClick={() => abrirNova(col.value)}
                    className="p-1 rounded-md text-ctx-9ca3af hover:text-ctx-brand hover:bg-ctx-1a1a1a"
                    aria-label={`Nova tarefa em ${col.label}`}
                    title="Nova tarefa nesta coluna"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </header>
                <div className="space-y-2">
                  {doStatus.length === 0 && (
                    <p className="text-xs text-ctx-666666 italic text-center py-6">
                      Arraste uma tarefa para cá
                    </p>
                  )}
                  {doStatus.map((t) => (
                    <article
                      key={t.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', t.id)
                        setArrastando(t.id)
                      }}
                      onDragEnd={() => {
                        setArrastando(null)
                        setColunaAlvo(null)
                      }}
                      onClick={() => abrirEdicao(t)}
                      className={`group bg-ctx-141414 border rounded-xl p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-[#FFD400]/60 transition-colors ${
                        estaAtrasada(t) ? 'border-[#EF4444]/50' : 'border-ctx-262626'
                      } ${arrastando === t.id ? 'opacity-40' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-sm font-semibold text-ctx-fg leading-snug ${t.status === 'concluida' ? 'line-through opacity-60' : ''}`}>
                          {t.nome}
                        </p>
                        <GripVertical className="w-4 h-4 text-ctx-555555 shrink-0 hidden md:block" />
                      </div>
                      {t.descricao && <p className="text-xs text-ctx-9ca3af line-clamp-2">{t.descricao}</p>}
                      <div className="flex flex-wrap items-center gap-2">
                        <Etiqueta {...urgenciaInfo(t.urgencia)} />
                        <Prazo tarefa={t} />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-ctx-1f1f1f">
                        <span className="text-[11px] text-ctx-777777 truncate">{autor(t)}</span>
                        <div className="flex items-center gap-1">
                          {/* no celular não dá para arrastar: muda pelo seletor */}
                          <div className="md:hidden">
                            {seletorStatus(t)}
                          </div>
                          {acoes(t)}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {/* Formulário de criar / editar */}
      <Dialog open={formAberto} onOpenChange={setFormAberto}>
        <DialogContent className="bg-ctx-111111 border-ctx-262626 text-ctx-fg">
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar tarefa' : 'Nova tarefa'}</DialogTitle>
            <DialogDescription className="text-ctx-9ca3af">
              Preencha o nome; os demais campos ajudam a priorizar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-ctx-9ca3af">Nome da tarefa</span>
              <input
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                maxLength={200}
                autoFocus
                placeholder="Ex.: Enviar relatório de rentabilidade"
                className="w-full bg-ctx-171717 border border-ctx-262626 rounded-lg px-3 py-2 text-sm text-ctx-fg placeholder:text-ctx-525252 focus:outline-none focus:border-[#FFD400] focus:ring-2 focus:ring-[#FFD400]/40"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-ctx-9ca3af">Descrição detalhada</span>
              <textarea
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                rows={5}
                maxLength={10000}
                placeholder="O que precisa ser feito, contexto, links..."
                className="w-full bg-ctx-171717 border border-ctx-262626 rounded-lg px-3 py-2 text-sm text-ctx-fg placeholder:text-ctx-525252 focus:outline-none focus:border-[#FFD400] focus:ring-2 focus:ring-[#FFD400]/40 resize-y"
              />
            </label>
            <div className="space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-ctx-9ca3af">Urgência</span>
              <div className="grid grid-cols-3 gap-2">
                {URGENCIAS.map((u) => {
                  const ativo = form.urgencia === u.value
                  return (
                    <button
                      key={u.value}
                      type="button"
                      onClick={() => setForm({ ...form, urgencia: u.value })}
                      className={`py-2 rounded-lg border text-sm font-semibold transition-colors ${
                        ativo ? '' : 'border-ctx-262626 text-ctx-9ca3af hover:text-ctx-fg'
                      }`}
                      style={ativo ? { color: u.cor, borderColor: u.cor, background: `${u.cor}1A` } : undefined}
                    >
                      {u.label}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-ctx-9ca3af">Prazo de entrega</span>
                <input
                  type="date"
                  value={form.prazo}
                  onChange={(e) => setForm({ ...form, prazo: e.target.value })}
                  className="w-full bg-ctx-171717 border border-ctx-262626 rounded-lg px-3 py-2 text-sm text-ctx-fg focus:outline-none focus:border-[#FFD400]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-ctx-9ca3af">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TarefaStatus })}
                  className="w-full bg-ctx-171717 border border-ctx-262626 rounded-lg px-3 py-2 text-sm text-ctx-fg focus:outline-none focus:border-[#FFD400] cursor-pointer"
                >
                  {STATUS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {editando && (
              <p className="text-[11px] text-ctx-777777">
                Criada por {autor(editando)} · status atual: {statusInfo(editando.status).label}
              </p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <button
              onClick={() => setFormAberto(false)}
              className="px-4 py-2 rounded-lg border border-ctx-262626 text-sm text-ctx-9ca3af hover:text-ctx-fg"
            >
              Cancelar
            </button>
            <button
              onClick={salvar}
              disabled={salvando}
              className="px-4 py-2 rounded-lg bg-[#FFD400] hover:bg-[#E6BF00] text-black text-sm font-bold disabled:opacity-60 inline-flex items-center gap-2"
            >
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              {editando ? 'Salvar alterações' : 'Criar tarefa'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação de exclusão */}
      <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <AlertDialogContent className="bg-ctx-111111 border-ctx-262626 text-ctx-fg">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir tarefa?</AlertDialogTitle>
            <AlertDialogDescription className="text-ctx-9ca3af">
              "{excluindo?.nome}" será apagada para todos. Isso não pode ser desfeito.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-ctx-262626 text-ctx-9ca3af hover:text-ctx-fg hover:bg-ctx-1a1a1a">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusao} className="bg-[#EF4444] hover:bg-[#DC2626] text-white">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
