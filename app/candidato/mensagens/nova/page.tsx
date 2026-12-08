import { PageHeader } from "@/components/app/app-shell"
import { SubmitButton } from "@/components/app/confirm-submit"
import { ButtonLink, Card, Flash } from "@/components/app/ui"
import { inputClass } from "@/components/forms/fields"
import { iniciarConversa } from "@/app/mensagens-actions"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

const erros: Record<string, string> = {
  texto: "Escreva sua mensagem antes de enviar.",
  vaga: "Essa vaga não está mais disponível. Escolha “Assunto geral” ou outra vaga.",
  sql: "As mensagens ainda estão sendo ativadas. Tente de novo mais tarde.",
  enviar: "Não foi possível enviar. Confira a internet e tente de novo.",
}

export default async function NovaMensagemCandidato({ searchParams }: { searchParams: Promise<{ vaga?: string; erro?: string }> }) {
  const sp = await searchParams
  const supabase = await getServerSupabase()
  // vagas em que se candidatou + a vaga de onde veio (se estiver aberta)
  const [, { data: minhas }, { data: daPagina }] = await Promise.all([
    requireRole("candidato"),
    supabase.from("candidaturas").select("vagas(id, titulo)").order("created_at", { ascending: false }).limit(50),
    sp.vaga && /^[0-9a-f-]{36}$/i.test(sp.vaga)
      ? supabase.from("vagas").select("id, titulo").eq("id", sp.vaga).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const opcoes = new Map<string, string>()
  if (daPagina) opcoes.set(daPagina.id, daPagina.titulo)
  for (const c of (minhas ?? []) as unknown as { vagas: { id: string; titulo: string } | null }[]) {
    if (c.vagas) opcoes.set(c.vagas.id, c.vagas.titulo)
  }
  const selecionada = daPagina?.id ?? ""

  return (
    <>
      {sp.erro && <Flash tone="error">{erros[sp.erro] ?? erros.enviar}</Flash>}
      <PageHeader title="Nova mensagem" description="A equipe YL responde por aqui. Você vê a resposta na aba Mensagens." />
      <Card className="max-w-2xl">
        <form action={iniciarConversa} className="space-y-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-ink font-semibold">Assunto</span>
            <select name="vaga" defaultValue={selecionada} className={inputClass}>
              <option value="">Assunto geral</option>
              {opcoes.size > 0 && (
                <optgroup label="Sobre uma vaga">
                  {[...opcoes].map(([id, titulo]) => (
                    <option key={id} value={id}>
                      {titulo}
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
              placeholder="Escreva sua dúvida…"
              className="border-input text-ink placeholder:text-ink-soft/60 focus-visible:border-sprout-deep focus-visible:ring-sprout/25 w-full rounded-xl border bg-white px-4 py-3 text-base outline-none focus-visible:ring-4"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Enviando…">Enviar mensagem</SubmitButton>
            <ButtonLink href="/candidato/mensagens/" tone="outline">
              Cancelar
            </ButtonLink>
          </div>
        </form>
      </Card>
    </>
  )
}
