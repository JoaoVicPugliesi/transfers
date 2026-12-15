import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import argon from "argon2";
import { createApp } from "./api.js";
import { day, timing } from "./domain.js";
test("deadline boundary and completion", () => {
  const t = {
    initial_date: "2026-01-01",
    term_date: "2026-01-21",
    final_date: null,
    status: "pending",
  };
  const end = Date.parse(t.term_date);
  assert.equal(timing(t, end - 1).status, "pending");
  assert.equal(timing(t, end).status, "delayed");
  assert.equal(
    timing({ ...t, final_date: "2026-01-25" }, end + 100 * day).duration,
    24 * day,
  );
});
test("Fastify and PostgreSQL lifecycle", async () => {
  const db = new PGlite();
  const script = (p: string) => db.exec(readFileSync(p, "utf8"));
  await script("fixture.sql");
  const password = "TestPassword123";
  await db.query(
    "insert into users(username,password,role) values('Admin',$1,'admin'),('Ana',$1,'user'),('Bob',$1,'user'),('Other',$1,'user')",
    [await argon.hash(password)],
  );
  await script("supabase/migrations/20261214183945_transfer_workspace.sql");
  await script("supabase/migrations/20261214191805_transfer_seller.sql");
  await script("supabase/migrations/20261215134018_leader_enum.sql");
  await script("supabase/migrations/20261215134023_leader_removal.sql");
  await db.exec("set role service_role");
  const app = createApp(async (op, p) => {
    try {
      return (
        await db.query<any>("select am_api($1,$2) result", [
          op,
          JSON.stringify(p),
        ])
      ).rows[0].result;
    } catch (e: any) {
      console.log(op, e.message, e.where);
      throw e;
    }
  });
  const login = async (username: string) => {
    const res = await app.inject({
      method: "POST",
      url: "/api/login",
      headers: { "x-transfers": "1" },
      payload: { username, password },
    });
    assert.equal(res.statusCode, 200);
    return async (
      path: string,
      body?: any,
      status = 200,
      method: any = body ? "POST" : "GET",
    ) => {
      const r = await app.inject({
        url: "/api" + path,
        method,
        headers: { "x-transfers": "1", cookie: "am=" + res.cookies[0].value },
        payload: body,
      });
      assert.equal(r.statusCode, status, path + " " + r.body);
      return r.json();
    };
  };
  const admin = await login("Admin"),
    a = await login("Ana"),
    b = await login("Bob"),
    other = await login("Other");
  const users = await admin("/users");
  assert(!JSON.stringify(users).includes("password"));
  const data = {
    seller: "  João Silva  ",
    plate: "ABC1A23",
    vehicle: "Car",
    name: "Client",
    code: "ABC",
    participants: users.slice(1, 3).map((u: any) => u.id),
  };
  await a("/transfers", data, 403);
  const { id } = await admin("/transfers", data);
  const path = "/transfers/" + id;
  await admin("/transfers", data, 409);
  await other(path, undefined, 404);
  await other(path + "/messages", { content: "no" }, 404);
  await a(path + "/messages", { content: "hi" });
  await b(path + "/messages", { content: "hello" });
  const detail = await b(path);
  assert.equal(detail.item.seller, "João Silva");
  await admin(path, { ...data, seller: "Maria" }, 200, "PUT");
  assert.equal((await a(path)).item.seller, "Maria");
  await admin(path, { ...data, seller: " " }, 200, "PUT");
  assert.equal((await a(path)).item.seller, null);
  assert.equal(detail.item.unread, 1);
  assert.equal(detail.item.remaining <= 20 * day, true);
  assert.deepEqual(
    detail.messages.map((m: any) => m.username),
    ["Ana", "Bob"],
  );
  assert(detail.messages[0].created_at);
  await b(path + "/seen", { seen: detail.messages.map((m: any) => m.id) });
  assert.equal((await b(path)).item.unread, 0);
  await a(path + "/observations", {
    title: "Doc",
    description: "Test",
    due: "2026-12-31T12:00:00",
  });
  await a(path + "/complete", { password }, 409);
  await a(
    path + "/observations/" + (await a(path)).observations[0].id + "/resolve",
    { password },
  );
  await db.exec(
    "update transfers set initial_date=initial_date-interval '24 days',term_date=term_date-interval '24 days'",
  );
  assert.equal((await a(path)).item.status, "delayed");
  await app.sweep();
  await app.sweep();
  assert.equal(
    (await b("/notifications")).filter((n: any) => n.content.includes("Prazo"))
      .length,
    1,
  );
  await a(path + "/complete", { password });
  await app.sweep();
  const { stats, rows } = await b("/dashboard");
  assert.equal(stats.completed, 1);
  assert(rows[0].late >= 4 * day);
  await admin(
    path,
    { ...data, participants: data.participants.slice(0, 1) },
    200,
    "PUT",
  );
  await b(path, undefined, 404);
  await b("/notifications/read", {});
  assert((await b("/notifications")).every((n: any) => n.is_viewed));
  await a("/users", undefined, 403);
  await admin("/users", {
    username: "New",
    password,
    role: "user",
    active: true,
  });
  const fresh = await login("New");
  const person = await fresh("/me");
  await admin(
    "/users/" + person.id,
    { username: "New", role: "user", active: false },
    200,
    "PUT",
  );
  await fresh("/me", undefined, 401);
  await admin("/me", { username: "Manager", current: password }, 200, "PUT");
  assert.equal((await admin("/me")).username, "Manager");
  await db.query(
    "insert into users(username,password,role) select 'Leader',password,'leader' from users where username='Manager'",
  );
  const leader = await login("Leader");
  const target = "/users/" + (await a("/me")).id;
  const self = "/users/" + (await leader("/me")).id;
  await admin(
    self,
    { username: "Leader", role: "admin", active: false },
    403,
    "PUT",
  );
  await admin(target, { password }, 403, "DELETE");
  await leader(self, { password }, 403, "DELETE");
  await leader(target, { password: "wrong" }, 403, "DELETE");
  await leader(target, { password }, 200, "DELETE");
  await a("/me", undefined, 401);
  assert.equal((await leader(path)).messages.length, 2);
  assert(!(await leader("/users")).some((u: any) => u.username === "Ana"));
  await admin(
    target,
    { username: "Ana", active: true, role: "user" },
    404,
    "PUT",
  );
  const adminId = (await admin("/me")).id;
  await leader("/users/" + adminId, { password }, 200, "DELETE");
  await admin("/me", undefined, 401);
  await app.close();
  await db.close();
});

test("login throttling", async () => {
  const app = createApp(async () => {
    throw Error("unauthorized");
  });
  for (let i = 0; i < 13; i++) {
    const r = await app.inject({
      url: "/api/login",
      method: "POST",
      headers: { "x-transfers": "1" },
      payload: { username: "someone", password: "example" },
    });
    assert.equal(r.statusCode, i === 12 ? 429 : 401);
  }
  await app.close();
});
