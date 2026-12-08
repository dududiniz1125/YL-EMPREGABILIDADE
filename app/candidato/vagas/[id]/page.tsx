import { notFound } from "next/navigation"
import { Banknote, CalendarClock, MapPin, MessageCircle, Users } from "lucide-react"

import { SubmitButton } from "@/components/app/confirm-submit"
import { EmpresaLogo } from "@/components/app/empresa-logo"
import { ButtonLink, Card, Flash, StatusBadge } from "@/components/app/ui"
import { candidatar } from "@/app/candidato/actions"
import { requireRole } from "@/lib/auth"
import { getMarcas, VAGA_COLS, type Vaga } from "@/lib/data"
import { formatBRL, formatDateTime } from "@/lib/parse"
import { getServerSupabase } from "@/lib/supabase/server"

export default async function VagaCandidatoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const supabase = await getServerSupabase()
  // RLS: o candidato só vê vagas abertas ou em que já se candidatou
  const [, { data: vaga }, { data: minha }, marcas] = await Promise.all([
    requireRole("candidato"),
    supabase.from("vagas").select(VAGA_COLS).eq("id", id).maybeSingle(),
    supabase.from("candidaturas").select("status").eq("vaga_id", id).maybeSingle(),
    getMarcas([id]),
  ])
  if (!vaga) notFound()
  const v = vaga as Vaga
  const marca = marcas.get(id) ?? null
  const back = `/candidato/vagas/${id}/`

  return (
    <>
      {sp.ok === "candidatura" && <Flash>Candidatura enviada! Acompanhe em “Candidaturas”.</Flash>}
      {sp.erro && <Flash tone="error">Não foi possível se candidatar. A vaga pode ter sido encerrada.</Flash>}
      <div className="mb-4">
        <ButtonLink href="/candidato/vagas/" tone="outline">
          ← Vagas
        </ButtonLink>
      </div>
      <Card>
        <div className="flex items-start gap-4">
          <EmpresaLogo nome={marca?.empresa} path={marca?.logo_path} size="lg" />
          <div className="min-w-0 flex-1">
            {marca?.empresa && <p className="text-ink-soft font-medium">{marca.empresa}</p>}
            <p className="text-sprout-deep text-sm font-semibold">{v.area}</p>
            <h1 className="text-ink mt-0.5 text-[1.7rem] leading-tight font-semibold sm:text-3xl">{v.titulo}</h1>
          </div>
          {v.status !== "aberta" && <StatusBadge status={v.status} />}
        </div>
        <ul className="text-ink-soft mt-5 grid gap-2 sm:grid-cols-2">
          {v.bairro && (
            <li className="flex items-center gap-2">
              <MapPin className="size-4 shrink-0" aria-hidden /> {v.bairro}
            </li>
          )}
          <li className="flex items-center gap-2">
            <Banknote className="size-4 shrink-0" aria-hidden /> {v.salario !== null ? formatBRL(v.salario) : "Salário a combinar"}
          </li>
          {v.entrevista_em && (
            <li className="flex items-center gap-2">
              <CalendarClock className="size-4 shrink-0" aria-hidden /> Entrevista: {formatDateTime(v.entrevista_em)}
            </li>
          )}
          <li className="flex items-center gap-2">
            <Users className="size-4 shrink-0" aria-hidden /> {v.quantidade} {v.quantidade > 1 ? "vagas" : "vaga"}
          </li>
        </ul>
        {v.descricao && (
          <>
            <h2 className="text-ink mt-6 text-lg font-semibold">Sobre a vaga</h2>
            <p className="text-ink-soft mt-2 leading-relaxed whitespace-pre-line">{v.descricao}</p>
          </>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          {minha ? (
            <span className="text-ink-soft inline-flex min-h-11 items-center gap-2 font-medium">
              Você já se candidatou <StatusBadge status={minha.status} />
            </span>
          ) : v.status === "aberta" ? (
            <form action={candidatar}>
              <input type="hidden" name="vaga_id" value={v.id} />
              <input type="hidden" name="back" value={back} />
              <SubmitButton pendingLabel="Enviando…">Quero me candidatar</SubmitButton>
            </form>
          ) : null}
          <ButtonLink href={`/candidato/mensagens/nova/?vaga=${v.id}`} tone="outline">
            <MessageCircle className="size-4" aria-hidden /> Tirar dúvida com a YL
          </ButtonLink>
        </div>
      </Card>
    </>
  )
}
