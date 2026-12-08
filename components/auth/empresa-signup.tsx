"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { notifySignup } from "@/app/(auth)/cadastro/actions"
import { passwordProblem } from "@/components/auth/new-password-form"
import { PasswordInput } from "@/components/auth/password-input"
import { CheckboxField, TextField } from "@/components/forms/fields"
import { FormAlert, scrollToAlert, scrollToField, type AlertItem } from "@/components/forms/form-alert"
import { SuccessPanel } from "@/components/forms/success-panel"
import { classifySignupError } from "@/lib/auth-errors"
import { maskCnpj, onlyDigits } from "@/lib/masks"
import { getBrowserSupabase } from "@/lib/supabase/client"

const schema = z
  .object({
    empresa: z.string().trim().min(2, "Informe o nome da empresa."),
    cnpj: z.string().refine((v) => v === "" || onlyDigits(v).length === 14, "CNPJ incompleto."),
    responsavel: z.string().trim().min(2, "Informe o nome do responsável."),
    email: z.string().trim().pipe(z.email("Informe um e-mail válido.")),
    bairro: z.string().trim(),
    senha: z.string().superRefine((v, ctx) => {
      const p = passwordProblem(v)
      if (p) ctx.addIssue({ code: "custom", message: p })
    }),
    confirma: z.string(),
    consentimento: z.boolean().refine((v) => v, "É preciso concordar para criar a conta."),
  })
  .refine((d) => d.senha === d.confirma, { path: ["confirma"], message: "As senhas não são iguais." })

type Values = z.infer<typeof schema>

const LABELS: Record<string, string> = {
  empresa: "Nome da empresa",
  cnpj: "CNPJ",
  responsavel: "Nome do responsável",
  email: "E-mail",
  bairro: "Bairro",
  senha: "Senha",
  confirma: "Repita a senha",
  consentimento: "Consentimento",
}
const ORDEM = Object.keys(LABELS)
type Alerta = { title: string; text?: React.ReactNode; items?: AlertItem[] } | null

export function EmpresaSignup() {
  const router = useRouter()
  const [alerta, setAlerta] = useState<Alerta>(null)
  const [done, setDone] = useState<{ email: string; logado: boolean } | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { empresa: "", cnpj: "", responsavel: "", email: "", bairro: "", senha: "", confirma: "", consentimento: false },
  })
  const cnpj = register("cnpj")

  function onInvalid(errs: Record<string, { message?: string } | undefined>) {
    const itens = ORDEM.filter((f) => errs[f]?.message).map((f) => ({ field: f, label: LABELS[f], message: errs[f]!.message! }))
    setAlerta({ title: itens.length === 1 ? "Falta corrigir um campo." : `Falta corrigir ${itens.length} campos.`, items: itens })
    if (itens[0]) setTimeout(() => scrollToField(itens[0].field), 30)
  }

  async function onSubmit(v: Values) {
    setAlerta(null)
    const { data, error } = await getBrowserSupabase().auth.signUp({
      email: v.email.trim(),
      password: v.senha,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm/`,
        data: {
          role: "empresa",
          empresa: v.empresa.trim(),
          cnpj: v.cnpj,
          responsavel: v.responsavel.trim(),
          bairro: v.bairro.trim(),
          consentimento: true,
        },
      },
    })
    if (error) {
      const c = classifySignupError(error)
      if (c.kind === "email_existe" || c.kind === "email_invalido") {
        setError("email", { type: "server", message: c.message })
        setAlerta({
          title: c.kind === "email_existe" ? "Este e-mail já tem cadastro." : "Confira o e-mail.",
          text:
            c.kind === "email_existe" ? (
              <>
                {c.message}{" "}
                <Link href="/entrar/?tipo=empresa" className="text-seed font-semibold underline">
                  Entrar
                </Link>{" "}
                ·{" "}
                <Link href={`/esqueci-senha/?email=${encodeURIComponent(v.email.trim())}`} className="text-seed font-semibold underline">
                  Esqueci minha senha
                </Link>
              </>
            ) : (
              c.message
            ),
        })
        setTimeout(() => scrollToField("email"), 30)
        return
      }
      if (c.kind === "senha_fraca") {
        setError("senha", { type: "server", message: c.message })
        setAlerta({ title: "Escolha uma senha mais forte.", items: [{ field: "senha", label: "Senha", message: c.message }] })
        setTimeout(() => scrollToField("senha"), 30)
        return
      }
      setAlerta({ title: c.kind === "servidor" ? "Erro no servidor" : "Não deu para concluir o cadastro", text: c.message })
      setTimeout(() => scrollToAlert(alertRef.current), 30)
      return
    }
    void notifySignup("empresa", { nome: v.empresa, cidade: v.bairro })
    setDone({ email: v.email.trim(), logado: !!data.session })
  }

  if (done) {
    return (
      <SuccessPanel
        tone="empresa"
        title="Cadastro recebido!"
        message="Você já pode entrar e preparar suas vagas enquanto nossa equipe analisa."
        resetLabel={done.logado ? "Ir para minha área" : "Entrar"}
        onReset={() => {
          if (done.logado) {
            router.push("/empresa/")
            router.refresh()
          } else router.push("/entrar/?tipo=empresa")
        }}
      />
    )
  }

  return (
    <div>
      <p className="text-seed font-mono text-xs font-medium tracking-[0.16em] uppercase">Cadastro de empresa</p>
      <h1 className="text-ink mt-2 text-3xl font-semibold">Cadastre sua empresa</h1>
      <p className="text-ink-soft mt-2">Leva 2 minutos. Nossa equipe confere os dados antes de liberar as vagas.</p>
      {alerta && (
        <div className="mt-6">
          <FormAlert ref={alertRef} title={alerta.title} text={alerta.text} items={alerta.items} onGoTo={(f) => scrollToField(f)} />
        </div>
      )}
      <form onSubmit={(e) => void handleSubmit(onSubmit, onInvalid)(e)} noValidate className="mt-7 space-y-5" aria-label="Cadastro de empresa">
        <fieldset className="space-y-5">
          <legend className="text-ink font-display mb-4 text-xl font-semibold">Empresa</legend>
          <TextField label="Nome da empresa" required autoComplete="organization" error={errors.empresa?.message} {...register("empresa")} />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="CNPJ"
              optional
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              error={errors.cnpj?.message}
              {...cnpj}
              onChange={(e) => {
                e.target.value = maskCnpj(e.target.value)
                void cnpj.onChange(e)
              }}
            />
            <TextField label="Bairro" optional placeholder="Ex.: Pinheiros" {...register("bairro")} />
          </div>
        </fieldset>
        <fieldset className="space-y-5">
          <legend className="text-ink font-display mb-4 text-xl font-semibold">Responsável e acesso</legend>
          <TextField label="Nome do responsável" required autoComplete="name" error={errors.responsavel?.message} {...register("responsavel")} />
          <TextField
            label="E-mail"
            required
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            hint="É por aqui que falamos com a empresa. Você também usa este e-mail para entrar."
            error={errors.email?.message}
            {...register("email")}
          />
          <PasswordInput label="Crie uma senha" required autoComplete="new-password" hint="Pelo menos 8 caracteres, com letras e números." error={errors.senha?.message} {...register("senha")} />
          <PasswordInput label="Repita a senha" required autoComplete="new-password" error={errors.confirma?.message} {...register("confirma")} />
        </fieldset>
        <CheckboxField tone="empresa" error={errors.consentimento?.message} className="items-start py-3" {...register("consentimento")}>
          Concordo com o tratamento dos dados informados, conforme a{" "}
          <Link href="/privacidade/" target="_blank" className="text-seed font-semibold underline underline-offset-2">
            Política de Privacidade
          </Link>
          . <span className="text-destructive" aria-hidden>*</span>
        </CheckboxField>
        {errors.consentimento && <p className="text-destructive -mt-2 text-sm font-medium">{errors.consentimento.message}</p>}
        <button
          type="submit"
          disabled={isSubmitting}
          className="bg-seed hover:bg-seed-deep inline-flex h-14 w-full items-center justify-center gap-2 rounded-full text-lg font-semibold text-white disabled:opacity-70"
        >
          {isSubmitting && <Loader2 className="size-5 animate-spin" aria-hidden />}
          {isSubmitting ? "Criando conta…" : "Criar conta da empresa"}
        </button>
      </form>
      <p className="text-ink-soft mt-6 text-center">
        Já tem conta?{" "}
        <Link href="/entrar/?tipo=empresa" className="text-seed inline-flex min-h-11 items-center font-semibold underline">
          Entrar
        </Link>
      </p>
    </div>
  )
}
