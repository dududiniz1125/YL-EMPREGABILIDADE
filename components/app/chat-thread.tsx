"use client"

import { Fragment, useCallback, useEffect, useRef, useState } from "react"
import { AlertCircle, Loader2, SendHorizontal } from "lucide-react"

import { avisarMensagens } from "@/components/app/use-nao-lidas"
import { chaveDia, formatHora, rotuloDia } from "@/lib/chat-format"
import { getBrowserSupabase } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

export type ChatMsg = { id: number; texto: string; de_admin: boolean; created_at: string }
type Local = ChatMsg & { local?: "enviando" | "falhou"; tempId?: string }

const MAX = 2000
const COLS = "id, texto, de_admin, created_at"

/**
 * Conversa estilo chat. Envia direto ao Supabase (a RLS confere quem pode
 * escrever) e recebe as respostas em tempo real; sem tempo real, confere
 * novas mensagens a cada 15 s enquanto a tela está aberta.
 */
export function ChatThread({
  conversaId,
  inicial,
  viewer,
  outroLado,
}: {
  conversaId: string
  inicial: ChatMsg[]
  viewer: "candidato" | "admin"
  /** como chamar o outro lado ("Equipe YL" ou o nome do candidato) */
  outroLado: string
}) {
  const [msgs, setMsgs] = useState<Local[]>(inicial)
  const [texto, setTexto] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const fimRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const realtimeOk = useRef(false)
  const seq = useRef(0)
  const lastId = useRef(inicial.reduce((m, x) => Math.max(m, x.id), 0))
  const souAdmin = viewer === "admin"

  const marcarLida = useCallback(async () => {
    if (document.visibilityState !== "visible") return
    await getBrowserSupabase().rpc("marcar_conversa_lida", { p_conversa: conversaId })
    avisarMensagens()
  }, [conversaId])

  const juntar = useCallback((novas: ChatMsg[]) => {
    if (!novas.length) return
    setMsgs((atual) => {
      const ids = new Set(atual.map((m) => m.id))
      const add = novas.filter((n) => !ids.has(n.id))
      if (!add.length) return atual
      for (const n of add) lastId.current = Math.max(lastId.current, n.id)
      return ([...atual, ...add] as Local[]).sort((a, b) => (a.local ? 1 : 0) - (b.local ? 1 : 0) || a.id - b.id)
    })
  }, [])

  const buscarNovas = useCallback(async () => {
    const { data } = await getBrowserSupabase()
      .from("mensagens")
      .select(COLS)
      .eq("conversa_id", conversaId)
      .gt("id", lastId.current)
      .order("id")
      .limit(100)
    if (data?.length) {
      juntar(data as ChatMsg[])
      void marcarLida()
    }
  }, [conversaId, juntar, marcarLida])

  // tempo real + plano B
  useEffect(() => {
    void marcarLida()
    const supabase = getBrowserSupabase()
    const channel = supabase
      .channel(`conversa-${conversaId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "mensagens", filter: `conversa_id=eq.${conversaId}` },
        (payload) => {
          juntar([payload.new as ChatMsg])
          void marcarLida()
        }
      )
      .subscribe((status) => {
        const ok = status === "SUBSCRIBED"
        // ao (re)conectar, pega o que chegou enquanto estava desconectado
        if (ok && !realtimeOk.current) void buscarNovas()
        realtimeOk.current = ok
      })
    const poll = setInterval(() => {
      if (!realtimeOk.current && document.visibilityState === "visible") void buscarNovas()
    }, 15_000)
    const onVisible = () => {
      if (document.visibilityState === "visible") void buscarNovas()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(poll)
      document.removeEventListener("visibilitychange", onVisible)
      void supabase.removeChannel(channel)
    }
  }, [conversaId, juntar, buscarNovas, marcarLida])

  // rola até a última mensagem
  const qtd = msgs.length
  useEffect(() => {
    // vai até o fim da página (a caixa de texto fixa embaixo não cobre a última mensagem)
    if (fimRef.current) window.scrollTo(0, document.documentElement.scrollHeight)
  }, [qtd])

  async function enviar(conteudo: string, tempId?: string) {
    const t = conteudo.trim()
    if (!t) return
    if (t.length > MAX) {
      setErro(`A mensagem passou de ${MAX} caracteres. Divida em partes.`)
      return
    }
    setErro(null)
    const id = tempId ?? `tmp-${++seq.current}`
    const provisoria: Local = { id: Number.MAX_SAFE_INTEGER, texto: t, de_admin: souAdmin, created_at: new Date().toISOString(), local: "enviando", tempId: id }
    setMsgs((atual) => [...atual.filter((m) => m.tempId !== id), provisoria])
    const { data, error } = await getBrowserSupabase().from("mensagens").insert({ conversa_id: conversaId, texto: t }).select(COLS).single()
    if (error || !data) {
      setMsgs((atual) => atual.map((m) => (m.tempId === id ? { ...m, local: "falhou" } : m)))
      setErro(
        error?.message?.toLowerCase().includes("fetch")
          ? "Sem conexão. A mensagem não foi enviada: toque em “Tentar de novo”."
          : "Não foi possível enviar. Toque em “Tentar de novo”."
      )
      return
    }
    setMsgs((atual) => {
      const sem = atual.filter((m) => m.tempId !== id && m.id !== (data as ChatMsg).id)
      lastId.current = Math.max(lastId.current, (data as ChatMsg).id)
      return ([...sem, data as ChatMsg] as Local[]).sort((a, b) => (a.local ? 1 : 0) - (b.local ? 1 : 0) || a.id - b.id)
    })
    avisarMensagens()
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    submit()
  }

  function submit() {
    const t = texto
    if (!t.trim()) {
      inputRef.current?.focus()
      return
    }
    setTexto("")
    void enviar(t)
    inputRef.current?.focus()
  }

  // a caixa de texto cresce até 6 linhas
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`
  }, [texto])

  return (
    <div className="flex min-w-0 flex-col">
      {msgs.length === 0 ? (
        <p className="text-ink-soft border-line rounded-3xl border border-dashed bg-white/50 px-5 py-10 text-center">
          Nenhuma mensagem ainda. Escreva abaixo.
        </p>
      ) : (
        <ol className="flex flex-col gap-2" aria-label={`Mensagens com ${outroLado}`} data-testid="chat-lista">
          {msgs.map((m, i) => {
            const minha = m.de_admin === souAdmin
            const separador = i === 0 || chaveDia(msgs[i - 1].created_at) !== chaveDia(m.created_at)
            return (
              <Fragment key={m.tempId ?? m.id}>
                {separador && (
                  <li className="text-ink-soft my-2 self-center rounded-full bg-white/80 px-3 py-1 text-xs font-semibold" suppressHydrationWarning>
                    {rotuloDia(m.created_at)}
                  </li>
                )}
                <li
                  className={cn("flex max-w-[85%] flex-col sm:max-w-[70%]", minha ? "items-end self-end" : "items-start self-start")}
                  data-testid="chat-msg"
                  data-minha={minha ? "1" : "0"}
                >
                  {!minha && <span className="text-ink-soft mb-0.5 px-1 text-xs font-semibold">{m.de_admin ? "Equipe YL" : outroLado}</span>}
                  <div
                    className={cn(
                      "rounded-3xl px-4 py-2.5 text-[1rem] leading-relaxed break-words whitespace-pre-wrap [overflow-wrap:anywhere]",
                      minha
                        ? souAdmin
                          ? "bg-ink text-paper rounded-br-lg"
                          : "bg-sprout-deep rounded-br-lg text-white"
                        : "border-line text-ink rounded-bl-lg border bg-white",
                      m.local === "falhou" && "opacity-70"
                    )}
                  >
                    {m.texto}
                  </div>
                  <span className="text-ink-soft mt-0.5 flex items-center gap-1 px-1 text-xs" suppressHydrationWarning>
                    {m.local === "enviando" ? (
                      <>
                        <Loader2 className="size-3 animate-spin" aria-hidden /> enviando…
                      </>
                    ) : m.local === "falhou" ? (
                      <>
                        <AlertCircle className="text-destructive size-3" aria-hidden />
                        <span className="text-destructive">não enviada</span>
                        <button type="button" className="text-ink min-h-8 px-1 font-semibold underline underline-offset-2" onClick={() => void enviar(m.texto, m.tempId)}>
                          Tentar de novo
                        </button>
                      </>
                    ) : (
                      formatHora(m.created_at)
                    )}
                  </span>
                </li>
              </Fragment>
            )
          })}
        </ol>
      )}
      <div ref={fimRef} />

      <form
        onSubmit={onSubmit}
        className="bg-paper/95 border-line sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 -mx-4 mt-4 border-t px-4 pt-3 pb-3 backdrop-blur sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:rounded-t-3xl lg:border-x lg:px-4"
      >
        {erro && (
          <p role="alert" className="bg-destructive/10 text-destructive mb-2 rounded-2xl px-3 py-2 text-sm font-medium">
            {erro}
          </p>
        )}
        <div className="flex items-end gap-2">
          <label htmlFor={`msg-${conversaId}`} className="sr-only">
            Escreva sua mensagem
          </label>
          <textarea
            id={`msg-${conversaId}`}
            ref={inputRef}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              // Enter envia no computador; no celular, Enter pula linha e o botão envia
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                e.preventDefault()
                submit() // (requestSubmit não existe no Safari 15)
              }
            }}
            rows={1}
            maxLength={MAX}
            placeholder="Escreva sua mensagem…"
            className="border-line text-ink placeholder:text-ink-soft/70 focus-visible:ring-ring max-h-[168px] min-h-12 min-w-0 flex-1 resize-none rounded-3xl border bg-white px-4 py-3 text-base outline-none focus-visible:ring-2"
          />
          <button
            type="submit"
            aria-label="Enviar mensagem"
            className={cn(
              "inline-flex size-12 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-50",
              souAdmin ? "bg-ink" : "bg-sprout-deep"
            )}
          >
            <SendHorizontal className="size-5" aria-hidden />
          </button>
        </div>
        {texto.length > MAX - 200 && (
          <p className="text-ink-soft mt-1 text-right text-xs">
            {texto.length}/{MAX}
          </p>
        )}
      </form>
    </div>
  )
}
