import type { Metadata } from "next"

import { AppShell, type NavItem } from "@/components/app/app-shell"
import { requireRole } from "@/lib/auth"
import { getServerSupabase } from "@/lib/supabase/server"

export const metadata: Metadata = { title: "Área do candidato", robots: { index: false, follow: false } }

const nav: NavItem[] = [
  { href: "/candidato/", label: "Início", icon: "home", exact: true },
  { href: "/candidato/vagas/", label: "Vagas", icon: "vagas" },
  { href: "/candidato/candidaturas/", label: "Candidaturas", icon: "candidaturas" },
  { href: "/candidato/mensagens/", label: "Mensagens", icon: "mensagens" },
  { href: "/candidato/prova/", label: "Prova", icon: "prova" },
  { href: "/candidato/perfil/", label: "Perfil", icon: "perfil" },
]

// No celular cabem 5 atalhos: a prova continua no Início e no menu do computador
const mobileNav = nav.filter((i) => i.icon !== "prova")

export default async function CandidatoLayout({ children }: { children: React.ReactNode }) {
  const supabase = await getServerSupabase()
  const [s, { data: naoLidas }] = await Promise.all([requireRole("candidato"), supabase.rpc("mensagens_nao_lidas")])
  return (
    <AppShell title="Área do candidato" tone="candidato" nav={nav}
      mobileNav={mobileNav}
      userLabel={s.email}
      mensagensHref="/candidato/mensagens/"
      naoLidasInicial={typeof naoLidas === "number" ? naoLidas : 0}
    >
      {children}
    </AppShell>
  )
}
