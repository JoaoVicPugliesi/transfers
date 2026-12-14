import { config } from "dotenv";
import { createApp } from "./api.js";
import fastifyStatic from "@fastify/static";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
config({ path: [".env", "../../transfers_i/service/.env"], quiet: true });
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key || !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url))
  throw Error("Configure Supabase em server/.env");
const app = createApp(async (op, p) => {
  const res = await fetch(new URL("/rest/v1/rpc/am_api", url), {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(key.startsWith("eyJ") ? { Authorization: "Bearer " + key } : {}),
    },
    body: JSON.stringify({ op, p }),
    signal: AbortSignal.timeout(12000),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.code === "23505" ? "taken" : data.message);
  return data;
});
const root = resolve("../client/dist");
if (existsSync(root)) await app.register(fastifyStatic, { root });
await app.listen({
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 3000),
});
console.log("Transfers online");
const sweep = async () => {
  try {
    await fetchSweep();
  } catch {
    console.error("Erro ao atualizar prazos");
  }
};
async function fetchSweep() {
  await app.sweep();
}
if (process.env.SWEEP !== "off") {
  void sweep();
  setInterval(sweep, 60000).unref();
}
