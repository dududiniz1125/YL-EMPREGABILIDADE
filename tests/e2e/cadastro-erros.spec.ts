import { expect, test, type Page } from "@playwright/test"

import { candidatoMeta, createUser, empresaMeta, uniqueEmail } from "../helpers/supa"
import { pickArea } from "../helpers/ui"

const alerta = (page: Page) => page.getByRole("alert").filter({ hasText: /./ }).first()
const etapa = (page: Page) => page.getByRole("progressbar", { name: "Progresso do cadastro" })
const focado = (page: Page) => page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name || document.activeElement?.getAttribute("role") || "")

async function preencherCandidato(page: Page, email: string) {
  await page.goto("/cadastro/candidato/")
  await page.getByLabel("Nome completo").fill("Teste de Erros")
  await page.getByLabel("E-mail").fill(email)
  await page.getByLabel("Cidade / bairro").fill("São Paulo, Centro")
  await pickArea(page, /^Área principal/, "vended", "Vendedor(a)")
  await page.getByRole("button", { name: "Continuar" }).click()
  await expect(etapa(page)).toHaveAttribute("aria-valuenow", "2")
  await page.getByRole("button", { name: "Continuar" }).click()
  await expect(etapa(page)).toHaveAttribute("aria-valuenow", "3")
  await page.getByLabel("Crie uma senha").fill("Senha1234")
  await page.getByLabel("Repita a senha").fill("Senha1234")
  await page.getByLabel(/Concordo com o uso/).check()
}

test.describe("cadastro do candidato: erros", () => {
  test("etapa com campo inválido: aviso no topo e foco no campo, sem trocar de etapa", async ({ page }) => {
    await page.goto("/cadastro/candidato/")
    await page.getByRole("button", { name: "Continuar" }).click()
    await expect(alerta(page)).toContainText("Confira os campos destacados")
    await expect(alerta(page)).toContainText("Nome completo")
    await expect(etapa(page)).toHaveAttribute("aria-valuenow", "1")
    await expect.poll(() => focado(page)).toBe("nome")
    await expect(page.getByLabel("Nome completo")).toBeInViewport()

    // tocar no item do aviso leva ao campo
    await alerta(page).getByRole("button", { name: /E-mail/ }).click()
    await expect.poll(() => focado(page)).toBe("email")
  })

  test("e-mail já cadastrado: volta para a etapa 1 explicando o motivo", async ({ page }) => {
    const existente = await createUser(candidatoMeta(), "jaexiste")
    await preencherCandidato(page, existente.email)
    await page.getByRole("button", { name: "Criar minha conta" }).click()
    await expect(alerta(page)).toContainText("Voltamos para a etapa 1 para corrigir o e-mail")
    await expect(alerta(page)).toContainText("já tem cadastro")
    await expect(alerta(page).getByRole("link", { name: "Esqueci minha senha" })).toBeVisible()
    await expect(etapa(page)).toHaveAttribute("aria-valuenow", "1")
    await expect(page.locator("#" + (await page.getByLabel("E-mail").getAttribute("id")) + "-error")).toContainText("já tem cadastro")
    await expect.poll(() => focado(page)).toBe("email")
    // os outros dados continuam preenchidos
    await expect(page.getByLabel("Nome completo")).toHaveValue("Teste de Erros")
  })

  test("erro do servidor: aviso na mesma etapa, dados preservados", async ({ page }) => {
    await page.route("**/auth/v1/signup**", (r) =>
      r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "unexpected_failure", message: "Database error saving new user" }) })
    )
    await preencherCandidato(page, uniqueEmail("srv"))
    await page.getByRole("button", { name: "Criar minha conta" }).click()
    await expect(alerta(page)).toContainText("Erro no servidor")
    await expect(alerta(page)).toContainText("Seus dados continuam preenchidos")
    await expect(alerta(page)).toBeInViewport()
    await expect(etapa(page)).toHaveAttribute("aria-valuenow", "3")
    await expect(page.getByLabel("Crie uma senha")).toHaveValue("Senha1234")
  })

  test("sem internet: mensagem clara e continua na etapa", async ({ page }) => {
    await page.route("**/auth/v1/signup**", (r) => r.abort("internetdisconnected"))
    await preencherCandidato(page, uniqueEmail("off"))
    await page.getByRole("button", { name: "Criar minha conta" }).click()
    await expect(alerta(page)).toContainText(/Sem conexão|Não deu para criar/)
    await expect(etapa(page)).toHaveAttribute("aria-valuenow", "3")
  })

  test("Enter num campo avança a etapa (não envia o cadastro inteiro)", async ({ page }) => {
    await page.goto("/cadastro/candidato/")
    await page.getByLabel("Nome completo").fill("Teste Enter")
    await page.getByLabel("E-mail").fill(uniqueEmail("enter"))
    await page.getByLabel("Cidade / bairro").fill("Osasco")
    await pickArea(page, /^Área principal/, "auxiliar adm", "Auxiliar administrativo")
    await page.getByLabel("Cidade / bairro").press("Enter")
    await expect(etapa(page)).toHaveAttribute("aria-valuenow", "2")
    await expect(page.getByRole("heading", { name: "Experiência e pretensão" })).toBeVisible()
  })

  test("se a página recarregar, o rascunho volta (sem a senha)", async ({ page }) => {
    await page.goto("/cadastro/candidato/")
    await page.getByLabel("Nome completo").fill("Maria Rascunho")
    await page.getByLabel("Cidade / bairro").fill("Guarulhos")
    await page.getByLabel("Cidade / bairro").blur()
    await page.reload()
    await expect(alerta(page)).toContainText("Recuperamos o que você já tinha preenchido")
    await expect(page.getByLabel("Nome completo")).toHaveValue("Maria Rascunho")
    await expect(page.getByLabel("Cidade / bairro")).toHaveValue("Guarulhos")
  })
})

test.describe("cadastro da empresa: erros", () => {
  test("campos vazios: aviso no topo com a lista e foco no primeiro", async ({ page }) => {
    await page.goto("/cadastro/empresa/")
    await page.getByRole("button", { name: "Criar conta da empresa" }).click()
    await expect(alerta(page)).toContainText(/Falta corrigir \d+ campos/)
    await expect(alerta(page)).toContainText("Nome da empresa")
    await expect.poll(() => focado(page)).toBe("empresa")
  })

  test("e-mail já cadastrado: aviso claro e foco no e-mail", async ({ page }) => {
    const existente = await createUser(empresaMeta(), "empexiste")
    await page.goto("/cadastro/empresa/")
    await page.getByLabel("Nome da empresa").fill("Empresa Repetida")
    await page.getByLabel("Nome do responsável").fill("Fulana")
    await page.getByLabel("E-mail").fill(existente.email)
    await page.getByLabel("Crie uma senha").fill("Empresa123")
    await page.getByLabel("Repita a senha").fill("Empresa123")
    await page.getByLabel(/Concordo com o tratamento/).check()
    await page.getByRole("button", { name: "Criar conta da empresa" }).click()
    await expect(alerta(page)).toContainText("Este e-mail já tem cadastro")
    await expect.poll(() => focado(page)).toBe("email")
  })
})
