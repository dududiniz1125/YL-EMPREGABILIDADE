"use client"

import { forwardRef } from "react"
import { AlertTriangle } from "lucide-react"

export type AlertItem = { field: string; label: string; message: string }

/**
 * Aviso de erro bem visível no topo da etapa. Lista os campos com problema;
 * tocar num item leva até o campo.
 */
export const FormAlert = forwardRef<
  HTMLDivElement,
  { title: string; text?: React.ReactNode; items?: AlertItem[]; onGoTo?: (field: string) => void }
>(({ title, text, items = [], onGoTo }, ref) => (
  <div
    ref={ref}
    role="alert"
    tabIndex={-1}
    className="border-destructive/40 bg-destructive/10 text-ink scroll-mt-4 rounded-2xl border-2 p-4 outline-none"
  >
    <p className="text-destructive flex items-start gap-2 font-semibold">
      <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span>{title}</span>
    </p>
    {text && <div className="mt-1.5 pl-7 text-[0.95rem] leading-relaxed">{text}</div>}
    {items.length > 0 && (
      <ul className="mt-2 space-y-1 pl-7">
        {items.map((i) => (
          <li key={i.field}>
            <button
              type="button"
              onClick={() => onGoTo?.(i.field)}
              className="text-ink min-h-9 text-left text-[0.95rem] underline underline-offset-2"
            >
              <strong>{i.label}:</strong> {i.message}
            </button>
          </li>
        ))}
      </ul>
    )}
  </div>
))
FormAlert.displayName = "FormAlert"

/** Leva a tela até o campo e coloca o foco nele (funciona também em navegadores antigos). */
export function scrollToField(name: string) {
  const el =
    document.querySelector<HTMLElement>(`[name="${name}"]:not([type=hidden])`) ??
    document.querySelector<HTMLElement>(`[data-field="${name}"] input, [data-field="${name}"] select, [data-field="${name}"] textarea, [data-field="${name}"] [role=combobox]`) ??
    document.querySelector<HTMLElement>(`[data-field="${name}"]`)
  if (!el) return false
  // foco imediato (sem esperar a rolagem), para nunca roubar o foco de outro campo depois
  try {
    el.focus({ preventScroll: true })
  } catch {
    el.focus()
  }
  try {
    el.scrollIntoView({ block: "center", behavior: "smooth" })
  } catch {
    el.scrollIntoView(true)
  }
  return true
}

/** Leva a tela até o aviso do topo. */
export function scrollToAlert(el: HTMLElement | null) {
  if (!el) return
  try {
    el.focus({ preventScroll: true })
  } catch {
    el.focus()
  }
  try {
    el.scrollIntoView({ block: "start", behavior: "smooth" })
  } catch {
    el.scrollIntoView(true)
  }
}
