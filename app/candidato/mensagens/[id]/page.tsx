import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { ChatThread, type ChatMsg } from "@/components/app/chat-thread"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

export default async function ConversaCandidato({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const supabase = await getServerSupabase()
  // RLS: só abre se a conversa for deste candidato
  const [, { data: conversa }, { data: msgs }] = await Promise.all([
    requireRole("candidato"),
    supabase.from("conversas").select("id, assunto, geral, vaga_id").eq("id", id).maybeSingle(),
    supabase.from("mensagens").select("id, texto, de_admin, created_at").eq("conversa_id", id).order("id", { ascending: false }).limit(300),
  ])
  if (!conversa) notFound()
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center gap-2">
        <Link href="/candidato/mensagens/" aria-label="Voltar para Mensagens" className="text-ink hover:bg-paper-dim inline-flex size-11 shrink-0 items-center justify-center rounded-full">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0">
          <h1 className="text-ink truncate text-xl font-semibold sm:text-2xl">Equipe YL</h1>
          <p className="text-ink-soft truncate text-sm">
            {conversa.geral ? "Assunto geral" : (
              <>
                Sobre a vaga{" "}
                {conversa.vaga_id ? (
                  <Link href={`/candidato/vagas/${conversa.vaga_id}/`} className="font-semibold underline underline-offset-2">
                    {conversa.assunto}
                  </Link>
                ) : (
                  conversa.assunto
                )}
              </>
            )}
          </p>
        </div>
      </div>
      <ChatThread conversaId={id} inicial={((msgs ?? []) as ChatMsg[]).reverse()} viewer="candidato" outroLado="Equipe YL" />
    </div>
  )
}
