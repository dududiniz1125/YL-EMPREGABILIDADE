import { SUPABASE_URL } from "@/lib/supabase/env"

/** Bucket público do Supabase Storage com os logos das empresas. */
export const LOGO_BUCKET = "logos"
/** Tamanho máximo do arquivo salvo (o bucket também recusa acima disso). */
export const LOGO_MAX_BYTES = 2 * 1024 * 1024
/** Lado do quadrado salvo, em pixels. */
export const LOGO_SIDE = 512
export const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const

/** URL pública do logo a partir do caminho salvo no banco. */
export function logoUrl(path: string | null | undefined): string | null {
  if (!path || !SUPABASE_URL) return null
  return `${SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/public/${LOGO_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`
}

/** Até duas iniciais do nome da empresa ("Padaria Pão Quente" → "PQ"). */
export function iniciais(nome: string | null | undefined): string {
  const palavras = (nome ?? "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
  const fortes = palavras.filter((p) => p.length > 2 || /\d/.test(p))
  const base = fortes.length ? fortes : palavras
  if (base.length === 0) return "?"
  if (base.length === 1) return base[0].slice(0, 2).toUpperCase()
  return (base[0][0] + base[base.length - 1][0]).toUpperCase()
}

/** Pasta de cada alvo dentro do bucket (as políticas do Storage conferem isso). */
export function logoFolder(alvo: "empresa" | "vaga", id: string) {
  return `${alvo === "empresa" ? "empresas" : "vagas"}/${id}`
}

export function isLogoPathFor(alvo: "empresa" | "vaga", id: string, path: string) {
  const folder = logoFolder(alvo, id)
  return path.startsWith(folder + "/") && /^[A-Za-z0-9._-]+$/.test(path.slice(folder.length + 1))
}
