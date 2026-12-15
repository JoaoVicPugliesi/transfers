import Fastify from "fastify";
import cookies from "@fastify/cookie";
import limiter from "@fastify/rate-limit";
import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
import argon from "argon2";
import { dashboard, timing } from "./domain.js";

const id = z.uuid(),
  text = z.string().trim().min(1),
  password = z.string().min(1).max(256);
const login = z.object({ username: text.max(100), password });
const transfer = z.object({
  name: text.max(100),
  seller: z.string().trim().max(100).optional(),
  vehicle: text.max(25),
  plate: text.toUpperCase().regex(/^[A-Z]{3}\d[A-Z0-9]\d{2}$/),
  code: text.max(60),
  participants: z.array(id).min(1).max(200),
  previous: id.optional(),
});
const observation = z.object({
  title: text.max(180),
  description: text.max(8000),
  due: z.iso.datetime({ local: true }),
});
const user = z.object({
  username: text.max(100),
  role: z.enum(["admin", "user"]),
  active: z.boolean(),
  password: password.min(8).optional(),
});
const confirm = z.object({ password });
const errors: Record<string, [number, string]> = {
  unauthorized: [401, "Credenciais inválidas ou sessão expirada"],
  forbidden: [403, "Acesso negado ou senha incorreta"],
  missing: [404, "Registro indisponível"],
  taken: [409, "Nome de usuário em uso"],
  participants: [400, "Selecione participantes ativos"],
  duplicate: [409, "Código em uso em outra transferência ativa"],
  closed: [409, "Transferência concluída"],
  open_observations: [409, "Conclua as observações antes de finalizar"],
};
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const millis = (s: string) => Date.parse(s + "-03:00");
export function createApp(
  rpc: (op: string, p: Record<string, unknown>) => Promise<any>,
) {
  const app = Fastify({ bodyLimit: 128000 }).decorate("sweep", () =>
    rpc("sweep", {}),
  );
  app.register(cookies);
  app.register(limiter, { max: 240, timeWindow: 60000 });
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("X-Content-Type-Options", "nosniff")
      .header("X-Frame-Options", "DENY")
      .header("Referrer-Policy", "no-referrer");
    if (req.url.startsWith("/api/")) {
      reply.header("Cache-Control", "no-store");
      if (
        req.method !== "GET" &&
        (req.headers["x-transfers"] !== "1" ||
          req.headers["sec-fetch-site"] === "cross-site")
      )
        throw Error("forbidden");
    }
  });
  app.setErrorHandler((e: any, req, reply) => {
    const [status, error] =
      (Object.hasOwn(errors, e.message) ? errors[e.message] : undefined) ??
      (e instanceof z.ZodError || e.statusCode === 400
        ? [400, "Confira os campos informados"]
        : e.statusCode === 429
          ? [429, "Aguarde antes de tentar novamente"]
          : [503, "Serviço temporariamente indisponível"]);
    if (status === 503)
      console.error(req.routeOptions.url, e.code || "RPC failed");
    reply.code(status).send({ error });
  });
  function route(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    op: string,
    schema?: z.ZodType,
    verify = false,
  ) {
    app.route({
      method,
      url: "/api" + url,
      config:
        verify || op === "login"
          ? { rateLimit: { max: 12, timeWindow: 60000 } }
          : {},
      handler: async (req, reply) => {
        const params = z.record(z.string(), id).parse(req.params);
        const input: any = schema ? schema.parse(req.body) : {};
        const session =
          op === "login" ? randomBytes(32).toString("hex") : req.cookies.am;
        if (!session) throw Error("unauthorized");
        const token = digest(session);
        const p: any = { ...params, ...input, token };
        delete p.password;
        delete p.current;
        if (op === "login" || verify) {
          const username =
            op === "login"
              ? input.username
              : (await rpc("me", { token })).username;
          const { hash } = await rpc("credentials", { username });
          if (
            !(await argon.verify(
              hash,
              op === "profile" ? input.current : input.password,
            ))
          )
            throw Error(op === "login" ? "unauthorized" : "forbidden");
          p.verified = hash;
        }
        if ((op === "saveUser" || op === "profile") && input.password)
          p.hash = await argon.hash(input.password, { type: argon.argon2id });
        if (op === "list")
          Object.assign(
            p,
            z
              .object({
                from: z.iso.date().optional(),
                to: z.iso.date().optional(),
              })
              .parse(req.query),
          );
        const result = await rpc(op, p);
        if (op === "login")
          reply.setCookie("am", session, {
            httpOnly: true,
            sameSite: "strict",
            secure: process.env.NODE_ENV === "production",
            path: "/",
            maxAge: 43200,
          });
        if (op === "logout") reply.clearCookie("am", { path: "/" });
        if (op === "detail" || op === "list") {
          const now = millis(result.now);
          const enrich = (t: any) => ({
            ...t,
            ...timing(
              {
                ...t,
                initial_date: t.initial_date + "-03:00",
                term_date: t.term_date + "-03:00",
                final_date: t.final_date && t.final_date + "-03:00",
              },
              now,
            ),
          });
          if (op === "detail") return { ...result, item: enrich(result.item) };
          const rows = result.rows.map(enrich);
          return {
            rows,
            now: result.now,
            stats: dashboard(rows, p.to || result.now),
          };
        }
        return result;
      },
    });
  }
  app.after(() => {
    route("POST", "/login", "login", login);
    route("POST", "/logout", "logout");
    route("GET", "/me", "me");
    route(
      "PUT",
      "/me",
      "profile",
      user
        .pick({ username: true, password: true })
        .extend({ current: password }),
      true,
    );
    route("GET", "/users", "users");
    route("DELETE", "/users/:userId", "removeUser", confirm, true);
    route("POST", "/users", "saveUser", user.required());
    route("PUT", "/users/:userId", "saveUser", user);
    route("GET", "/notifications", "notifications");
    route("POST", "/notifications/read", "read");
    route("POST", "/notifications/:note/read", "read");
    route("DELETE", "/notifications/:note", "dismiss");
    route("GET", "/dashboard", "list");
    route("GET", "/transfers", "list");
    route("POST", "/transfers", "create", transfer);
    const path = "/transfers/:id";
    route("GET", path, "detail");
    route("PUT", path, "edit", transfer);
    route("DELETE", path, "archive", confirm, true);
    route("POST", path + "/complete", "complete", confirm, true);
    route(
      "POST",
      path + "/messages",
      "message",
      z.object({ content: text.max(4000) }),
    );
    route(
      "POST",
      path + "/seen",
      "seen",
      z.object({ seen: z.array(id).max(2000) }),
    );
    route("POST", path + "/observations", "addObservation", observation);
    const obs = path + "/observations/:observation";
    route("PUT", obs, "editObservation", observation);
    route("DELETE", obs, "removeObservation", confirm, true);
    route("POST", obs + "/resolve", "resolve", confirm, true);
    route("POST", obs + "/reopen", "reopen", confirm, true);
  });
  return app as typeof app & { sweep: () => Promise<unknown> };
}
