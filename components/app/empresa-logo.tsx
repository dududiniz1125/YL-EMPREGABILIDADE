"use client"

import { useState } from "react"

import { iniciais, logoUrl } from "@/lib/logo"
import { cn } from "@/lib/utils"

const sizes = {
  sm: "size-10 rounded-xl text-sm",
  md: "size-14 rounded-2xl text-lg",
  lg: "size-20 rounded-3xl text-2xl",
} as const

/** Logo da empresa; sem logo (ou se a imagem falhar), mostra as iniciais. */
export function EmpresaLogo({
  nome,
  path,
  src,
  size = "md",
  className,
}: {
  nome: string | null | undefined
  path?: string | null
  /** URL já pronta (ex.: prévia local) */
  src?: string | null
  size?: keyof typeof sizes
  className?: string
}) {
  const url = src ?? logoUrl(path)
  const [falhou, setFalhou] = useState<string | null>(null)
  const mostrarImagem = url && falhou !== url
  return (
    <span
      className={cn(
        "border-line/80 inline-flex shrink-0 items-center justify-center overflow-hidden border bg-white font-semibold select-none",
        !mostrarImagem && "bg-seed-soft text-seed-deep",
        sizes[size],
        className
      )}
      data-testid="empresa-logo"
      data-logo={mostrarImagem ? "imagem" : "iniciais"}
    >
      {mostrarImagem ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagem do Storage, já otimizada no envio
        <img
          src={url}
          alt={nome ? `Logo de ${nome}` : "Logo da empresa"}
          width={128}
          height={128}
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
          onError={() => setFalhou(url)}
        />
      ) : (
        <span aria-hidden>{iniciais(nome)}</span>
      )}
      {!mostrarImagem && <span className="sr-only">{nome ? `Logo de ${nome} (iniciais)` : "Sem logo"}</span>}
    </span>
  )
}
