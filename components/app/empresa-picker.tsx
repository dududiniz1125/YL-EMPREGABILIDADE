"use client"

import { useState } from "react"

import { inputClass } from "@/components/forms/fields"
import { cn } from "@/lib/utils"

type Empresa = { id: string; nome: string; status: string }

/** Escolha da empresa da vaga no admin: uma cadastrada ou só o nome. */
export function EmpresaPicker({ empresas }: { empresas: Empresa[] }) {
  const [modo, setModo] = useState<"cadastrada" | "nome">(empresas.length ? "cadastrada" : "nome")
  return (
    <fieldset className="border-line/80 bg-paper/60 space-y-4 rounded-2xl border p-4">
      <legend className="text-ink px-1 text-[0.95rem] font-semibold">Empresa</legend>
      <input type="hidden" name="empresa_modo" value={modo} />
      <div role="radiogroup" aria-label="Como informar a empresa" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(
          [
            ["cadastrada", "Empresa cadastrada"],
            ["nome", "Digitar o nome"],
          ] as const
        ).map(([v, label]) => (
          <label
            key={v}
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 font-semibold",
              modo === v ? "border-ink" : "border-input"
            )}
          >
            <input
              type="radio"
              name="empresa_modo_radio"
              value={v}
              checked={modo === v}
              onChange={() => setModo(v)}
              disabled={v === "cadastrada" && !empresas.length}
              className="size-5 accent-[#1c2b2a]"
            />
            {label}
          </label>
        ))}
      </div>
      {modo === "cadastrada" ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-ink text-[0.95rem] font-semibold">Qual empresa?</span>
          <select name="empresa_id" required className={inputClass} defaultValue="">
            <option value="" disabled>
              Selecione
            </option>
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
                {e.status !== "aprovada" ? ` (${e.status === "pendente" ? "cadastro em análise" : e.status})` : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="flex flex-col gap-1.5">
          <span className="text-ink text-[0.95rem] font-semibold">Nome da empresa</span>
          <input name="empresa_nome" required minLength={2} maxLength={120} placeholder="Ex.: Loja Exemplo" className={inputClass} />
          <span className="text-ink-soft text-sm">Use quando a empresa não tem conta no site. Os inscritos ficam com a equipe YL.</span>
        </label>
      )}
    </fieldset>
  )
}
