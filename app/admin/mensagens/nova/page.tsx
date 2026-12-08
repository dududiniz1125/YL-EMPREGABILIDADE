import { notFound } from "next/navigation"

import { PageHeader } from "@/components/app/app-shell"
import { SubmitButton } from "@/components/app/confirm-submit"
import { ButtonLink, Card, Flash } from "@/components/app/ui"
import { inputClass } from "@/components/forms/fields"
import { iniciarConversa } from "@/app/mensagens-actions"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

const erros: Record<string, string> = {
  texto: "Escreva a mensagem antes de enviar.",
  sql: "As mensagens ainda não foram ativadas no banco. Rode o SQL das mensagens no Supabase.",
  enviar: "Não foi possível enviar. Tente de novo.",
  vaga: "Vaga não encontrada.",
}

export default async function NovaMensagemAdmin({ searchParams }: { searchParams: Promise<{ candidato?: string; erro?: string }> }) {
  const sp = await searchParams
  if (!sp.candidato || !/^[0-9a-f-]{36}$/i.test(sp.candidato)) notFound()
  const supabase = await getServerSupabase()
  const [, { data: cand }, { data: candidaturas }] = await Promise.all([
    requireRole("admin"),
    supabase.from("candidatos").select("id, nome").eq("id", sp.candidato).maybeSingle(),
    supabase.from("candidaturas").select("vagas(id, titulo)").eq("candidato_id", sp.candidato).order("created_at", { ascending: false }).limit(50),
  ])
  if (!cand) notFound()
  const vagas = ((candidaturas ?? []) as unknown as { vagas: { id: string; titulo: string } | null }[]).flatMap((c) => (c.vagas ? [c.vagas] : []))
  return (
    <>
      {sp.erro && <Flash tone="error">{erros[sp.erro] ?? erros.enviar}</Flash>}
      <PageHeader title={`Mensagem para ${cand.nome}`} description="O candidato vê a mensagem na aba Mensagens da área dele (sem e-mail)." />
      <Card className="max-w-2xl">
        <form action={iniciarConversa} className="space-y-5">
          <input type="hidden" name="candidato" value={cand.id} />
          <label className="flex flex-col gap-1.5">
            <span className="text-ink font-semibold">Assunto</span>
            <select name="vaga" defaultValue="" className={inputClass}>
              <option value="">Assunto geral</option>
              {vagas.length > 0 && (
                <optgroup label="Sobre uma vaga em que se candidatou">
                  {vagas.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.titulo}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-ink font-semibold">Mensagem</span>
            <textarea
              name="texto"
              required
              maxLength={2000}
              rows={5}
              className="border-input text-ink focus-visible:border-ink focus-visible:ring-ink/15 w-full rounded-xl border bg-white px-4 py-3 text-base outline-none focus-visible:ring-4"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <SubmitButton tone="admin" pendingLabel="Enviando…">
              Enviar mensagem
            </SubmitButton>
            <ButtonLink href={`/admin/candidatos/${cand.id}/`} tone="outline">
              Cancelar
            </ButtonLink>
          </div>
        </form>
      </Card>
    </>
  )
}
