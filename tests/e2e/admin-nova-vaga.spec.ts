import { expect, test } from "@playwright/test"

import { adminDb, candidatoMeta, createAdmin, createUser, empresaMeta } from "../helpers/supa"
import { cardWithHeading, loginUI, newSession, pickArea } from "../helpers/ui"

test("admin publica vaga direto (empresa cadastrada e só com o nome) e o candidato vê na hora", async ({ page, browser }, info) => {
  const emp = await createUser(empresaMeta({ empresa: `Loja Cadastrada ${Date.now()}` }), "novavaga")
  await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
  const adm = await createAdmin()
  await loginUI(page, adm.email, undefined, /\/admin\/$/)

  // 1) empresa cadastrada
  await page.goto("/admin/vagas/")
  await page.getByRole("link", { name: "Nova vaga" }).click()
  await expect(page).toHaveURL(/\/admin\/vagas\/nova\//)
  const { data: e } = await adminDb().from("empresas").select("nome").eq("id", emp.id).single()
  await page.getByLabel("Qual empresa?").selectOption({ label: e!.nome })
  const t1 = `Auxiliar administrativo ${Date.now()}`
  await page.getByLabel("Título da vaga").fill(t1)
  await pickArea(page, /^Área \/ função/, "auxiliar adm", "Auxiliar administrativo")
  await page.getByRole("button", { name: "Publicar vaga" }).click()
  await expect(page.getByText("Vaga publicada e já aberta para os candidatos.")).toBeVisible()
  await expect(page.getByText("Aberta").first()).toBeVisible()

  // 2) empresa só com o nome
  await page.goto("/admin/vagas/nova/")
  await page.getByText("Digitar o nome").click()
  const nome = `Escola Sem Conta ${Date.now()}`
  await page.getByLabel("Nome da empresa").fill(nome)
  const t2 = `Professor de educação física ${Date.now()}`
  await page.getByLabel("Título da vaga").fill(t2)
  await pickArea(page, /^Área \/ função/, "educacao fisica", "Professor(a) de educação física")
  await page.getByRole("button", { name: "Publicar vaga" }).click()
  await expect(page.getByText("Vaga publicada e já aberta para os candidatos.")).toBeVisible()
  await expect(page.getByText(nome).first()).toBeVisible()
  const { data: v2 } = await adminDb().from("vagas").select("status, empresa_id, empresa_nome").eq("titulo", t2).single()
  expect(v2).toEqual({ status: "aberta", empresa_id: null, empresa_nome: nome })

  // 3) candidato vê as duas e se candidata à vaga sem conta de empresa
  const cand = await createUser(candidatoMeta({ area_principal: "Professor(a) de educação física" }), "vecand")
  const c = await newSession(browser, info.project.use as Record<string, unknown>)
  await loginUI(c, cand.email, undefined, /\/candidato\/$/)
  await c.goto("/candidato/vagas/")
  await expect(c.getByRole("heading", { name: t1 })).toBeVisible()
  await cardWithHeading(c, t2).getByRole("button", { name: "Quero me candidatar" }).click()
  await expect(c.getByText("Candidatura enviada!")).toBeVisible()

  // 4) admin vê o inscrito na vaga
  await page.reload()
  await expect(page.getByRole("link", { name: /Candidato Teste/ }).first()).toBeVisible()
})
