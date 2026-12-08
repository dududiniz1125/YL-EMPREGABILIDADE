const TZ = "America/Sao_Paulo"

const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })
const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" })
const diaCurto = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" })

export function chaveDia(iso: string) {
  return dia.format(new Date(iso))
}

export function formatHora(iso: string) {
  return hora.format(new Date(iso))
}

/** "Hoje", "Ontem" ou a data, para separar as mensagens por dia. */
export function rotuloDia(iso: string, agora = new Date()) {
  const d = chaveDia(iso)
  if (d === dia.format(agora)) return "Hoje"
  if (d === dia.format(new Date(agora.getTime() - 86_400_000))) return "Ontem"
  return d
}

/** Horário curto para listas: "14:05" (hoje), "Ontem" ou "05/12". */
export function quandoCurto(iso: string, agora = new Date()) {
  const r = rotuloDia(iso, agora)
  if (r === "Hoje") return formatHora(iso)
  if (r === "Ontem") return r
  return diaCurto.format(new Date(iso))
}
