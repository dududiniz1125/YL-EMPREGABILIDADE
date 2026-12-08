"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"

import { getBrowserSupabase } from "@/lib/supabase/client"

/** Evento disparado quando uma conversa é lida/enviada, para o contador atualizar na hora. */
export const MENSAGENS_EVENT = "yl:mensagens"

export function avisarMensagens() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MENSAGENS_EVENT))
}

/**
 * Quantidade de mensagens não lidas (candidato: respostas da YL; admin: mensagens
 * dos candidatos). Atualiza em tempo real pelo Supabase Realtime; se o tempo
 * real não conectar, confere ao trocar de tela, ao voltar para a aba e a cada minuto.
 */
export function useNaoLidas(enabled: boolean, initial = 0) {
  const [count, setCount] = useState(initial)
  const pathname = usePathname()
  const realtimeOk = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refresh = useCallback(async () => {
    if (!enabled) return
    const { data, error } = await getBrowserSupabase().rpc("mensagens_nao_lidas")
    if (!error && typeof data === "number") setCount(data)
  }, [enabled])

  // pequeno atraso: junta vários avisos seguidos numa consulta só
  const refreshSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void refresh(), 400)
  }, [refresh])

  useEffect(() => {
    refreshSoon()
  }, [pathname, refreshSoon])

  useEffect(() => {
    if (!enabled) return
    const supabase = getBrowserSupabase()
    const channel = supabase
      .channel(`nao-lidas-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mensagens" }, () => refreshSoon())
      .subscribe((status) => {
        realtimeOk.current = status === "SUBSCRIBED"
      })
    const onVisible = () => document.visibilityState === "visible" && refreshSoon()
    window.addEventListener(MENSAGENS_EVENT, refreshSoon)
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", refreshSoon)
    const poll = setInterval(() => {
      if (!realtimeOk.current && document.visibilityState === "visible") void refresh()
    }, 60_000)
    return () => {
      void supabase.removeChannel(channel)
      window.removeEventListener(MENSAGENS_EVENT, refreshSoon)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", refreshSoon)
      clearInterval(poll)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [enabled, refresh, refreshSoon])

  return count
}
