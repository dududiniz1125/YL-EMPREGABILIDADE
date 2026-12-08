import Link from "next/link"
import { ChevronRight } from "lucide-react"

import { quandoCurto } from "@/lib/chat-format"
import { cn } from "@/lib/utils"

export type ConversaResumo = {
  id: string
  assunto: string
  vaga_id: string | null
  geral: boolean
  ultima_mensagem: string | null
  ultima_mensagem_em: string
  ultima_de_admin: boolean
  candidato_nome: string
  nao_lidas_admin: number
  nao_lidas_candidato: number
}

/** Lista de conversas (caixa de entrada) para candidato ou admin. */
export function ConversaLista({ itens, viewer, base }: { itens: ConversaResumo[]; viewer: "candidato" | "admin"; base: string }) {
  return (
    <ul className="bg-card border-line/80 divide-line divide-y overflow-hidden rounded-3xl border shadow-[var(--shadow-soft)]" data-testid="conversas">
      {itens.map((c) => {
        const naoLidas = viewer === "admin" ? c.nao_lidas_admin : c.nao_lidas_candidato
        const titulo = viewer === "admin" ? c.candidato_nome : c.geral ? "Equipe YL · Geral" : c.assunto
        const sub = viewer === "admin" ? (c.geral ? "Geral" : `Vaga: ${c.assunto}`) : c.geral ? null : "Sobre a vaga"
        const prefixo = viewer === "admin" ? (c.ultima_de_admin ? "Você: " : "") : c.ultima_de_admin ? "YL: " : "Você: "
        return (
          <li key={c.id}>
            <Link
              href={`${base}${c.id}/`}
              className={cn("hover:bg-paper-dim/60 flex min-h-20 items-center gap-3 px-4 py-3 sm:px-5", naoLidas > 0 && "bg-sprout-soft/30")}
              data-testid="conversa-item"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={cn("text-ink truncate", naoLidas > 0 ? "font-bold" : "font-semibold")}>{titulo}</p>
                  <span className={cn("shrink-0 text-xs", naoLidas > 0 ? "text-sprout-deep font-bold" : "text-ink-soft")} suppressHydrationWarning>
                    {quandoCurto(c.ultima_mensagem_em)}
                  </span>
                </div>
                {sub && <p className="text-ink-soft truncate text-sm">{sub}</p>}
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className={cn("truncate text-[0.95rem]", naoLidas > 0 ? "text-ink font-medium" : "text-ink-soft")}>
                    {c.ultima_mensagem ? `${prefixo}${c.ultima_mensagem}` : "Sem mensagens"}
                  </p>
                  {naoLidas > 0 && (
                    <span className="bg-destructive inline-flex min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold text-white">
                      {naoLidas}
                      <span className="sr-only"> não {naoLidas === 1 ? "lida" : "lidas"}</span>
                    </span>
                  )}
                </div>
              </div>
              <ChevronRight className="text-ink-soft size-5 shrink-0" aria-hidden />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
