import { PenSquare } from "lucide-react"

import { PageHeader } from "@/components/app/app-shell"
import { ConversaLista, type ConversaResumo } from "@/components/app/conversa-lista"
import { LiveRefresh } from "@/components/app/live-refresh"
import { ButtonLink, EmptyState } from "@/components/app/ui"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

export default async function MensagensCandidato() {
  const supabase = await getServerSupabase()
  // RLS: o candidato só enxerga as próprias conversas
  const [, { data }] = await Promise.all([
    requireRole("candidato"),
    supabase.from("conversas_resumo").select("*").order("ultima_mensagem_em", { ascending: false }).limit(100),
  ])
  const itens = (data ?? []) as ConversaResumo[]
  return (
    <>
      <LiveRefresh />
      <PageHeader
        title="Mensagens"
        description="Fale com a equipe YL: dúvidas gerais ou sobre uma vaga. Respondemos por aqui."
        actions={
          <ButtonLink href="/candidato/mensagens/nova/">
            <PenSquare className="size-4" aria-hidden /> Nova mensagem
          </ButtonLink>
        }
      />
      {itens.length === 0 ? (
        <EmptyState
          title="Nenhuma conversa ainda"
          text="Tem alguma dúvida sobre seu cadastro, a prova ou uma vaga? Mande uma mensagem para a equipe YL."
          action={<ButtonLink href="/candidato/mensagens/nova/">Escrever para a YL</ButtonLink>}
        />
      ) : (
        <ConversaLista itens={itens} viewer="candidato" base="/candidato/mensagens/" />
      )}
    </>
  )
}
