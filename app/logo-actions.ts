"use server"

import { revalidatePath } from "next/cache"

import { logAdmin } from "@/lib/admin-log"
import { getSession } from "@/lib/auth"
import { isLogoPathFor, LOGO_BUCKET, logoFolder } from "@/lib/logo"
import { getServerSupabase } from "@/lib/supabase/server"

export type LogoResult = { ok: true } | { ok: false; error: string }

/**
 * Grava (ou remove, com path = null) o logo de uma empresa ou de uma vaga com
 * nome digitado. O arquivo já foi enviado pelo navegador direto ao Storage
 * (as políticas do bucket só deixam a própria empresa ou o admin enviar).
 * Aqui conferimos o dono de novo, salvamos o caminho e apagamos os arquivos antigos.
 */
export async function salvarLogo(alvo: "empresa" | "vaga", id: string, path: string | null): Promise<LogoResult> {
  const s = await getSession()
  if (!s) return { ok: false, error: "Sua sessão expirou. Entre de novo." }
  if (alvo !== "empresa" && alvo !== "vaga") return { ok: false, error: "Pedido inválido." }
  const isAdmin = s.role === "admin"
  if (!isAdmin && !(alvo === "empresa" && s.role === "empresa" && s.userId === id)) {
    return { ok: false, error: "Você não tem permissão para trocar este logo." }
  }
  if (path !== null && !isLogoPathFor(alvo, id, path)) return { ok: false, error: "Arquivo inválido." }

  const supabase = await getServerSupabase()
  if (alvo === "empresa") {
    const { data, error } = await supabase.from("empresas").update({ logo_path: path }).eq("id", id).select("id")
    if (error || !data?.length) return { ok: false, error: "Não foi possível salvar o logo. Tente de novo." }
  } else {
    const { data: vaga } = await supabase.from("vagas").select("empresa_id").eq("id", id).maybeSingle()
    if (!vaga) return { ok: false, error: "Vaga não encontrada." }
    if (vaga.empresa_id) return { ok: false, error: "Esta vaga é de uma empresa cadastrada: troque o logo na empresa." }
    const { error } = await supabase.from("vagas").update({ empresa_logo_path: path }).eq("id", id)
    if (error) return { ok: false, error: "Não foi possível salvar o logo. Tente de novo." }
  }

  // Remove versões antigas (o nome do arquivo muda a cada envio, o que também evita cache velho)
  const folder = logoFolder(alvo, id)
  const { data: files } = await supabase.storage.from(LOGO_BUCKET).list(folder, { limit: 100 })
  const antigos = (files ?? []).map((f) => `${folder}/${f.name}`).filter((p) => p !== path)
  if (antigos.length) await supabase.storage.from(LOGO_BUCKET).remove(antigos)

  if (isAdmin) await logAdmin(s, path ? "logo.trocar" : "logo.remover", alvo, id)
  revalidatePath("/", "layout")
  return { ok: true }
}
