import { expect, test } from "@playwright/test"

import { makePng } from "../helpers/image"
import { SUPABASE_URL } from "../helpers/env"
import { adminDb, anonDb, candidatoMeta, createAdmin, createUser, createVaga, empresaMeta, signIn } from "../helpers/supa"

/** Logos (Storage) e mensagens: cada papel só faz o que deve. */
test.describe.configure({ mode: "serial" })

const png = makePng(64, 64)
const up = (c: ReturnType<typeof anonDb>, path: string) =>
  c.storage.from("logos").upload(path, png, { contentType: "image/png", upsert: false })

test.describe("Logos no Storage", () => {
  let empX: { id: string; email: string }
  let empY: { id: string; email: string }
  let cand: { id: string; email: string }
  let vagaSemConta: string

  test.beforeAll(async () => {
    empX = await createUser(empresaMeta({ empresa: "Logo X" }), "logoX")
    empY = await createUser(empresaMeta({ empresa: "Logo Y" }), "logoY")
    cand = await createUser(candidatoMeta(), "logoCand")
    await adminDb().from("empresas").update({ status: "aprovada" }).in("id", [empX.id, empY.id])
    const { data } = await adminDb()
      .from("vagas")
      .insert({ empresa_nome: "Escola Sem Conta", titulo: "Vaga sem conta", area: "Cumim", status: "aberta" })
      .select("id")
      .single()
    vagaSemConta = data!.id
  })

  test("empresa envia só para a própria pasta; ninguém mais envia", async () => {
    const x = await signIn(empX.email)
    expect((await up(x, `empresas/${empX.id}/logo-1.png`)).error).toBeNull()
    expect((await up(x, `empresas/${empY.id}/logo-1.png`)).error).toBeTruthy()
    expect((await up(x, `vagas/${vagaSemConta}/logo-1.png`)).error).toBeTruthy()
    expect((await up(x, `outra/logo.png`)).error).toBeTruthy()

    const c = await signIn(cand.email)
    expect((await up(c, `empresas/${cand.id}/logo.png`)).error).toBeTruthy()
    expect((await up(anonDb(), `empresas/${empX.id}/anon.png`)).error).toBeTruthy()

    // empresa Y não apaga nem lista o logo da X
    const y = await signIn(empY.email)
    await y.storage.from("logos").remove([`empresas/${empX.id}/logo-1.png`])
    const { data: lista } = await adminDb().storage.from("logos").list(`empresas/${empX.id}`)
    expect(lista!.map((f) => f.name)).toContain("logo-1.png")
    const { data: listaY } = await y.storage.from("logos").list(`empresas/${empX.id}`)
    expect(listaY ?? []).toHaveLength(0)
  })

  test("logo é público para leitura", async () => {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/public/logos/empresas/${empX.id}/logo-1.png`)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("image/png")
  })

  test("bucket recusa outros tipos e arquivos acima de 2 MB", async () => {
    const x = await signIn(empX.email)
    const txt = await x.storage.from("logos").upload(`empresas/${empX.id}/nota.txt`, Buffer.from("oi"), { contentType: "text/plain" })
    expect(txt.error).toBeTruthy()
    const grande = await x.storage
      .from("logos")
      .upload(`empresas/${empX.id}/grande.png`, Buffer.alloc(2 * 1024 * 1024 + 10, 1), { contentType: "image/png" })
    expect(grande.error).toBeTruthy()
  })

  test("caminho do logo no banco só aponta para a pasta da própria empresa", async () => {
    const x = await signIn(empX.email)
    expect((await x.from("empresas").update({ logo_path: `empresas/${empX.id}/logo-1.png` }).eq("id", empX.id)).error).toBeNull()
    expect((await x.from("empresas").update({ logo_path: `empresas/${empY.id}/logo-1.png` }).eq("id", empX.id)).error).toBeTruthy()
    expect((await x.from("empresas").update({ logo_path: "https://site-qualquer.com/x.png" }).eq("id", empX.id)).error).toBeTruthy()
  })

  test("admin envia logo da vaga com nome digitado; candidato vê nome e logo pela view", async () => {
    const adm = await createAdmin()
    const a = await signIn(adm.email)
    expect((await up(a, `vagas/${vagaSemConta}/logo-1.png`)).error).toBeNull()
    expect((await up(a, `empresas/${empY.id}/logo-admin.png`)).error).toBeNull()
    expect((await a.from("vagas").update({ empresa_logo_path: `vagas/${vagaSemConta}/logo-1.png` }).eq("id", vagaSemConta)).error).toBeNull()

    const vagaX = await createVaga(empX.id, "aberta", { titulo: "Vaga com logo" })
    const vagaPend = await createVaga(empX.id, "pendente", { titulo: "Pendente com logo" })
    const c = await signIn(cand.email)
    const { data } = await c.from("vagas_marca").select("vaga_id, empresa, logo_path").in("vaga_id", [vagaX, vagaSemConta, vagaPend])
    const porId = new Map((data ?? []).map((m) => [m.vaga_id, m]))
    expect(porId.get(vagaX)).toMatchObject({ empresa: "Logo X", logo_path: `empresas/${empX.id}/logo-1.png` })
    expect(porId.get(vagaSemConta)).toMatchObject({ empresa: "Escola Sem Conta", logo_path: `vagas/${vagaSemConta}/logo-1.png` })
    expect(porId.has(vagaPend)).toBe(false) // vaga pendente não aparece para o candidato
    // e o candidato continua sem ler a tabela de empresas
    expect((await c.from("empresas").select("id")).data ?? []).toHaveLength(0)
    expect((await anonDb().from("vagas_marca").select("*")).data ?? []).toHaveLength(0)
  })
})

test.describe("Mensagens", () => {
  let candA: { id: string; email: string }
  let candB: { id: string; email: string }
  let emp: { id: string; email: string }
  let adm: { id: string; email: string }
  let conversaA: string
  let vaga: string

  test.beforeAll(async () => {
    candA = await createUser(candidatoMeta({ nome: "Ana Mensagem" }), "msgA")
    candB = await createUser(candidatoMeta({ nome: "Bia Mensagem" }), "msgB")
    emp = await createUser(empresaMeta({ empresa: "Empresa Curiosa" }), "msgEmp")
    adm = await createAdmin()
    await adminDb().from("empresas").update({ status: "aprovada" }).eq("id", emp.id)
    vaga = await createVaga(emp.id, "aberta", { titulo: "Vaga para perguntar" })
  })

  test("candidato abre conversa e o lado/autor vêm do login", async () => {
    const a = await signIn(candA.email)
    const { data, error } = await a.rpc("abrir_conversa", { p_texto: "Olá, equipe!" })
    expect(error).toBeNull()
    conversaA = data as string
    // reaproveita a mesma conversa geral
    const again = await a.rpc("abrir_conversa", { p_texto: "Outra pergunta" })
    expect(again.data).toBe(conversaA)
    // tentar se passar pela YL não funciona
    const forjada = await a.from("mensagens").insert({ conversa_id: conversaA, texto: "sou a YL", de_admin: true, autor_id: adm.id }).select("de_admin, autor_id").single()
    expect(forjada.data).toEqual({ de_admin: false, autor_id: candA.id })
    const { data: msgs } = await a.from("mensagens").select("texto").eq("conversa_id", conversaA).order("id")
    expect(msgs!.map((m) => m.texto)).toEqual(["Olá, equipe!", "Outra pergunta", "sou a YL"])
    // conversa sobre uma vaga aberta
    const sobreVaga = await a.rpc("abrir_conversa", { p_texto: "Tem vale-transporte?", p_vaga: vaga })
    expect(sobreVaga.error).toBeNull()
    expect(sobreVaga.data).not.toBe(conversaA)
  })

  test("outro candidato e empresa não veem nem escrevem na conversa", async () => {
    const b = await signIn(candB.email)
    expect((await b.from("conversas").select("id").eq("id", conversaA)).data ?? []).toHaveLength(0)
    expect((await b.from("mensagens").select("id").eq("conversa_id", conversaA)).data ?? []).toHaveLength(0)
    expect((await b.from("mensagens").insert({ conversa_id: conversaA, texto: "intruso" })).error).toBeTruthy()
    expect((await b.rpc("marcar_conversa_lida", { p_conversa: conversaA })).error).toBeNull()
    const { data: c } = await adminDb().from("conversas").select("lida_candidato_em").eq("id", conversaA).single()
    expect(new Date(c!.lida_candidato_em).getTime()).toBeGreaterThan(0) // continua a do candidato A

    const e = await signIn(emp.email)
    for (const t of ["conversas", "mensagens", "conversas_resumo"]) {
      expect((await e.from(t).select("*")).data ?? [], t).toHaveLength(0)
    }
    expect((await e.from("mensagens").insert({ conversa_id: conversaA, texto: "empresa" })).error).toBeTruthy()
    expect((await e.rpc("abrir_conversa", { p_texto: "oi" })).error).toBeTruthy()

    const anon = anonDb()
    expect((await anon.from("mensagens").select("*")).data ?? []).toHaveLength(0)
    expect((await anon.rpc("abrir_conversa", { p_texto: "oi" })).error).toBeTruthy()
  })

  test("candidato não altera a conversa direto nem abre conversa de vaga que não vê", async () => {
    const a = await signIn(candA.email)
    await a.from("conversas").update({ ultima_mensagem: "hack", lida_admin_em: new Date().toISOString() }).eq("id", conversaA)
    const { data } = await adminDb().from("conversas").select("ultima_mensagem").eq("id", conversaA).single()
    expect(data!.ultima_mensagem).toBe("sou a YL")
    const pendente = await createVaga(emp.id, "pendente", { titulo: "Pendente" })
    expect((await a.rpc("abrir_conversa", { p_texto: "oi", p_vaga: pendente })).error).toBeTruthy()
    // candidato não fala "em nome" de outro candidato
    const { data: id } = await a.rpc("abrir_conversa", { p_texto: "oi", p_candidato: candB.id })
    const { data: dono } = await adminDb().from("conversas").select("candidato_id").eq("id", id as string).single()
    expect(dono!.candidato_id).toBe(candA.id)
  })

  test("admin vê tudo, responde e as não lidas batem dos dois lados", async () => {
    const a = await signIn(candA.email)
    const ad = await signIn(adm.email)
    expect(await ad.rpc("mensagens_nao_lidas").then((r) => r.data)).toBeGreaterThanOrEqual(4)
    const { data: resumo } = await ad.from("conversas_resumo").select("candidato_nome, nao_lidas_admin").eq("id", conversaA).single()
    expect(resumo).toEqual({ candidato_nome: "Ana Mensagem", nao_lidas_admin: 4 })

    const resp = await ad.from("mensagens").insert({ conversa_id: conversaA, texto: "Oi, Ana! Como podemos ajudar?" }).select("de_admin").single()
    expect(resp.data?.de_admin).toBe(true)
    const { data: r2 } = await ad.from("conversas_resumo").select("nao_lidas_admin").eq("id", conversaA).single()
    expect(r2!.nao_lidas_admin).toBe(0) // responder marca como lida

    const { data: n } = await a.from("conversas_resumo").select("nao_lidas_candidato").eq("id", conversaA).single()
    expect(n!.nao_lidas_candidato).toBe(1)
    await a.rpc("marcar_conversa_lida", { p_conversa: conversaA })
    const { data: n2 } = await a.from("conversas_resumo").select("nao_lidas_candidato").eq("id", conversaA).single()
    expect(n2!.nao_lidas_candidato).toBe(0)

    // admin também inicia conversa com um candidato
    const nova = await ad.rpc("abrir_conversa", { p_texto: "Bia, vimos seu perfil!", p_candidato: candB.id })
    expect(nova.error).toBeNull()
    const b = await signIn(candB.email)
    expect(await b.rpc("mensagens_nao_lidas").then((r) => r.data)).toBe(1)
  })
})
