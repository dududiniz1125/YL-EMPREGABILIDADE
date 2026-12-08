import { expect, test } from "@playwright/test"

import { makePng } from "../helpers/image"
import { SUPABASE_URL } from "../helpers/env"
import { adminDb, candidatoMeta, createAdmin, createUser, createVaga, empresaMeta } from "../helpers/supa"
import { cardWithHeading, loginUI, newSession } from "../helpers/ui"

const png = { name: "logo.png", mimeType: "image/png", buffer: makePng(900, 420) }

test("empresa envia o logo em Dados e o candidato vê no card e na página da vaga", async ({ page, browser }, info) => {
  const nome = "Padaria Pão Quente"
  const emp = await createUser(empresaMeta({ empresa: nome }), "logoemp")
  await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
  const titulo = `Atendente de balcão ${Date.now()}`
  const vaga = await createVaga(emp.id, "aberta", { titulo, area: "Cumim" })

  // candidato vê as iniciais enquanto não há logo
  const cand = await createUser(candidatoMeta(), "logocand")
  const c = await newSession(browser, info.project.use as Record<string, unknown>)
  await loginUI(c, cand.email, undefined, /\/candidato\/$/)
  await c.goto("/candidato/vagas/")
  const card = cardWithHeading(c, titulo)
  await expect(card.getByTestId("empresa-logo")).toHaveAttribute("data-logo", "iniciais")
  await expect(card.getByTestId("empresa-logo")).toContainText("PQ")
  await expect(card.getByText(nome, { exact: true })).toBeVisible()

  // empresa envia
  await loginUI(page, emp.email, undefined, /\/empresa\/$/)
  await page.goto("/empresa/dados/")
  const box = page.getByTestId("logo-upload-empresa")
  await expect(box.getByTestId("empresa-logo")).toHaveAttribute("data-logo", "iniciais")
  await box.getByTestId("logo-input").setInputFiles(png)
  await expect(box.getByTestId("logo-crop")).toBeVisible()
  await box.getByRole("button", { name: "Aumentar zoom" }).click()
  await box.getByRole("button", { name: "Mostrar inteiro" }).click()
  await box.getByRole("button", { name: "Salvar logo" }).click()
  await expect(box.getByText("Logo salvo!")).toBeVisible()
  await expect(box.getByTestId("empresa-logo")).toHaveAttribute("data-logo", "imagem")

  const { data: e } = await adminDb().from("empresas").select("logo_path").eq("id", emp.id).single()
  expect(e!.logo_path).toMatch(new RegExp(`^empresas/${emp.id}/logo-\\d+\\.(webp|jpg)$`))
  const img = await fetch(`${SUPABASE_URL}/storage/v1/object/public/logos/${e!.logo_path}`)
  expect(img.status).toBe(200)
  expect(img.headers.get("content-type")).toMatch(/image\/(webp|jpeg)/)
  expect(Number(img.headers.get("content-length"))).toBeLessThan(2 * 1024 * 1024)

  // troca: o arquivo antigo é apagado
  await box.getByTestId("logo-input").setInputFiles({ ...png, buffer: makePng(400, 400) })
  await box.getByRole("button", { name: "Salvar logo" }).click()
  await expect(box.getByText("Logo salvo!")).toBeVisible()
  await expect
    .poll(async () => (await adminDb().storage.from("logos").list(`empresas/${emp.id}`)).data?.length)
    .toBe(1)

  // candidato vê o logo na lista e na página da vaga
  await c.reload()
  await expect(cardWithHeading(c, titulo).getByRole("img", { name: `Logo de ${nome}` })).toBeVisible()
  await cardWithHeading(c, titulo).getByRole("link", { name: "Ver vaga" }).click()
  await expect(c).toHaveURL(new RegExp(`/candidato/vagas/${vaga}/`))
  await expect(c.getByRole("heading", { level: 1, name: titulo })).toBeVisible()
  await expect(c.getByRole("img", { name: `Logo de ${nome}` })).toBeVisible()
  await c.getByRole("button", { name: "Quero me candidatar" }).click()
  await expect(c.getByText("Candidatura enviada!")).toBeVisible()
  await expect(c.getByText("Você já se candidatou")).toBeVisible()
})

test("upload recusa arquivo que não é imagem e permite remover o logo", async ({ page }) => {
  const emp = await createUser(empresaMeta({ empresa: `Mercado Bom ${Date.now()}` }), "logoerr")
  await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
  await loginUI(page, emp.email, undefined, /\/empresa\/$/)
  await page.goto("/empresa/dados/")
  const box = page.getByTestId("logo-upload-empresa")
  await box.getByTestId("logo-input").setInputFiles({ name: "contrato.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") })
  await expect(box.getByRole("alert")).toHaveText("Use uma imagem JPG, PNG ou WebP.")
  // imagem corrompida
  await box.getByTestId("logo-input").setInputFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: Buffer.from("nao e imagem") })
  await expect(box.getByRole("alert")).toContainText("Não conseguimos abrir essa imagem")

  await box.getByTestId("logo-input").setInputFiles(png)
  await box.getByRole("button", { name: "Salvar logo" }).click()
  await expect(box.getByText("Logo salvo!")).toBeVisible()
  await box.getByRole("button", { name: "Remover" }).click()
  await expect(box.getByText("Logo removido.")).toBeVisible()
  await expect(box.getByTestId("empresa-logo")).toHaveAttribute("data-logo", "iniciais")
  const { data } = await adminDb().from("empresas").select("logo_path").eq("id", emp.id).single()
  expect(data!.logo_path).toBeNull()
  await expect.poll(async () => (await adminDb().storage.from("logos").list(`empresas/${emp.id}`)).data?.length).toBe(0)
})

test("admin envia logo de empresa cadastrada e de vaga com nome digitado", async ({ page, browser }, info) => {
  const nomeEmp = `Clínica Sorriso ${Date.now()}`
  const emp = await createUser(empresaMeta({ empresa: nomeEmp }), "logoadmemp")
  await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
  const nomeDigitado = `Escola Aprender ${Date.now()}`
  const titulo = `Professor(a) ${Date.now()}`
  const { data: v } = await adminDb()
    .from("vagas")
    .insert({ empresa_nome: nomeDigitado, titulo, area: "Professor(a)", status: "aberta" })
    .select("id")
    .single()
  const adm = await createAdmin()
  await loginUI(page, adm.email, undefined, /\/admin\/$/)

  // empresa cadastrada, pela lista de empresas
  await page.goto("/admin/empresas/")
  const cardEmp = cardWithHeading(page, nomeEmp)
  await cardEmp.getByRole("button", { name: "Enviar logo" }).click()
  await cardEmp.getByTestId("logo-input").setInputFiles(png)
  await cardEmp.getByRole("button", { name: "Salvar logo" }).click()
  await expect(cardEmp.getByText("Logo salvo!")).toBeVisible()
  await expect(cardEmp.getByTestId("empresa-logo")).toHaveAttribute("data-logo", "imagem")
  const { data: e } = await adminDb().from("empresas").select("logo_path").eq("id", emp.id).single()
  expect(e!.logo_path).toContain(`empresas/${emp.id}/`)

  // vaga com nome digitado, pela página da vaga
  await page.goto(`/admin/vagas/${v!.id}/`)
  await expect(page.getByText("o logo vale só para ela")).toBeVisible()
  const box = page.getByTestId("logo-upload-vaga")
  await box.getByTestId("logo-input").setInputFiles(png)
  await box.getByRole("button", { name: "Salvar logo" }).click()
  await expect(box.getByText("Logo salvo!")).toBeVisible()
  const { data: vv } = await adminDb().from("vagas").select("empresa_logo_path").eq("id", v!.id).single()
  expect(vv!.empresa_logo_path).toContain(`vagas/${v!.id}/`)

  // aparece na lista de vagas do admin e para o candidato
  await page.goto("/admin/vagas/")
  await expect(page.getByRole("img", { name: `Logo de ${nomeDigitado}` }).first()).toBeVisible()
  const cand = await createUser(candidatoMeta(), "logoadmcand")
  const c = await newSession(browser, info.project.use as Record<string, unknown>)
  await loginUI(c, cand.email, undefined, /\/candidato\/$/)
  await c.goto("/candidato/vagas/")
  await expect(cardWithHeading(c, titulo).getByRole("img", { name: `Logo de ${nomeDigitado}` })).toBeVisible()
})
