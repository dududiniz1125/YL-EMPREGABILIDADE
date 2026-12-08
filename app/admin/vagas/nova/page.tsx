import { PageHeader } from "@/components/app/app-shell"
import { EmpresaPicker } from "@/components/app/empresa-picker"
import { ButtonLink, Card, Flash } from "@/components/app/ui"
import { VagaForm } from "@/components/app/vaga-form"
import { criarVagaAdmin } from "@/app/admin/actions"
import { requireRole } from "@/lib/auth"
import { getPublicConfig } from "@/lib/public-config"
import { getServerSupabase } from "@/lib/supabase/server"

const erros: Record<string, string> = {
  empresa: "Escolha uma empresa cadastrada ou digite o nome da empresa.",
  dados: "Preencha o título e a área da vaga.",
  sql: "Para publicar com o nome digitado, falta rodar no Supabase o SQL da vaga sem conta (migration 0700). Com empresa cadastrada já funciona.",
  salvar: "Não foi possível salvar a vaga. Tente de novo.",
}

export default async function AdminNovaVaga({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const sp = await searchParams
  const supabase = await getServerSupabase()
  const [, { categorias }, { data: empresas }] = await Promise.all([
    requireRole("admin"),
    getPublicConfig(),
    supabase.from("empresas").select("id, nome, status").neq("status", "bloqueada").order("nome"),
  ])
  return (
    <>
      {sp.erro && <Flash tone="error">{erros[sp.erro] ?? erros.salvar}</Flash>}
      <PageHeader
        title="Nova vaga"
        description="A vaga é publicada na hora, já como aberta para os candidatos."
        actions={<ButtonLink href="/admin/vagas/" tone="outline">← Vagas</ButtonLink>}
      />
      <Card className="max-w-3xl">
        <VagaForm
          action={criarVagaAdmin}
          categorias={categorias}
          submitLabel="Publicar vaga"
          tone="admin"
          before={<EmpresaPicker empresas={empresas ?? []} />}
        />
      </Card>
    </>
  )
}
