"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft, ArrowRight, Loader2, Plus, Trash2 } from "lucide-react"
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { notifySignup } from "@/app/(auth)/cadastro/actions"
import { passwordProblem } from "@/components/auth/new-password-form"
import { PasswordInput } from "@/components/auth/password-input"
import { AreaChips, AreaCombobox } from "@/components/forms/area-combobox"
import { CheckboxField, TextField } from "@/components/forms/fields"
import { FormAlert, scrollToAlert, scrollToField, type AlertItem } from "@/components/forms/form-alert"
import { SuccessPanel } from "@/components/forms/success-panel"
import type { Categoria } from "@/lib/areas"
import { classifySignupError } from "@/lib/auth-errors"
import { maskCurrency } from "@/lib/masks"
import { currencyToNumber } from "@/lib/parse"
import { getBrowserSupabase } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

export const TURNOS = ["Manhã", "Tarde", "Noite", "Fim de semana"] as const

const schema = z
  .object({
    nome: z.string().trim().min(3, "Informe seu nome completo."),
    email: z.string().trim().pipe(z.email("Informe um e-mail válido.")),
    cidade: z.string().trim().min(2, "Informe sua cidade e bairro."),
    area: z.string().trim().min(2, "Escolha a sua área principal (ou escreva qual é em “Outra”)."),
    outrasAreas: z.array(z.string()),
    experiencias: z.array(z.object({ empresa: z.string().trim(), funcao: z.string().trim(), tempo: z.string().trim() })).max(3),
    pretensao: z.string(),
    turnos: z.array(z.string()),
    senha: z.string().superRefine((v, ctx) => {
      const p = passwordProblem(v)
      if (p) ctx.addIssue({ code: "custom", message: p })
    }),
    confirma: z.string(),
    consentimento: z.boolean().refine((v) => v, "É preciso concordar para criar a conta."),
  })
  .refine((d) => d.senha === d.confirma, { path: ["confirma"], message: "As senhas não são iguais." })

type Values = z.infer<typeof schema>
type Campo = keyof Values

const LABELS: Record<string, string> = {
  nome: "Nome completo",
  email: "E-mail",
  cidade: "Cidade / bairro",
  area: "Área principal",
  experiencias: "Experiências",
  pretensao: "Pretensão salarial",
  turnos: "Disponibilidade de turno",
  senha: "Senha",
  confirma: "Repita a senha",
  consentimento: "Consentimento",
}

type Alerta = { title: string; text?: React.ReactNode; items?: AlertItem[] } | null

const RASCUNHO = "yl-cadastro-candidato"

const STEPS = [
  { title: "Dados e contato", fields: ["nome", "email", "cidade", "area"] },
  { title: "Experiência e pretensão", fields: ["experiencias", "pretensao", "turnos"] },
  { title: "Senha e consentimento", fields: ["senha", "confirma", "consentimento"] },
] as const

const stepOf = (f: string) => STEPS.findIndex((s) => (s.fields as readonly string[]).includes(f))
const ORDEM = STEPS.flatMap((s) => [...s.fields]) as string[]

export function CandidatoSignup({ categorias }: { categorias: Categoria[] }) {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [alerta, setAlerta] = useState<Alerta>(null)
  const [focoPendente, setFocoPendente] = useState<string | null>(null)
  const [done, setDone] = useState<{ email: string; area: string; logado: boolean } | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const {
    register,
    handleSubmit,
    control,
    trigger,
    getFieldState,
    getValues,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      nome: "",
      email: "",
      cidade: "",
      area: "",
      outrasAreas: [],
      experiencias: [{ empresa: "", funcao: "", tempo: "" }],
      pretensao: "",
      turnos: [],
      senha: "",
      confirma: "",
      consentimento: false,
    },
  })
  const { fields, append, remove } = useFieldArray({ control, name: "experiencias" })
  const area = useWatch({ control, name: "area" })
  const pretensao = register("pretensao")

  // Rascunho na aba: se o navegador recarregar a página (troca de app, pouca memória),
  // nada se perde. A senha nunca é guardada.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(RASCUNHO)
      if (!raw) return
      const d = JSON.parse(raw) as { values: Partial<Values>; step: number }
      reset({ ...getValues(), ...d.values, senha: "", confirma: "", consentimento: false })
      const st = Math.min(Math.max(0, d.step || 0), STEPS.length - 1)
      // restaurar o rascunho só é possível no navegador, depois de montar
      /* eslint-disable react-hooks/set-state-in-effect */
      setStep(st)
      setAlerta({ title: "Recuperamos o que você já tinha preenchido.", text: st === 2 ? "Por segurança, digite a senha de novo." : undefined })
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {
      /* sem rascunho */
    }
    // só ao abrir a página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  function salvarRascunho(st = step) {
    try {
      const { senha: _s, confirma: _c, consentimento: _k, ...resto } = getValues()
      void _s
      void _c
      void _k
      sessionStorage.setItem(RASCUNHO, JSON.stringify({ values: resto, step: st }))
    } catch {
      /* navegação privada etc. */
    }
  }

  // depois de trocar de etapa, leva a tela até o campo com erro
  useEffect(() => {
    if (!focoPendente) return
    const t = setTimeout(() => {
      if (!scrollToField(focoPendente)) scrollToAlert(alertRef.current)
      setFocoPendente(null)
    }, 60)
    return () => clearTimeout(t)
  }, [focoPendente, step])

  const itensDaEtapa = (st: number): AlertItem[] =>
    (STEPS[st].fields as readonly string[])
      .map((f) => ({ f, e: getFieldState(f as Campo).error }))
      .filter((x) => x.e?.message)
      .map((x) => ({ field: x.f, label: LABELS[x.f] ?? x.f, message: x.e!.message! }))

  async function goNext() {
    const ok = await trigger([...STEPS[step].fields] as Campo[])
    if (!ok) {
      const itens = itensDaEtapa(step)
      setAlerta({ title: "Confira os campos destacados antes de continuar.", items: itens })
      setFocoPendente(itens[0]?.field ?? null)
      return
    }
    setAlerta(null)
    salvarRascunho(step + 1)
    setStep((s) => s + 1)
    try {
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch {
      window.scrollTo(0, 0)
    }
  }

  function voltar() {
    setAlerta(null)
    setStep((s) => Math.max(0, s - 1))
  }

  // erro de validação ao enviar: vai para a etapa do primeiro erro e explica
  function onInvalid(errs: Record<string, unknown>) {
    const primeiro = ORDEM.find((f) => errs[f])
    if (!primeiro) return
    const alvo = stepOf(primeiro)
    const itens = itensDaEtapa(alvo)
    setStep(alvo)
    setAlerta({
      title:
        alvo === step
          ? "Confira os campos destacados."
          : `Falta corrigir ${itens.length === 1 ? "um campo" : `${itens.length} campos`} na etapa ${alvo + 1} (${STEPS[alvo].title}). Voltamos para lá.`,
      items: itens,
    })
    setFocoPendente(primeiro)
  }

  async function onSubmit(v: Values) {
    setAlerta(null)
    const areaPrincipal = v.area.trim()
    const { data, error } = await getBrowserSupabase().auth.signUp({
      email: v.email.trim(),
      password: v.senha,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm/`,
        data: {
          role: "candidato",
          nome: v.nome.trim(),
          cidade: v.cidade.trim(),
          area_principal: areaPrincipal,
          outras_areas: v.outrasAreas.filter((a) => a !== areaPrincipal),
          pretensao_salarial: currencyToNumber(v.pretensao),
          turnos: v.turnos,
          experiencias: v.experiencias.filter((e) => e.empresa || e.funcao || e.tempo),
          consentimento: true,
        },
      },
    })
    if (error) {
      const c = classifySignupError(error)
      if (c.kind === "email_existe" || c.kind === "email_invalido") {
        setError("email", { type: "server", message: c.message })
        setStep(0)
        setAlerta({
          title: "Voltamos para a etapa 1 para corrigir o e-mail.",
          text:
            c.kind === "email_existe" ? (
              <>
                {c.message}{" "}
                <Link href="/entrar/?tipo=candidato" className="text-sprout-deep font-semibold underline">
                  Entrar
                </Link>{" "}
                ·{" "}
                <Link href={`/esqueci-senha/?email=${encodeURIComponent(v.email.trim())}`} className="text-sprout-deep font-semibold underline">
                  Esqueci minha senha
                </Link>
              </>
            ) : (
              c.message
            ),
        })
        setFocoPendente("email")
        return
      }
      if (c.kind === "senha_fraca") {
        setError("senha", { type: "server", message: c.message })
        setAlerta({ title: "Escolha uma senha mais forte.", items: [{ field: "senha", label: "Senha", message: c.message }] })
        setFocoPendente("senha")
        return
      }
      setAlerta({ title: c.kind === "servidor" ? "Erro no servidor" : "Não deu para criar a conta", text: c.message })
      setTimeout(() => scrollToAlert(alertRef.current), 30)
      return
    }
    try {
      sessionStorage.removeItem(RASCUNHO)
    } catch {
      /* ok */
    }
    void notifySignup("candidato", { nome: v.nome, area: areaPrincipal, cidade: v.cidade })
    setDone({ email: v.email.trim(), area: areaPrincipal, logado: !!data.session })
  }

  // Enter num campo de etapa intermediária avança a etapa (não envia o cadastro inteiro)
  function onFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (step < STEPS.length - 1) {
      e.preventDefault()
      void goNext()
      return
    }
    void handleSubmit(onSubmit, onInvalid)(e)
  }

  if (done) {
    return (
      <SuccessPanel
        tone="candidato"
        title="Conta criada!"
        message={
          done.logado
            ? "Você já pode entrar."
            : `Você já pode entrar com ${done.email} e a senha que criou.`
        }
        resetLabel={done.logado ? "Ir para minha área" : "Entrar"}
        onReset={() => {
          if (done.logado) {
            router.push("/candidato/")
            router.refresh()
          } else router.push("/entrar/?tipo=candidato")
        }}
      />
    )
  }

  const pct = ((step + 1) / STEPS.length) * 100

  return (
    <div>
      <p className="text-sprout-deep font-mono text-xs font-medium tracking-[0.16em] uppercase">
        Passo {step + 1} de {STEPS.length}
      </p>
      <h1 className="text-ink mt-2 text-3xl font-semibold">{STEPS[step].title}</h1>
      <div
        className="bg-paper-dim mt-4 h-2 overflow-hidden rounded-full"
        role="progressbar"
        aria-label="Progresso do cadastro"
        aria-valuemin={1}
        aria-valuemax={STEPS.length}
        aria-valuenow={step + 1}
      >
        <div className="bg-sprout-deep h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>

      {alerta && (
        <div className="mt-6">
          <FormAlert
            ref={alertRef}
            title={alerta.title}
            text={alerta.text}
            items={alerta.items}
            onGoTo={(f) => {
              const st = stepOf(f)
              if (st >= 0 && st !== step) setStep(st)
              setFocoPendente(f)
            }}
          />
        </div>
      )}

      <form onSubmit={onFormSubmit} onChange={() => salvarRascunho()} onBlur={() => salvarRascunho()} noValidate className="mt-7 space-y-5" aria-label="Cadastro de candidato">
        <div className={cn("space-y-5", step !== 0 && "hidden")}>
          <TextField label="Nome completo" required autoComplete="name" error={errors.nome?.message} {...register("nome")} />
          <TextField
            label="E-mail"
            required
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            placeholder="voce@exemplo.com"
            hint="É por aqui que entramos em contato sobre vagas e entrevistas. Você também usa este e-mail para entrar."
            error={errors.email?.message}
            {...register("email")}
          />
          <TextField label="Cidade / bairro" required autoComplete="address-level2" placeholder="Ex.: São Paulo, Pinheiros" error={errors.cidade?.message} {...register("cidade")} />
          <Controller
            control={control}
            name="area"
            render={({ field }) => (
              <div data-field="area">
              <AreaCombobox
                label="Área principal"
                required
                categorias={categorias}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={errors.area?.message}
                hint="Busque pela função, por exemplo: vendedor, professor, auxiliar administrativo."
              />
              </div>
            )}
          />
          <Controller
            control={control}
            name="outrasAreas"
            render={({ field }) => (
              <AreaChips
                label="Outras áreas que topa"
                categorias={categorias}
                value={field.value}
                onChange={field.onChange}
                exclude={area ? [area] : []}
                max={5}
              />
            )}
          />
        </div>

        <div className={cn("space-y-5", step !== 1 && "hidden")}>
          <div className="space-y-3">
            <p className="text-ink text-[0.95rem] font-semibold">
              Experiências anteriores <span className="text-ink-soft font-normal">(até 3, opcional)</span>
            </p>
            {fields.map((f, i) => (
              <div key={f.id} className="border-line/80 bg-paper/60 rounded-2xl border p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-ink-soft text-sm font-semibold">Experiência {i + 1}</span>
                  {fields.length > 1 && (
                    <button type="button" onClick={() => remove(i)} className="text-ink-soft hover:text-destructive inline-flex min-h-11 items-center gap-1.5 px-2 text-sm">
                      <Trash2 className="size-4" aria-hidden /> Remover<span className="sr-only"> experiência {i + 1}</span>
                    </button>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField label="Empresa" {...register(`experiencias.${i}.empresa`)} />
                  <TextField label="Função" placeholder="Ex.: Garçom" {...register(`experiencias.${i}.funcao`)} />
                  <TextField label="Tempo" placeholder="Ex.: 1 ano" {...register(`experiencias.${i}.tempo`)} />
                </div>
              </div>
            ))}
            {fields.length < 3 && (
              <button
                type="button"
                onClick={() => append({ empresa: "", funcao: "", tempo: "" })}
                className="border-sprout-deep/40 text-sprout-deep hover:bg-sprout-soft inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-dashed px-5 font-semibold"
              >
                <Plus className="size-4" aria-hidden /> Adicionar experiência
              </button>
            )}
          </div>
          <TextField
            label="Pretensão salarial"
            optional
            inputMode="numeric"
            placeholder="R$ 0,00"
            {...pretensao}
            onChange={(e) => {
              e.target.value = maskCurrency(e.target.value)
              void pretensao.onChange(e)
            }}
          />
          <fieldset>
            <legend className="text-ink mb-1.5 text-[0.95rem] font-semibold">
              Disponibilidade de turno <span className="text-ink-soft font-normal">(opcional)</span>
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {TURNOS.map((t) => (
                <CheckboxField key={t} value={t} {...register("turnos")}>
                  {t}
                </CheckboxField>
              ))}
            </div>
          </fieldset>
        </div>

        <div className={cn("space-y-5", step !== 2 && "hidden")}>
          <PasswordInput label="Crie uma senha" required autoComplete="new-password" hint="Pelo menos 8 caracteres, com letras e números." error={errors.senha?.message} {...register("senha")} />
          <PasswordInput label="Repita a senha" required autoComplete="new-password" error={errors.confirma?.message} {...register("confirma")} />
          <CheckboxField error={errors.consentimento?.message} className="items-start py-3" {...register("consentimento")}>
            Concordo com o uso dos meus dados para recolocação profissional, conforme a{" "}
            <Link href="/privacidade/" target="_blank" className="text-sprout-deep font-semibold underline underline-offset-2">
              Política de Privacidade
            </Link>
            . <span className="text-destructive" aria-hidden>*</span>
          </CheckboxField>
          {errors.consentimento && <p className="text-destructive -mt-2 text-sm font-medium">{errors.consentimento.message}</p>}
        </div>


        <div className="flex gap-3 pt-1">
          {step > 0 && (
            <button
              type="button"
              onClick={voltar}
              className="border-line text-ink hover:bg-paper-dim inline-flex h-14 items-center justify-center gap-2 rounded-full border bg-white px-5 font-semibold"
            >
              <ArrowLeft className="size-5" aria-hidden /> Voltar
            </button>
          )}
          {step < STEPS.length - 1 ? (
            <button
              type="submit"
              className="bg-sprout-deep hover:bg-sprout-deep/90 inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-full text-lg font-semibold text-white"
            >
              Continuar <ArrowRight className="size-5" aria-hidden />
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSubmitting}
              className="bg-sprout-deep hover:bg-sprout-deep/90 inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-full text-lg font-semibold text-white disabled:opacity-70"
            >
              {isSubmitting && <Loader2 className="size-5 animate-spin" aria-hidden />}
              {isSubmitting ? "Criando conta…" : "Criar minha conta"}
            </button>
          )}
        </div>
      </form>

      <p className="text-ink-soft mt-6 text-center">
        Já tem conta?{" "}
        <Link href="/entrar/?tipo=candidato" className="text-sprout-deep inline-flex min-h-11 items-center font-semibold underline">
          Entrar
        </Link>
      </p>
    </div>
  )
}
