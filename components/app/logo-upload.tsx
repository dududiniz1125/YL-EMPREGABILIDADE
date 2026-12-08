"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ImageUp, Loader2, Minus, Plus, Trash2 } from "lucide-react"

import { EmpresaLogo } from "@/components/app/empresa-logo"
import { btnClass } from "@/components/app/ui"
import { salvarLogo } from "@/app/logo-actions"
import { LOGO_BUCKET, LOGO_MAX_BYTES, LOGO_SIDE, LOGO_TYPES, logoFolder } from "@/lib/logo"
import { getBrowserSupabase } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

/** Fotos do celular passam de 2 MB: aceitamos até 15 MB e reduzimos no aparelho antes de enviar. */
const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024
/** Lado máximo da cópia usada para recortar (leve até em celular antigo). */
const WORK_SIDE = 1600

type Tone = "empresa" | "admin"

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("decode"))
    }
    img.src = url
  })
}

/** Cópia reduzida da imagem (até WORK_SIDE px), para o recorte não pesar. */
function workingCopy(img: HTMLImageElement) {
  const w = img.naturalWidth
  const h = img.naturalHeight
  const k = Math.min(1, WORK_SIDE / Math.max(w, h))
  const c = document.createElement("canvas")
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const ctx = c.getContext("2d")
  if (!ctx) throw new Error("canvas")
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c
}

export function LogoUpload({
  alvo,
  id,
  nome,
  path,
  tone = "empresa",
  compact = false,
}: {
  alvo: "empresa" | "vaga"
  id: string
  nome: string
  path: string | null
  tone?: Tone
  compact?: boolean
}) {
  const router = useRouter()
  const uid = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  const [aberto, setAberto] = useState(!compact)
  const [fonte, setFonte] = useState<HTMLCanvasElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const [status, setStatus] = useState<"idle" | "lendo" | "salvando" | "removendo">("idle")
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  // escala para a imagem inteira caber no quadrado (zoom 1 = "inteira")
  const fit = fonte ? LOGO_SIDE / Math.max(fonte.width, fonte.height) : 1
  const maxZoom = fonte ? Math.max(3, (Math.max(fonte.width, fonte.height) / Math.min(fonte.width, fonte.height)) * 2) : 3
  const fillZoom = fonte ? Math.max(fonte.width, fonte.height) / Math.min(fonte.width, fonte.height) : 1

  const clamp = useCallback(
    (x: number, y: number, z = zoom) => {
      if (!fonte) return { x: 0, y: 0 }
      const s = fit * z
      const mx = Math.max(0, (fonte.width * s - LOGO_SIDE) / 2)
      const my = Math.max(0, (fonte.height * s - LOGO_SIDE) / 2)
      return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) }
    },
    [fonte, fit, zoom]
  )

  // desenha a prévia (é exatamente o que será salvo)
  useEffect(() => {
    const c = canvasRef.current
    if (!c || !fonte) return
    const ctx = c.getContext("2d")
    if (!ctx) return
    const s = fit * zoom
    const dw = fonte.width * s
    const dh = fonte.height * s
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, LOGO_SIDE, LOGO_SIDE)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(fonte, (LOGO_SIDE - dw) / 2 + off.x, (LOGO_SIDE - dh) / 2 + off.y, dw, dh)
  }, [fonte, fit, zoom, off])

  function mudarZoom(z: number) {
    const nz = Math.min(maxZoom, Math.max(1, z))
    setZoom(nz)
    setOff((o) => clamp(o.x, o.y, nz))
  }

  async function escolher(file: File | undefined) {
    setErro(null)
    setAviso(null)
    if (!file) return
    const tipoOk = (LOGO_TYPES as readonly string[]).includes(file.type) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name))
    if (!tipoOk) {
      setErro("Use uma imagem JPG, PNG ou WebP.")
      return
    }
    if (file.size > MAX_ORIGINAL_BYTES) {
      setErro("Essa imagem é grande demais (mais de 15 MB). Escolha outra ou tire um print do logo.")
      return
    }
    setStatus("lendo")
    try {
      const img = await loadImage(file)
      const copia = workingCopy(img)
      setFonte(copia)
      setZoom(1)
      setOff({ x: 0, y: 0 })
      setAberto(true)
    } catch {
      setErro("Não conseguimos abrir essa imagem. Tente outra (JPG, PNG ou WebP).")
    } finally {
      setStatus("idle")
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  async function salvar() {
    const c = canvasRef.current
    if (!c || !fonte) return
    setErro(null)
    setStatus("salvando")
    try {
      let blob = await toBlob(c, "image/webp", 0.9)
      // Safari não gera WebP: usa JPEG (fundo já é branco)
      if (!blob || blob.type !== "image/webp") blob = await toBlob(c, "image/jpeg", 0.9)
      if (!blob) throw new Error("Não foi possível preparar a imagem.")
      if (blob.size > LOGO_MAX_BYTES) throw new Error("A imagem final passou de 2 MB. Tente outra imagem.")
      const ext = blob.type === "image/webp" ? "webp" : "jpg"
      const filePath = `${logoFolder(alvo, id)}/logo-${Date.now()}.${ext}`
      const supabase = getBrowserSupabase()
      const { error: upErr } = await supabase.storage
        .from(LOGO_BUCKET)
        .upload(filePath, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false })
      if (upErr) {
        const msg = upErr.message.toLowerCase()
        throw new Error(
          msg.includes("fetch") || msg.includes("network")
            ? "Sem conexão. Confira a internet e tente de novo."
            : msg.includes("policy") || msg.includes("unauthorized") || msg.includes("403")
              ? "Você não tem permissão para enviar este logo. Entre de novo e tente outra vez."
              : "Não foi possível enviar o logo. Tente de novo."
        )
      }
      const r = await salvarLogo(alvo, id, filePath)
      if (!r.ok) {
        await supabase.storage.from(LOGO_BUCKET).remove([filePath])
        throw new Error(r.error)
      }
      setFonte(null)
      setAviso("Logo salvo!")
      if (compact) setAberto(false)
      router.refresh()
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : "Não foi possível enviar o logo. Tente de novo.")
    } finally {
      setStatus("idle")
    }
  }

  async function remover() {
    setErro(null)
    setAviso(null)
    setStatus("removendo")
    const r = await salvarLogo(alvo, id, null)
    setStatus("idle")
    if (!r.ok) setErro(r.error)
    else {
      setAviso("Logo removido. Agora aparecem as iniciais.")
      router.refresh()
    }
  }

  const ocupado = status !== "idle"
  const escolherBtn = (
    <label className={cn(btnClass(fonte ? "outline" : tone, "cursor-pointer"), ocupado && "pointer-events-none opacity-60")}>
      {status === "lendo" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImageUp className="size-4" aria-hidden />}
      {fonte ? "Escolher outra" : path ? "Trocar logo" : "Enviar logo"}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-describedby={`${uid}-ajuda`}
        data-testid="logo-input"
        disabled={ocupado}
        onChange={(e) => void escolher(e.target.files?.[0])}
      />
    </label>
  )

  return (
    <div className="min-w-0" data-testid={`logo-upload-${alvo}`}>
      <div className="flex flex-wrap items-center gap-3">
        <EmpresaLogo nome={nome} path={path} size={compact ? "sm" : "lg"} />
        {compact && !aberto ? (
          <button type="button" className={btnClass("outline", "min-h-11 px-4 text-sm")} onClick={() => setAberto(true)} aria-expanded={false}>
            <ImageUp className="size-4" aria-hidden /> {path ? "Trocar logo" : "Enviar logo"}
          </button>
        ) : (
          !fonte && (
            <div className="flex flex-wrap gap-2">
              {escolherBtn}
              {path && (
                <button type="button" className={btnClass("outline")} onClick={() => void remover()} disabled={ocupado}>
                  {status === "removendo" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                  Remover
                </button>
              )}
              {compact && (
                <button type="button" className={btnClass("outline")} onClick={() => setAberto(false)} disabled={ocupado}>
                  Fechar
                </button>
              )}
            </div>
          )
        )}
      </div>

      {aberto && (
        <p id={`${uid}-ajuda`} className="text-ink-soft mt-2 text-sm">
          Foto do celular ou arquivo JPG, PNG ou WebP. O logo é cortado em quadrado e reduzido antes de enviar (fica com menos de 2 MB).
        </p>
      )}

      {fonte && (
        <div className="mt-4 max-w-xs">
          <p className="text-ink text-sm font-semibold" id={`${uid}-rotulo`}>
            Arraste para posicionar e use o zoom
          </p>
          <canvas
            ref={canvasRef}
            width={LOGO_SIDE}
            height={LOGO_SIDE}
            tabIndex={0}
            role="img"
            aria-labelledby={`${uid}-rotulo`}
            data-testid="logo-crop"
            className="border-line focus-visible:ring-ring mt-2 block aspect-square w-full cursor-grab touch-none rounded-2xl border bg-white outline-none focus-visible:ring-2 active:cursor-grabbing"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d) return
              const k = LOGO_SIDE / e.currentTarget.getBoundingClientRect().width
              setOff(clamp(d.ox + (e.clientX - d.x) * k, d.oy + (e.clientY - d.y) * k))
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step = 16
              const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
              const m = moves[e.key]
              if (m) {
                e.preventDefault()
                setOff((o) => clamp(o.x + m[0], o.y + m[1]))
              } else if (e.key === "+" || e.key === "=") mudarZoom(zoom * 1.15)
              else if (e.key === "-") mudarZoom(zoom / 1.15)
            }}
          />
          <div className="mt-3 flex items-center gap-2">
            <button type="button" className={btnClass("outline", "size-11 shrink-0 px-0")} onClick={() => mudarZoom(zoom / 1.2)} aria-label="Diminuir zoom">
              <Minus className="size-4" aria-hidden />
            </button>
            <input
              type="range"
              min={1}
              max={maxZoom}
              step={0.01}
              value={zoom}
              onChange={(e) => mudarZoom(Number(e.target.value))}
              aria-label="Zoom"
              className="accent-seed h-11 min-w-0 flex-1"
            />
            <button type="button" className={btnClass("outline", "size-11 shrink-0 px-0")} onClick={() => mudarZoom(zoom * 1.2)} aria-label="Aumentar zoom">
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            <button type="button" className="text-ink min-h-11 font-semibold underline underline-offset-4" onClick={() => mudarZoom(1)}>
              Mostrar inteiro
            </button>
            <button type="button" className="text-ink min-h-11 font-semibold underline underline-offset-4" onClick={() => mudarZoom(fillZoom)}>
              Preencher o quadrado
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnClass(tone)} onClick={() => void salvar()} disabled={ocupado}>
              {status === "salvando" && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {status === "salvando" ? "Enviando…" : "Salvar logo"}
            </button>
            {escolherBtn}
            <button
              type="button"
              className={btnClass("outline")}
              disabled={ocupado}
              onClick={() => {
                setFonte(null)
                if (compact) setAberto(false)
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div aria-live="polite" className="empty:hidden">
        {erro && (
          <p role="alert" className="bg-destructive/10 text-destructive mt-3 rounded-2xl px-4 py-3 text-sm font-medium">
            {erro}
          </p>
        )}
        {aviso && !erro && <p className="bg-sprout-soft text-sprout-deep mt-3 rounded-2xl px-4 py-3 text-sm font-medium">{aviso}</p>}
      </div>
    </div>
  )
}
