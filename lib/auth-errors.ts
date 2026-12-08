/** Traduz erros do Supabase Auth para mensagens claras (sem revelar se o e-mail existe). */
export function authErrorMessage(err: { code?: string; message?: string; status?: number } | null | undefined) {
  if (!err) return "Algo deu errado. Tente de novo."
  const code = err.code ?? ""
  const msg = (err.message ?? "").toLowerCase()
  if (code === "invalid_credentials" || msg.includes("invalid login credentials"))
    return "E-mail ou senha incorretos."
  if (code === "email_not_confirmed" || msg.includes("email not confirmed"))
    return "Confirme seu e-mail antes de entrar. Procure a mensagem da YL Empregabilidade na sua caixa de entrada (e no spam)."
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || err.status === 429)
    return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo."
  if (code === "weak_password" || msg.includes("password should"))
    return "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números."
  if (code === "same_password") return "A nova senha precisa ser diferente da atual."
  if (msg.includes("failed to fetch") || msg.includes("network"))
    return "Sem conexão com a internet. Confira seu sinal e tente de novo."
  return "Não foi possível concluir agora. Tente de novo em instantes."
}

export type SignupErrorKind = "email_existe" | "email_invalido" | "senha_fraca" | "servidor" | "rede" | "limite" | "outro"

/**
 * Classifica o erro do cadastro (signUp) para mostrar a mensagem certa e
 * levar a pessoa ao campo/etapa certos.
 */
export function classifySignupError(err: { code?: string; message?: string; status?: number } | null | undefined): {
  kind: SignupErrorKind
  message: string
} {
  const code = err?.code ?? ""
  const msg = (err?.message ?? "").toLowerCase()
  if (code === "user_already_exists" || code === "email_exists" || msg.includes("already registered") || msg.includes("already been registered"))
    return { kind: "email_existe", message: "Este e-mail já tem cadastro na YL. Entre com ele ou use “Esqueci minha senha”." }
  if (code === "email_address_invalid" || msg.includes("email address") && msg.includes("invalid"))
    return { kind: "email_invalido", message: "Este e-mail não foi aceito. Confira se está escrito certo." }
  if (code === "weak_password" || msg.includes("password should") || msg.includes("weak password"))
    return { kind: "senha_fraca", message: "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números." }
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || err?.status === 429)
    return { kind: "limite", message: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo." }
  if (msg.includes("failed to fetch") || msg.includes("network") || msg.includes("load failed"))
    return { kind: "rede", message: "Sem conexão com a internet. Confira seu sinal e tente de novo; seus dados continuam preenchidos." }
  if ((err?.status ?? 0) >= 500 || code === "unexpected_failure" || msg.includes("database error"))
    return {
      kind: "servidor",
      message:
        "Nosso servidor não conseguiu salvar o cadastro agora. Seus dados continuam preenchidos: tente de novo em alguns minutos. Se continuar, escreva para ylempregabilidade@gmail.com.",
    }
  return { kind: "outro", message: "Não foi possível concluir o cadastro agora. Tente de novo em instantes." }
}
