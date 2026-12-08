import { expect, test, type Page } from "@playwright/test"

import { adminDb, candidatoMeta, createAdmin, createUser, createVaga, empresaMeta } from "../helpers/supa"
import { loginUI, newSession } from "../helpers/ui"

/** Contador de não lidas no menu (barra lateral no computador, barra inferior no celular). */
const badge = (p: Page) => p.locator('[data-testid^="badge-mensagens"]:visible')

/** Nenhuma rolagem horizontal (chat precisa caber em 320px). */
async function semRolagemLateral(p: Page) {
  const sobra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(sobra).toBeLessThanOrEqual(1)
}

test("candidato fala com a equipe YL e o admin responde em tempo real", async ({ page, browser }, info) => {
  const nome = `Marina Chat ${Date.now()}`
  const cand = await createUser(candidatoMeta({ nome }), "chatcand")
  const adm = await createAdmin()
  // o admin vê as conversas de todos os testes: começa com a caixa "zerada"
  await adminDb().from("conversas").update({ lida_admin_em: new Date(Date.now() + 1000).toISOString() }).neq("candidato_id", cand.id)

  // candidato escreve
  await loginUI(page, cand.email, undefined, /\/candidato\/$/)
  await page.getByRole("link", { name: /^Mensagens/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/candidato\/mensagens\/$/)
  await expect(page.getByText("Nenhuma conversa ainda")).toBeVisible()
  await page.getByRole("link", { name: "Nova mensagem" }).click()
  await page.getByLabel("Mensagem").fill("Olá! Como faço para atualizar meu currículo?")
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page).toHaveURL(/\/candidato\/mensagens\/[0-9a-f-]{36}\/$/)
  await expect(page.getByTestId("chat-msg").filter({ hasText: "atualizar meu currículo" })).toHaveAttribute("data-minha", "1")
  await semRolagemLateral(page)

  // admin vê o contador e a conversa na caixa de entrada
  const a = await newSession(browser, info.project.use as Record<string, unknown>)
  await loginUI(a, adm.email, undefined, /\/admin\/$/)
  await expect(badge(a)).toBeVisible()
  await a.getByRole("link", { name: /^Mensagens/ }).filter({ visible: true }).first().click()
  await expect(a).toHaveURL(/\/admin\/mensagens\/$/)
  await expect(a.getByTestId("admin-nao-lidas")).toContainText("não lida")

  // busca por nome
  await a.getByLabel("Buscar por nome do candidato").fill("ninguem-com-esse-nome")
  await a.getByRole("button", { name: "Buscar" }).click()
  await expect(a.getByText(/Nenhuma conversa com/)).toBeVisible()
  await a.getByLabel("Buscar por nome do candidato").fill(nome.split(" ").slice(1).join(" "))
  await a.getByRole("button", { name: "Buscar" }).click()
  const item = a.getByTestId("conversa-item").filter({ hasText: nome })
  await expect(item).toHaveCount(1)
  await expect(item).toContainText("atualizar meu currículo")
  await expect(item).toContainText("1")
  await item.click()
  await expect(a.getByRole("heading", { name: nome })).toBeVisible()

  // admin responde: o candidato, com a conversa aberta, recebe sem recarregar
  await a.getByLabel("Escreva sua mensagem").fill("Oi! É só entrar em Perfil e salvar.")
  await a.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(a.getByTestId("chat-msg").filter({ hasText: "entrar em Perfil" })).toHaveAttribute("data-minha", "1")
  await expect(page.getByTestId("chat-msg").filter({ hasText: "entrar em Perfil" })).toHaveAttribute("data-minha", "0", { timeout: 15_000 })
  await expect(page.getByText("Equipe YL").first()).toBeVisible()
  await semRolagemLateral(a)

  // depois de ler, o contador do admin some
  await a.goto("/admin/")
  await expect(badge(a)).toHaveCount(0)

  // candidato fora da conversa recebe o aviso no menu, em tempo real
  await page.goto("/candidato/")
  await expect(badge(page)).toHaveCount(0)
  const { data: conv } = await adminDb().from("conversas").select("id").eq("candidato_id", cand.id).single()
  await a.goto(`/admin/mensagens/${conv!.id}/`)
  await a.getByLabel("Escreva sua mensagem").fill("Qualquer dúvida, estamos aqui.")
  await a.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(a.getByTestId("chat-msg").filter({ hasText: "estamos aqui" })).toBeVisible()
  await expect(badge(page)).toHaveText(/1/, { timeout: 15_000 })
  await page.getByRole("link", { name: /^Mensagens/ }).filter({ visible: true }).first().click()
  await expect(page.getByTestId("conversa-item").first()).toContainText("YL: Qualquer dúvida")
  await page.getByTestId("conversa-item").first().click()
  await expect(page.getByTestId("chat-msg").filter({ hasText: "estamos aqui" })).toBeVisible()
  await expect(badge(page)).toHaveCount(0)
})

test("candidato pergunta sobre uma vaga a partir da página da vaga", async ({ page }) => {
  const emp = await createUser(empresaMeta({ empresa: "Hotel Central" }), "chatemp")
  await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
  const titulo = `Recepcionista ${Date.now()}`
  const vaga = await createVaga(emp.id, "aberta", { titulo })
  const cand = await createUser(candidatoMeta(), "chatvaga")
  await loginUI(page, cand.email, undefined, /\/candidato\/$/)
  await page.goto(`/candidato/vagas/${vaga}/`)
  await page.getByRole("link", { name: "Tirar dúvida com a YL" }).click()
  await expect(page.getByLabel("Assunto")).toHaveValue(vaga)
  // tentar enviar vazio não sai da tela
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page).toHaveURL(/\/mensagens\/nova\//)
  await page.getByLabel("Mensagem").fill("A vaga tem vale-transporte?")
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page.getByText(`Sobre a vaga ${titulo}`)).toBeVisible()
  await expect(page.getByTestId("chat-msg")).toContainText("vale-transporte")

  // conversa sobre a vaga e conversa geral ficam separadas
  await page.goto("/candidato/mensagens/nova/")
  await page.getByLabel("Mensagem").fill("Pergunta geral")
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page.getByText("Assunto geral")).toBeVisible()
  await page.goto("/candidato/mensagens/")
  await expect(page.getByTestId("conversa-item")).toHaveCount(2)
})

test("admin escreve primeiro pelo perfil do candidato; empresa não acessa mensagens", async ({ page, browser }, info) => {
  const nome = `Rafael Primeiro ${Date.now()}`
  const cand = await createUser(candidatoMeta({ nome }), "chatadm")
  const adm = await createAdmin()
  await loginUI(page, adm.email, undefined, /\/admin\/$/)
  await page.goto(`/admin/candidatos/${cand.id}/`)
  await page.getByRole("link", { name: "Enviar mensagem" }).click()
  await expect(page.getByRole("heading", { name: `Mensagem para ${nome}` })).toBeVisible()
  await page.getByLabel("Mensagem").fill("Rafael, temos uma vaga com o seu perfil!")
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page.getByTestId("chat-msg")).toContainText("temos uma vaga")

  const c = await newSession(browser, info.project.use as Record<string, unknown>)
  await loginUI(c, cand.email, undefined, /\/candidato\/$/)
  await expect(badge(c)).toHaveText(/1/)
  await c.goto("/candidato/mensagens/")
  await expect(c.getByTestId("conversa-item").first()).toContainText("YL: Rafael, temos uma vaga")

  // empresa logada é barrada nas áreas de mensagens
  const emp = await createUser(empresaMeta(), "chatbarrada")
  await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
  const e = await newSession(browser, info.project.use as Record<string, unknown>)
  await loginUI(e, emp.email, undefined, /\/empresa\/$/)
  for (const url of ["/candidato/mensagens/", "/admin/mensagens/"]) {
    await e.goto(url)
    await expect(e).toHaveURL(/\/entrar\/\?.*erro=sem-permissao/)
  }
})

test("sem tempo real (conexão bloqueada), a conversa se atualiza sozinha", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chrome", "basta um aparelho: testa o plano B do chat")
  test.setTimeout(90_000)
  // bloqueia o WebSocket do Supabase Realtime
  await page.routeWebSocket(/realtime/, (ws) => ws.close())
  const cand = await createUser(candidatoMeta(), "chatsemrt")
  await loginUI(page, cand.email, undefined, /\/candidato\/$/)
  await page.goto("/candidato/mensagens/nova/")
  await page.getByLabel("Mensagem").fill("Oi, estão aí?")
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page.getByTestId("chat-msg")).toContainText("estão aí")
  const { data: conv } = await adminDb().from("conversas").select("id").eq("candidato_id", cand.id).single()
  await adminDb().from("mensagens").insert({ conversa_id: conv!.id, texto: "Estamos sim!", de_admin: true })
  await expect(page.getByTestId("chat-msg").filter({ hasText: "Estamos sim!" })).toBeVisible({ timeout: 25_000 })
})

test("conversa longa abre na última mensagem, sem ficar escondida atrás da caixa de texto", async ({ page }) => {
  const cand = await createUser(candidatoMeta(), "chatlonga")
  await loginUI(page, cand.email, undefined, /\/candidato\/$/)
  await page.goto("/candidato/mensagens/nova/")
  await page.getByLabel("Mensagem").fill("primeira")
  await page.getByRole("button", { name: "Enviar mensagem" }).click()
  await expect(page.getByTestId("chat-msg")).toBeVisible()
  const { data: conv } = await adminDb().from("conversas").select("id").eq("candidato_id", cand.id).single()
  await adminDb()
    .from("mensagens")
    .insert(Array.from({ length: 12 }, (_, i) => ({ conversa_id: conv!.id, texto: `Mensagem número ${i + 1} com um texto razoavelmente comprido`, de_admin: i % 2 === 0 })))
  await page.reload()
  const last = page.getByTestId("chat-msg").last()
  await expect(last).toContainText("número 12")
  await expect
    .poll(async () => {
      const box = await last.boundingBox()
      const formTop = await page.getByLabel("Escreva sua mensagem").evaluate((t) => t.closest("form")!.getBoundingClientRect().top)
      return box!.y + box!.height <= formTop + 1
    })
    .toBe(true)
  await semRolagemLateral(page)
})
