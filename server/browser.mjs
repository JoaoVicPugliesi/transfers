import { chromium } from "playwright-core";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "./dist/api.js";
import fastifyStatic from "@fastify/static";
import argon from "argon2";
import assert from "node:assert/strict";
const db = new PGlite();
for (const f of [
  "fixture.sql",
  "supabase/migrations/20261214183945_transfer_workspace.sql",
  "supabase/migrations/20261214191805_transfer_seller.sql",
  "supabase/migrations/20261215134018_leader_enum.sql",
  "supabase/migrations/20261215134023_leader_removal.sql",
])
  await db.exec(readFileSync(f, "utf8"));
const pass = "isolated-test-password";
await db.query(
  "insert into users(username,password,role) values('Admin',$1,'leader'),('Ana',$1,'user')",
  [await argon.hash(pass)],
);
const app = createApp(
  async (op, p) =>
    (await db.query("select am_api($1,$2) result", [op, JSON.stringify(p)]))
      .rows[0].result,
);
await app.register(fastifyStatic, { root: resolve("../client/dist") });
const addr = await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  async function open(username, width) {
    const page = await browser.newPage({ viewport: { width, height: 920 } });
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto(addr, { waitUntil: "domcontentloaded" });
    await page.locator("[name=username]").fill(username);
    await page.locator("[name=password]").fill(pass);
    await page.getByText("Entrar", { exact: true }).click();
    await page.locator(".kpis").waitFor();
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    return page;
  }
  const a = await open("Admin", 1440);
  await a.getByText("Nova transferência").click();
  await a.locator("[name=seller]").fill("João Silva");
  await a.locator("[name=name]").fill("Test Client");
  await a.locator("[name=vehicle]").fill("Test Car");
  await a.locator("[name=plate]").fill("ABC1234");
  await a.locator("[name=participants]").last().waitFor();
  await a.getByText("Salvar").click();
  await a.getByText("Selecione ao menos um participante.").waitFor();
  assert.equal(await a.locator("[name=name]").inputValue(), "Test Client");
  for (const box of await a.locator("[name=participants]").all())
    await box.check();
  await a.getByText("Salvar").click();
  await a.getByText("Transferência criada.").waitFor();
  await a.getByLabel("Fechar aviso").click();
  await a.locator(".messages").waitFor();
  const b = await open("Ana", 390);
  await b.getByText("Test Client").first().click();
  await b.locator(".messages").waitFor();
  await b.getByText("João Silva", { exact: true }).waitFor();
  assert(await b.evaluate(() => document.body.scrollWidth <= innerWidth));
  for (const [from, to, msg] of [
    [a, b, "Olá equipe"],
    [b, a, "Tudo certo"],
  ]) {
    await from.locator(".chat input").fill(msg);
    await from.locator(".chat button").click();
    await to
      .locator(".messages")
      .getByText(msg, { exact: false })
      .first()
      .waitFor();
  }
  await a.locator('nav a[href="#usuarios"]').click();
  await a
    .locator(".line")
    .filter({ hasText: "Ana" })
    .getByText("Editar")
    .click();
  await a.locator("[name=active]").uncheck();
  await a.getByText("Salvar").click();
  await a.getByText("Voltar", { exact: true }).click();
  assert.equal(await a.locator("[name=username]").inputValue(), "Ana");
  await a.getByText("Cancelar").click();
  await a.locator('nav a[href="#notificacoes"]').click();
  await a.locator('.notes [title="Remover"]').first().click();
  await a.locator("dialog").getByText("Remover", { exact: true }).click();
  await a.getByText("Notificação removida.").waitFor();
  console.log(
    "PASS desktop and mobile, login, creation, participants and two-way chat",
  );
} finally {
  await browser.close();
  await app.close();
  await db.close();
}
