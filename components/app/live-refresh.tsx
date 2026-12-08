"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"

import { MENSAGENS_EVENT } from "@/components/app/use-nao-lidas"
import { getBrowserSupabase } from "@/lib/supabase/client"

/**
 * Recarrega os dados da tela quando chega mensagem nova (Supabase Realtime).
 * Sem tempo real: recarrega ao voltar para a aba e a cada 30 s.
 */
export function LiveRefresh() {
  const router = useRouter()
  const ok = useRef(false)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null
    const refresh = () => {
      if (t) clearTimeout(t)
      t = setTimeout(() => router.refresh(), 300)
    }
    const supabase = getBrowserSupabase()
    const channel = supabase
      .channel(`lista-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mensagens" }, refresh)
      .subscribe((status) => {
        ok.current = status === "SUBSCRIBED"
      })
    const onVisible = () => document.visibilityState === "visible" && refresh()
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener(MENSAGENS_EVENT, refresh)
    const poll = setInterval(() => {
      if (!ok.current && document.visibilityState === "visible") refresh()
    }, 30_000)
    return () => {
      if (t) clearTimeout(t)
      clearInterval(poll)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener(MENSAGENS_EVENT, refresh)
      void supabase.removeChannel(channel)
    }
  }, [router])
  return null
}
