import { PageHeader } from "@/components/app/app-shell"
import { ConversaLista, type ConversaResumo } from "@/components/app/conversa-lista"
import { FilterTabs } from "@/components/app/filter-tabs"
import { LiveRefresh } from "@/components/app/live-refresh"
import { btnClass, EmptyState, Flash } from "@/components/app/ui"
import { inputClass } from "@/components/forms/fields"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

export default async function AdminMensagens({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; erro?: string }> }) {
  const sp = await searchParams
  const supabase = await getServerSupabase()
  const busca = (sp.q ?? "").replace(/[%_,()]/g, "").trim()
  let q = supabase.from("conversas_resumo").select("*").order("ultima_mensagem_em", { ascending: false }).limit(200)
  if (busca) q = q.ilike("candidato_nome", `%${busca}%`)
  if (sp.status === "nao_lidas") q = q.gt("nao_lidas_admin", 0)
  const [, { data, error }, { data: total }] = await Promise.all([requireRole("admin"), q, supabase.rpc("mensagens_nao_lidas")])
  const itens = (data ?? []) as ConversaResumo[]
  const naoLidas = typeof total === "number" ? total : 0
  const extra = busca ? `&q=${encodeURIComponent(busca)}` : ""

  return (
    <>
      <LiveRefresh />
      {error && <Flash tone="error">As mensagens ainda não foram ativadas no banco. Rode o SQL das mensagens no Supabase.</Flash>}
      {sp.erro === "candidato" && <Flash tone="error">Escolha um candidato para enviar a mensagem.</Flash>}
      <PageHeader
        title="Mensagens"
        description={
          <span data-testid="admin-nao-lidas">
            {naoLidas === 0 ? "Nenhuma mensagem não lida." : naoLidas === 1 ? "1 mensagem não lida." : `${naoLidas} mensagens não lidas.`}{" "}
            Para escrever a um candidato, abra o perfil dele e toque em “Enviar mensagem”.
          </span>
        }
      />
      <form className="mb-4 flex gap-2" role="search">
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <label htmlFor="busca-msg" className="sr-only">
          Buscar por nome do candidato
        </label>
        <input id="busca-msg" name="q" type="search" defaultValue={busca} placeholder="Buscar por nome" className={inputClass} />
        <button className={btnClass("admin", "h-12 shrink-0")}>Buscar</button>
      </form>
      <FilterTabs base="/admin/mensagens/" current={sp.status} extra={extra} options={[["", "Todas"], ["nao_lidas", naoLidas ? `Não lidas (${naoLidas})` : "Não lidas"]]} />
      {itens.length === 0 ? (
        <EmptyState
          title={busca ? `Nenhuma conversa com “${busca}”` : sp.status ? "Nenhuma mensagem não lida" : "Nenhuma conversa ainda"}
          text={busca || sp.status ? undefined : "Quando um candidato mandar mensagem, ela aparece aqui."}
        />
      ) : (
        <ConversaLista itens={itens} viewer="admin" base="/admin/mensagens/" />
      )}
    </>
  )
}
