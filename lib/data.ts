import "server-only"

import { getServerSupabase } from "@/lib/supabase/server"

export type Experiencia = { empresa: string; funcao: string; tempo: string }

export type Vaga = {
  id: string
  titulo: string
  area: string
  quantidade: number
  bairro: string | null
  salario: number | null
  entrevista_em: string | null
  descricao: string | null
  status: "pendente" | "aberta" | "encerrada"
  created_at: string
  empresa_id: string | null
}

export async function db() {
  return getServerSupabase()
}

/** Colunas de vaga usadas nas telas (evita select *) */
export const VAGA_COLS = "id, titulo, area, quantidade, bairro, salario, entrevista_em, descricao, status, created_at, empresa_id"

export type Marca = { empresa: string | null; logo_path: string | null }

/** Nome e logo da empresa de cada vaga (pela view vagas_marca, que respeita quem pode ver a vaga). */
export async function getMarcas(ids: string[]): Promise<Map<string, Marca>> {
  if (ids.length === 0) return new Map()
  const supabase = await getServerSupabase()
  const { data } = await supabase.from("vagas_marca").select("vaga_id, empresa, logo_path").in("vaga_id", ids)
  return new Map((data ?? []).map((m) => [m.vaga_id as string, { empresa: m.empresa as string | null, logo_path: m.logo_path as string | null }]))
}
