"use server"

import { redirect } from "next/navigation"

import { logAdmin } from "@/lib/admin-log"
import { getSession } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim()
const uuid = (v: string) => (/^[0-9a-f-]{36}$/i.test(v) ? v : null)

/** Abre (ou reaproveita) uma conversa e envia a primeira mensagem. Candidato ou admin. */
export async function iniciarConversa(f: FormData) {
  const s = await getSession()
  if (!s || (s.role !== "candidato" && s.role !== "admin")) redirect("/entrar/")
  const base = s.role === "admin" ? "/admin/mensagens" : "/candidato/mensagens"
  const vaga = uuid(str(f, "vaga"))
  const candidato = s.role === "admin" ? uuid(str(f, "candidato")) : null
  const texto = str(f, "texto").slice(0, 2000)
  const voltar = new URLSearchParams({ ...(vaga ? { vaga } : {}), ...(candidato ? { candidato } : {}) })
  if (!texto) redirect(`${base}/nova/?${voltar}&erro=texto`)
  if (s.role === "admin" && !candidato) redirect(`${base}/?erro=candidato`)

  const { data, error } = await (await getServerSupabase()).rpc("abrir_conversa", {
    p_texto: texto,
    p_vaga: vaga,
    p_candidato: candidato,
  })
  if (error || !data) {
    const tipo = error?.code === "PGRST202" || error?.code === "42883" ? "sql" : error?.message?.includes("vaga") ? "vaga" : "enviar"
    redirect(`${base}/nova/?${voltar}&erro=${tipo}`)
  }
  if (s.role === "admin") await logAdmin(s, "mensagem.iniciar", "candidato", candidato ?? undefined)
  redirect(`${base}/${data}/`)
}
