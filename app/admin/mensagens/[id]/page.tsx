import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { ChatThread, type ChatMsg } from "@/components/app/chat-thread"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

export default async function ConversaAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const supabase = await getServerSupabase()
  const [, { data: conversa }, { data: msgs }] = await Promise.all([
    requireRole("admin"),
    supabase.from("conversas").select("id, assunto, geral, vaga_id, candidato_id, candidatos(nome, area_principal)").eq("id", id).maybeSingle(),
    supabase.from("mensagens").select("id, texto, de_admin, created_at").eq("conversa_id", id).order("id", { ascending: false }).limit(300),
  ])
  if (!conversa) notFound()
  const c = conversa as unknown as {
    id: string
    assunto: string
    geral: boolean
    vaga_id: string | null
    candidato_id: string
    candidatos: { nome: string; area_principal: string } | null
  }
  const nome = c.candidatos?.nome ?? "Candidato"
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center gap-2">
        <Link href="/admin/mensagens/" aria-label="Voltar para Mensagens" className="text-ink hover:bg-paper-dim inline-flex size-11 shrink-0 items-center justify-center rounded-full">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0">
          <h1 className="text-ink truncate text-xl leading-none font-semibold sm:text-2xl">
            <Link href={`/admin/candidatos/${c.candidato_id}/`} className="inline-flex min-h-11 max-w-full items-center underline-offset-4 hover:underline">
              {nome}
            </Link>
          </h1>
          <p className="text-ink-soft truncate text-sm">
            {c.candidatos?.area_principal ? `${c.candidatos.area_principal} · ` : ""}
            {c.geral ? (
              "Assunto geral"
            ) : c.vaga_id ? (
              <Link href={`/admin/vagas/${c.vaga_id}/`} className="font-semibold underline underline-offset-2">
                Vaga: {c.assunto}
              </Link>
            ) : (
              `Vaga: ${c.assunto}`
            )}
          </p>
        </div>
      </div>
      <ChatThread conversaId={id} inicial={((msgs ?? []) as ChatMsg[]).reverse()} viewer="admin" outroLado={nome.split(" ")[0]} />
    </div>
  )
}
