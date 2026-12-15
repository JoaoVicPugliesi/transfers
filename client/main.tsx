import {
  useState as state,
  useEffect as effect,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  ArrowRightLeft,
  ClipboardList,
  Bell,
  Users,
  LogOut,
  Menu,
  ChevronDown,
  Plus,
  Search,
  Clock3,
  TriangleAlert,
  CircleCheck,
  Timer,
  ArrowRight,
  CarFront,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Send,
  CheckCheck,
  X,
  Trash2,
  Pencil,
  MessageCircle,
  CalendarDays,
  History,
  ArrowLeft,
} from "lucide-react";
import "./style.css";
type User = {
  id: string;
  username: string;
  role: "admin" | "user" | "leader";
  active?: boolean;
};
type Transfer = {
  id: string;
  name: string;
  plate: string;
  seller: string | null;
  vehicle: string;
  code: string;
  initial_date: string;
  term_date: string;
  final_date: string;
  updated: string;
  status: "pending" | "delayed" | "concluded";
  remaining: number;
  duration: number;
  late: number;
  participants: User[];
  last_message: string;
  unread: number;
  created_by: string;
  previous_id: string;
};
const nav = [
  ["inicio", "Dashboard", LayoutDashboard],
  ["transferencias", "Transferências", ArrowRightLeft],
  ["minhas", "Minhas transferências", ClipboardList],
  ["notificacoes", "Notificações", Bell],
  ["usuarios", "Usuários", Users],
] as const;
const labels = {
  pending: "Pendente",
  delayed: "Em atraso",
  concluded: "Concluída",
};
const go = (path: string) => (location.hash = path);
const date = (v: string, time = false) =>
  v
    ? v.slice(0, 10).split("-").reverse().join("/") +
      (time ? " · " + v.slice(11, 16) : "")
    : "—";
const day = 86400000;
function duration(n: number) {
  if (n == null) return "—";
  const value = Math.abs(n);
  const [amount, unit] =
    value >= day
      ? ([Math.floor(value / day), "dia"] as const)
      : value >= 3600000
        ? ([Math.floor(value / 3600000), "hora"] as const)
        : ([Math.floor(value / 60000), "minuto"] as const);
  return amount === 0
    ? "< 1 min"
    : amount + " " + unit + (amount === 1 ? "" : "s");
}
async function api(url: string, body?: any, method = body ? "POST" : "GET") {
  const r = await fetch("/api/" + url, {
    method,
    headers: { "Content-Type": "application/json", "X-Transfers": "1" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => {
    throw Error("O serviço não respondeu como esperado. Tente novamente.");
  });
  if (!r.ok) {
    if (r.status === 401 && url !== "login")
      window.dispatchEvent(new Event("expired"));
    throw Error(data.error || "Falha na conexão");
  }
  return data;
}
function useLive(url: string, version: number, ms = 10000) {
  const [value, set] = state<any>({});
  effect(() => {
    if (!url) {
      set({});
      return;
    }
    let alive = true,
      timer: number;
    async function poll() {
      try {
        const data = await api(url);
        if (alive) set({ url, data });
      } catch (e: any) {
        if (alive) set({ url, error: e.message });
      }
      if (alive && ms) timer = window.setTimeout(poll, ms);
    }
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [url, version, ms]);
  return value.url === url ? value : {};
}
function Brand() {
  return (
    <div className="brand">
      <CarFront aria-hidden="true" />
      <div>
        <b>Alencar Motors</b>
        <small>Transferências</small>
      </div>
    </div>
  );
}
function Avatar({ u }: { u: User }) {
  return (
    <i title={u.username} className="avatar">
      {u.username.slice(0, 2).toUpperCase()}
    </i>
  );
}
function People({ list }: { list: User[] }) {
  return (
    <div className="people" title={list.map((u) => u.username).join(", ")}>
      {list.slice(0, 4).map((u) => (
        <Avatar key={u.id} u={u} />
      ))}
      {list.length > 4 && " +" + (list.length - 4)}
    </div>
  );
}
function Badge({ t }: { t: Transfer }) {
  return <span className={"badge " + t.status}>{labels[t.status]}</span>;
}
function Countdown({ t }: { t: Transfer }) {
  return (
    <span className={t.status === "delayed" ? "danger" : ""}>
      {t.status === "concluded"
        ? duration(t.duration) +
          (t.late ? " (" + duration(t.late) + " de atraso)" : "")
        : duration(t.remaining) +
          (t.remaining <= 0 ? " em atraso" : " restantes")}
    </span>
  );
}
function Empty({ error }: { error?: string }) {
  return (
    <div className="empty" role="status">
      {error || "Nenhum registro encontrado."}
    </div>
  );
}
function Feedback({
  message,
  success = false,
  dismiss,
}: {
  message: string;
  success?: boolean;
  dismiss?: () => void;
}) {
  return (
    <div
      className={
        "feedback " +
        (success ? "positive" : "negative") +
        (dismiss ? " toast" : "")
      }
      role={success ? "status" : "alert"}
    >
      {success ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
      <span>{message}</span>
      {dismiss && (
        <button
          type="button"
          className="icon"
          aria-label="Fechar aviso"
          onClick={dismiss}
        >
          <X />
        </button>
      )}
    </div>
  );
}
const failure = (e: unknown) =>
  e instanceof Error && !(e instanceof TypeError)
    ? e.message
    : "Não foi possível conectar. Confira sua conexão e tente novamente.";
function Login({ done }: { done: (u: User) => void }) {
  const [visible, show] = state(false);
  const [error, set] = state(""),
    [busy, wait] = state(false);
  return (
    <div className="login">
      <section className="login-intro">
        <div className="login-logo">
          <CarFront aria-hidden="true" />
          <div>
            <b>Alencar Motors</b>Transferências
          </div>
        </div>
        <div>
          <span>Gestão de veículos</span>
          <h1>Acompanhe as transferências.</h1>
          <p>
            Consulte prazos, acompanhe cada etapa e converse com a equipe
            Alencar Motors.
          </p>
        </div>
        <CarFront className="login-car" aria-hidden="true" />
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          set("");
          wait(true);
          try {
            done(
              await api(
                "login",
                Object.fromEntries(new FormData(e.currentTarget)),
              ),
            );
          } catch (e: any) {
            set(failure(e));
          } finally {
            wait(false);
          }
        }}
      >
        <h2>Acesse sua conta</h2>
        <p>Entre com seu usuário e senha.</p>
        <label>
          Usuário
          <input required autoComplete="username" name="username" />
        </label>
        <div className="login-password">
          <label htmlFor="login-password">Senha</label>
          <input
            id="login-password"
            required
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            name="password"
          />
          <button
            type="button"
            aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
            onClick={() => show(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {error && <Feedback message={error} />}
        <button type="submit" disabled={busy}>
          {busy ? "Entrando…" : "Entrar"} <ArrowRight />
        </button>
      </form>
    </div>
  );
}
function Table({
  rows,
  compact = false,
}: {
  rows: Transfer[];
  compact?: boolean;
}) {
  if (!rows.length) return <Empty />;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Cliente / Veículo</th>
            <th>Placa</th>
            {!compact && (
              <>
                <th>Código</th>
                <th>Início</th>
                <th>Prazo</th>
              </>
            )}
            <th>Status</th>
            <th>Tempo</th>
            <th>Equipe</th>
            <th>Atualização</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} onClick={() => go("transferencias/" + t.id)}>
              <td>
                <a href={"#transferencias/" + t.id}>{t.name}</a>
                <small>{t.vehicle}</small>
                {!compact && t.seller && <small>Vendedor: {t.seller}</small>}
                {!compact && t.last_message && (
                  <small className="preview">
                    <MessageCircle size={13} />{" "}
                    {t.unread > 0 && <b>{t.unread} · </b>}
                    {t.last_message}
                  </small>
                )}
              </td>
              <td>
                <code>{t.plate}</code>
              </td>
              {!compact && (
                <>
                  <td>{t.code}</td>
                  <td>{date(t.initial_date)}</td>
                  <td>{date(t.term_date)}</td>
                </>
              )}
              <td>
                <Badge t={t} />
              </td>
              <td>
                <Countdown t={t} />
              </td>
              <td>
                <People list={t.participants} />
              </td>
              <td>{date(t.updated, true)}</td>
              <td>
                <ChevronRight />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Dashboard({ data }: { data: any }) {
  const s = data.stats,
    rows: Transfer[] = data.rows,
    max = Math.max(
      1,
      ...s.months.flatMap((m: any) => [m.created, m.completed]),
    );
  const cards = [
    ["Ativas", s.active, ArrowRightLeft, "wine"],
    ["Pendentes", s.pending, Clock3, "amber"],
    ["Em atraso", s.delayed, TriangleAlert, "red"],
    ["Concluídas", s.completed, CircleCheck, "green"],
    ["Vencem em 3 dias", s.soon, Timer, "blue"],
  ] as const;
  const ratio = (n: number) => (100 * n) / (s.total || 1);
  return (
    <>
      <div className="kpis">
        {cards.map(([title, n, Icon, c]) => (
          <article className="card kpi" key={title}>
            <i className={c}>
              <Icon />
            </i>
            <span>{title}</span>
            <strong>{n}</strong>
          </article>
        ))}
      </div>
      <section className="analytics">
        <article className="card">
          <div className="row">
            <h2>Movimentação mensal</h2>
            <small>Últimos 6 meses</small>
          </div>
          <div className="legend">
            <span>Iniciadas</span>
            <span>Concluídas</span>
          </div>
          <div className="chart">
            {s.months.map((m: any) => (
              <div key={m.month}>
                <i style={{ height: (100 * m.created) / max + "%" }}>
                  <span>{m.created}</span>
                </i>
                <i style={{ height: (100 * m.completed) / max + "%" }}>
                  <span>{m.completed}</span>
                </i>
                <small>
                  {m.month.slice(5)}/{m.month.slice(2, 4)}
                </small>
              </div>
            ))}
          </div>
        </article>
        <article className="card">
          <h2>Transferências por status</h2>
          <div className="distribution">
            <div
              className="ring"
              style={{
                background: s.total
                  ? "conic-gradient(#31966b " +
                    ratio(s.completed) +
                    "%, #e8b547 0 " +
                    ratio(s.completed + s.pending) +
                    "%,#dc4545 0)"
                  : "#eee",
              }}
            >
              <div>
                <strong>{s.total}</strong>
                <small>Total</small>
              </div>
            </div>
            <div>
              {cards.slice(1, 4).map(([label, n, , c]) => (
                <div key={label} className="key">
                  <i className={c} />
                  {label}
                  <b>{n}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="row foot">
            <span>Tempo médio de conclusão</span>
            <b>{duration(s.average)}</b>
          </div>
        </article>
      </section>
      <article className="card wide">
        <div className="row">
          <h2>Atualizações recentes</h2>
          <a href="#transferencias">Ver todas ↗</a>
        </div>
        <Table rows={rows.slice(0, 5)} compact />
      </article>
      <section className="split">
        {["Próximos vencimentos", "Prazos vencidos"].map((title, i) => {
          const list = rows
            .filter((t) =>
              i
                ? t.status === "delayed"
                : t.status === "pending" && t.remaining <= 3 * day,
            )
            .sort((a, b) => a.remaining - b.remaining);
          return (
            <article key={title} className="card">
              <h2>{title}</h2>
              {!list.length && <Empty />}
              {list.map((t) => (
                <a className="line" key={t.id} href={"#transferencias/" + t.id}>
                  <div>
                    {t.name}
                    <small>
                      {t.plate} · {date(t.updated, true)}
                    </small>
                  </div>
                  <People list={t.participants} />
                  <Countdown t={t} />
                </a>
              ))}
            </article>
          );
        })}
      </section>
    </>
  );
}
function Listing({ rows }: { rows: Transfer[] }) {
  const [q, search] = state(""),
    [status, filter] = state(""),
    [who, assign] = state(""),
    [sort, order] = state("updated"),
    [page, jump] = state(0);
  const people = new Map(
    rows.flatMap((t) => t.participants.map((u) => [u.id, u.username] as const)),
  );
  const filtered = rows
    .filter(
      (t) =>
        (!status || status === t.status) &&
        (!who || t.participants.some((u) => u.id === who)) &&
        [t.name, t.seller, t.vehicle, t.plate, t.code]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "due"
          ? a.term_date.localeCompare(b.term_date)
          : sort === "created"
            ? b.initial_date.localeCompare(a.initial_date)
            : b.updated.localeCompare(a.updated),
    );
  const n = Math.min(page, Math.max(0, Math.ceil(filtered.length / 10) - 1));
  return (
    <article className="card wide">
      <div className="tools" onChange={() => jump(0)}>
        <label className="search">
          <Search />
          <input
            placeholder="Cliente, vendedor, placa, veículo ou código"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Status" onChange={(e) => filter(e.target.value)}>
          <option value="">Todos os status</option>
          {Object.entries(labels).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        <select aria-label="Equipe" onChange={(e) => assign(e.target.value)}>
          <option value="">Toda a equipe</option>
          {[...people].map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        <select aria-label="Ordenação" onChange={(e) => order(e.target.value)}>
          <option value="updated">Última atualização</option>
          <option value="created">Mais recentes</option>
          <option value="due">Prazo mais próximo</option>
          <option value="name">Cliente A–Z</option>
        </select>
      </div>
      <Table rows={filtered.slice(n * 10, n * 10 + 10)} />
      <div className="row foot">
        <span>{filtered.length} registros</span>
        <div className="flex">
          <button className="icon" disabled={!n} onClick={() => jump(n - 1)}>
            <ChevronLeft />
          </button>
          {n + 1} / {Math.max(1, Math.ceil(filtered.length / 10))}
          <button
            className="icon"
            disabled={(n + 1) * 10 >= filtered.length}
            onClick={() => jump(n + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
    </article>
  );
}
type Action = (
  path: string,
  body: any,
  method?: string,
  onError?: (message: string) => void,
) => Promise<any>;
type Open = (v: any) => void;
function Chat({ data, me, act }: { data: any; me: User; act: Action }) {
  const end = useRef<HTMLDivElement>(null),
    [draft, type] = state(""),
    [busy, set] = state(false);
  const { messages, item, now } = data,
    path = "transfers/" + item.id;
  const last = messages.at(-1)?.id;
  effect(() => {
    const el = end.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [last]);
  effect(() => {
    const seen = messages
      .filter((m: any) => m.sender_id !== me.id)
      .slice(-2000)
      .map((m: any) => m.id);
    if (item.unread && seen.length && document.visibilityState === "visible")
      void act(path + "/seen", { seen });
  }, [last, item.unread, now]);
  const today = now.slice(0, 10),
    yesterday = new Date(Date.parse(today) - day).toISOString().slice(0, 10);
  return (
    <article className="card chat">
      <h2>
        <MessageCircle /> Conversa da equipe
      </h2>
      <div className="messages" ref={end}>
        {!messages.length && (
          <Empty error="Envie a primeira mensagem para a equipe." />
        )}
        {messages.map((m: any, i: number) => {
          const prev = messages[i - 1],
            d = m.created_at.slice(0, 10),
            sep = d !== prev?.created_at.slice(0, 10),
            group =
              !sep &&
              prev.sender_id === m.sender_id &&
              Date.parse(m.created_at) - Date.parse(prev.created_at) < 300000;
          return (
            <div key={m.id}>
              {sep && (
                <center>
                  {d === today ? "Hoje" : d === yesterday ? "Ontem" : date(d)}
                </center>
              )}
              <div
                className={
                  "msg " +
                  (m.sender_id === me.id ? "mine " : "") +
                  (group ? "group" : "")
                }
              >
                <Avatar u={m} />
                <div>
                  {!group && <b>{m.username}</b>}
                  {m.content}
                  <time title={date(m.created_at, true)}>
                    {m.created_at.slice(11, 16)}
                  </time>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!draft.trim() || busy) return;
          set(true);
          if (await act(path + "/messages", { content: draft })) type("");
          set(false);
        }}
      >
        <input
          aria-label="Mensagem"
          disabled={busy}
          value={draft}
          onChange={(e) => type(e.target.value)}
          maxLength={4000}
          placeholder="Escreva uma mensagem…"
        />
        <button title="Enviar" disabled={!draft.trim() || busy}>
          <Send />
        </button>
      </form>
    </article>
  );
}
function Detail({
  data,
  me,
  open,
  act,
}: {
  data: any;
  me: User;
  open: Open;
  act: Action;
}) {
  const t: Transfer = data.item,
    path = "transfers/" + t.id,
    admin = manages(me),
    live = t.status !== "concluded";
  const confirm = (title: string, url: string, method = "POST") =>
    open({ title, url, method, kind: "confirm" });
  return (
    <>
      <a href="#transferencias" className="flex">
        <ArrowLeft /> Todas as transferências
      </a>
      <div className="row heading">
        <div>
          <h1>{t.name}</h1>
          <p>
            {t.vehicle} · {t.plate} · #{t.code}
          </p>
        </div>
        <div className="flex">
          {admin && (
            <>
              <button
                className="ghost"
                onClick={() =>
                  open({ kind: "transfer", t, title: "Editar transferência" })
                }
              >
                <Pencil /> Editar
              </button>
              <button
                className="icon"
                title="Arquivar"
                onClick={() =>
                  confirm("Arquivar transferência", path, "DELETE")
                }
              >
                <Trash2 />
              </button>
            </>
          )}
          {live ? (
            <button
              onClick={() =>
                confirm("Concluir transferência", path + "/complete")
              }
            >
              <CircleCheck /> Concluir
            </button>
          ) : (
            admin && (
              <button
                onClick={() =>
                  open({
                    kind: "transfer",
                    t,
                    follow: true,
                    title: "Iniciar novo processo vinculado",
                  })
                }
              >
                Reativar em novo processo
              </button>
            )
          )}
        </div>
      </div>
      <section className="details">
        <div className="stack">
          <article className="card">
            <div className="row">
              <h2>Dados gerais</h2>
              <Badge t={t} />
            </div>
            {(
              [
                ["Início", date(t.initial_date, true)],
                ["Prazo", date(t.term_date, true)],
                ...(live ? [] : [["Conclusão", date(t.final_date, true)]]),
                [live ? "Contagem" : "Duração", <Countdown t={t} />],
                ["Vendedor responsável", t.seller || "Não informado"],
                ["Criado por", t.created_by],
              ] as [string, ReactNode][]
            ).map(([k, v]) => (
              <div className="line" key={k}>
                <span>{k}</span>
                <b>{v}</b>
              </div>
            ))}
            {t.previous_id && (
              <a href={"#transferencias/" + t.previous_id}>
                Processo anterior ↗
              </a>
            )}
          </article>
          <article className="card">
            <h2>Participantes · {t.participants.length}</h2>
            {t.participants.map((u) => (
              <div key={u.id} className="line">
                <Avatar u={u} />
                <b>{u.username}</b>
                <small>{role(u)}</small>
              </div>
            ))}
          </article>
        </div>
        <Chat data={data} me={me} act={act} />
      </section>
      <section className="split">
        <article className="card">
          <div className="row">
            <h2>Observações</h2>
            {live && (
              <button
                className="ghost"
                onClick={() =>
                  open({
                    kind: "obs",
                    url: path + "/observations",
                    title: "Nova observação",
                  })
                }
              >
                <Plus /> Adicionar
              </button>
            )}
          </div>
          {!data.observations.length && <Empty />}
          {data.observations.map((o: any) => {
            const url = path + "/observations/" + o.id,
              done = o.status === "concluded";
            return (
              <div key={o.id} className="obs">
                <b>{o.title}</b>
                <p>{o.description}</p>
                <small>
                  {labels[o.status as Transfer["status"]]} · Início{" "}
                  {date(o.initial_date, true)} · Prazo {date(o.term_date, true)}{" "}
                  {done && " · Fim " + date(o.final_date, true)}
                </small>
                {live && (
                  <div className="flex">
                    <button
                      className="link"
                      onClick={() =>
                        confirm(
                          done ? "Reabrir observação" : "Concluir observação",
                          url + (done ? "/reopen" : "/resolve"),
                        )
                      }
                    >
                      {done ? "Reabrir" : "Concluir"}
                    </button>
                    <button
                      title="Editar"
                      className="icon"
                      onClick={() =>
                        open({
                          kind: "obs",
                          o,
                          url,
                          title: "Editar observação",
                        })
                      }
                    >
                      <Pencil />
                    </button>
                    <button
                      title="Arquivar"
                      className="icon"
                      onClick={() =>
                        confirm("Arquivar observação", url, "DELETE")
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </article>
        <article className="card">
          <h2>
            <History /> Histórico de atividades
          </h2>
          {[
            ...(!data.events.some(
              (e: any) => e.description === "Transferência criada",
            )
              ? [
                  {
                    created_at: t.initial_date,
                    description: "Transferência criada",
                    username: t.created_by,
                  },
                ]
              : []),
            ...data.events,
            ...(t.final_date &&
            !data.events.some(
              (e: any) => e.description === "Transferência concluída",
            )
              ? [
                  {
                    created_at: t.final_date,
                    description: "Transferência concluída",
                  },
                ]
              : []),
          ]
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
            .map((e: any, i) => (
              <div className="event" key={i}>
                {e.description}
                <small>
                  {e.username || "Sistema"} · {date(e.created_at, true)}
                </small>
              </div>
            ))}
        </article>
      </section>
    </>
  );
}
const manages = (u?: User | null) =>
  u?.role === "admin" || u?.role === "leader";
const role = (u: User) =>
  u.role === "leader"
    ? "Líder"
    : u.role === "admin"
      ? "Administrador"
      : "Usuário";
function Dialog({
  form,
  close,
  users,
  act,
}: {
  form: any;
  close: () => void;
  users: User[];
  act: Action;
}) {
  const { kind, title, t, u, o, follow } = form,
    [busy, set] = state(false);
  const ref = useRef<HTMLDialogElement>(null);
  const [error, report] = state("");
  const [deactivating, ask] = state(false);
  const warning = kind === "dismiss" || deactivating;
  effect(() => {
    ref.current?.showModal();
  }, []);
  const [code] = state(() =>
    crypto
      .getRandomValues(new Uint32Array(1))[0]
      .toString(36)
      .padStart(6, "0")
      .slice(-6)
      .toUpperCase(),
  );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    report("");
    const fd = new FormData(e.currentTarget),
      body: any = Object.fromEntries(fd);
    let { url, method } = form;
    if (kind === "transfer") {
      body.participants = fd.getAll("participants");
      if (!body.participants.length)
        return report("Selecione ao menos um participante.");
      if (follow) body.previous = t.id;
      url = t && !follow ? "transfers/" + t.id : "transfers";
      method = t && !follow ? "PUT" : "POST";
    } else if (kind === "user" || kind === "profile") {
      if (!body.password) delete body.password;
      if (kind === "user") body.active = fd.has("active");
      url = kind === "profile" ? "me" : u ? "users/" + u.id : "users";
      method = u ? "PUT" : "POST";
      if (u?.active && !body.active && kind === "user" && !deactivating)
        return ask(true);
    } else if (kind === "obs") {
      method = o ? "PUT" : "POST";
      if (body.due.length === 16) body.due += ":00";
    }
    set(true);
    const res = await act(url, body, method, report);
    set(false);
    if (res) {
      close();
      if (kind === "transfer") go("transferencias/" + res.id);
      if (
        method === "DELETE" &&
        url.startsWith("transfers/") &&
        !url.includes("observations")
      )
        go("transferencias");
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => (busy ? e.preventDefault() : close())}
    >
      <form onSubmit={submit}>
        <div className="row">
          <h2 id="dialog-title">
            {deactivating ? "Desativar " + u.username + "?" : title}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Fechar"
            className="icon"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {warning && (
          <p role="status">
            {deactivating
              ? "O usuário perderá acesso e as sessões abertas serão encerradas."
              : "Esta notificação será removida da sua lista."}
          </p>
        )}
        <div className="dialog-fields" hidden={warning}>
          {kind === "dismiss" ? null : kind === "transfer" ? (
            <>
              <label>
                Cliente
                <input
                  required
                  name="name"
                  defaultValue={t?.name}
                  maxLength={100}
                />
              </label>
              <label>
                Vendedor responsável
                <input
                  name="seller"
                  maxLength={100}
                  defaultValue={t?.seller ?? ""}
                  placeholder="Nome do vendedor (opcional)"
                />
              </label>
              <label>
                Veículo
                <input
                  required
                  name="vehicle"
                  defaultValue={t?.vehicle}
                  maxLength={25}
                />
              </label>
              <div className="split">
                <label>
                  Placa
                  <input
                    required
                    name="plate"
                    defaultValue={t?.plate}
                    pattern="[a-zA-Z]{3}[0-9][a-zA-Z0-9][0-9]{2}"
                    placeholder="ABC1D23"
                  />
                </label>
                <label>
                  Código
                  <input
                    required
                    name="code"
                    defaultValue={follow ? code : t?.code || code}
                    maxLength={60}
                  />
                </label>
              </div>
              <b>Participantes</b>
              <div className="checks">
                {users
                  .filter((u) => u.active)
                  .map((u) => (
                    <label key={u.id}>
                      <input
                        type="checkbox"
                        name="participants"
                        value={u.id}
                        defaultChecked={t?.participants.some(
                          (p: User) => p.id === u.id,
                        )}
                      />
                      {u.username}
                    </label>
                  ))}
              </div>
              <small>Prazo automático de 20 dias corridos.</small>
            </>
          ) : kind === "obs" ? (
            <>
              <label>
                Título
                <input required name="title" defaultValue={o?.title} />
              </label>
              <label>
                Descrição
                <textarea
                  required
                  name="description"
                  defaultValue={o?.description}
                />
              </label>
              <label>
                Prazo
                <input
                  required
                  name="due"
                  type="datetime-local"
                  defaultValue={o?.term_date.slice(0, 16)}
                />
              </label>
            </>
          ) : kind === "confirm" ? (
            <label>
              Confirme sua senha para continuar
              <input required name="password" type="password" />
            </label>
          ) : (
            <>
              <label>
                Usuário
                <input required name="username" defaultValue={u?.username} />
              </label>
              {kind === "user" ? (
                <>
                  <label>
                    Perfil
                    <select name="role" defaultValue={u?.role}>
                      <option value="user">Usuário</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </label>
                  <label className="flex">
                    <input
                      type="checkbox"
                      name="active"
                      defaultChecked={u?.active ?? true}
                    />
                    Ativo
                  </label>
                </>
              ) : (
                <label>
                  Senha atual
                  <input required type="password" name="current" />
                </label>
              )}
              <label>
                {u ? "Nova senha (opcional)" : "Senha"}
                <input
                  name="password"
                  autoComplete="new-password"
                  required={!u}
                  type="password"
                  minLength={8}
                />
              </label>
            </>
          )}
        </div>
        {error && <Feedback message={error} />}
        <div className="dialog-actions">
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => {
              report("");
              deactivating ? ask(false) : close();
            }}
          >
            {deactivating ? "Voltar" : "Cancelar"}
          </button>
          <button disabled={busy}>
            {busy
              ? "Salvando…"
              : deactivating
                ? "Desativar"
                : kind === "dismiss"
                  ? "Remover"
                  : kind === "confirm"
                    ? "Confirmar"
                    : "Salvar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
function App() {
  const [me, login] = state<User | null | undefined>(),
    [path, route] = state(location.hash.slice(1) || "inicio"),
    [version, bump] = state(0),
    [menu, toggle] = state(""),
    [form, open] = state<any>(),
    [notice, tell] = state<{
      message: string;
      success: boolean;
      id: number;
    } | null>(null),
    [from, start] = state(""),
    [to, end] = state("");
  const [page, id] = path.split("/"),
    admin = manages(me),
    detail = page === "transferencias" && !!id,
    dash = page === "inicio",
    listing = ["transferencias", "minhas"].includes(page) && !detail;
  const title = detail
    ? "Detalhes da transferência"
    : nav.find((n) => n[0] === page)?.[1] || "Dashboard";
  const params = new URLSearchParams({
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const url = !me
    ? ""
    : detail
      ? "transfers/" + id
      : dash || listing
        ? (dash ? "dashboard" : "transfers") + "?" + params
        : "";
  const { data, error } = useLive(url, version, detail ? 4000 : 15000);
  const notes = useLive(me ? "notifications" : "", version, 8000),
    accounts = useLive(admin ? "users" : "", version, 60000);
  const users: User[] = accounts.data || [],
    all: any[] = notes.data || [],
    count = all.filter((n) => !n.is_viewed).length;
  effect(() => {
    api("me")
      .then(login)
      .catch(() => login(null));
    const change = () => {
      route(location.hash.slice(1) || "inicio");
      toggle("");
      open(null);
      start("");
      end("");
      window.scrollTo(0, 0);
    };
    const expired = () => {
      login(null);
      open(null);
      toggle("");
    };
    window.addEventListener("hashchange", change);
    window.addEventListener("expired", expired);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("expired", expired);
    };
  }, []);
  effect(() => {
    if (notice) {
      const timer = setTimeout(() => tell(null), notice.success ? 4500 : 8500);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const act: Action = async (url, body, method, onError) => {
    try {
      const res = await api(url, body, method);
      bump((n) => n + 1);
      if (url === "me")
        login((current) =>
          current ? { ...current, username: body.username.trim() } : current,
        );
      if (url === "logout") tell(null);
      if (
        !url.endsWith("/seen") &&
        !url.endsWith("/messages") &&
        url !== "logout" &&
        (!url.startsWith("notifications/") ||
          method === "DELETE" ||
          url === "notifications/read")
      ) {
        const message =
          url === "me"
            ? "Perfil atualizado."
            : url === "notifications/read"
              ? "Todas as notificações foram marcadas como lidas."
              : url.startsWith("notifications/")
                ? "Notificação removida."
                : url === "users"
                  ? "Usuário criado."
                  : url.startsWith("users/")
                    ? method === "DELETE"
                      ? "Usuário removido."
                      : body.active
                        ? "Usuário atualizado."
                        : "Usuário desativado."
                    : url === "transfers"
                      ? "Transferência criada."
                      : url.endsWith("/complete")
                        ? "Transferência concluída."
                        : url.endsWith("/resolve")
                          ? "Observação concluída."
                          : url.endsWith("/reopen")
                            ? "Observação reaberta."
                            : url.includes("/observations")
                              ? method === "DELETE"
                                ? "Observação arquivada."
                                : method === "PUT"
                                  ? "Observação atualizada."
                                  : "Observação adicionada."
                              : method === "DELETE"
                                ? "Transferência arquivada."
                                : "Transferência atualizada.";
        tell({ message, success: true, id: Date.now() });
      }
      return res;
    } catch (e: any) {
      if (onError) onError(failure(e));
      else if (!url.endsWith("/seen"))
        tell({ message: failure(e), success: false, id: Date.now() });
      return null;
    }
  };
  if (me === undefined) return <Empty error="Carregando…" />;
  if (!me)
    return (
      <Login
        done={(u) => {
          bump((n) => n + 1);
          login(u);
        }}
      />
    );
  async function logout() {
    if (await act("logout", {})) {
      login(null);
      go("inicio");
    }
  }
  const notifications = (short: boolean) => (
    <div className="notes">
      <div className="row">
        <h2>Notificações</h2>
        <button className="link" onClick={() => act("notifications/read", {})}>
          <CheckCheck /> Ler todas
        </button>
      </div>
      {!all.length && (
        <Empty
          error={
            notes.error || (!notes.data ? "Carregando…" : "Sem notificações")
          }
        />
      )}
      {all.slice(0, short ? 5 : undefined).map((n) => (
        <div className={"line " + (!n.is_viewed ? "unread" : "")} key={n.id}>
          <button
            className="plain"
            onClick={async () => {
              if (!n.is_viewed)
                await act("notifications/" + n.id + "/read", {});
              if (n.accessible) {
                toggle("");
                go("transferencias/" + n.transfer_id);
              }
            }}
          >
            {n.content}
            <small>
              {date(n.created_at, true)} {n.code && " · #" + n.code}
            </small>
          </button>
          {!n.is_viewed && (
            <button
              className="icon"
              title="Marcar como lida"
              onClick={() => act("notifications/" + n.id + "/read", {})}
            >
              <CheckCheck />
            </button>
          )}
          {!short && (
            <button
              className="icon"
              title="Remover"
              onClick={() =>
                open({
                  kind: "dismiss",
                  title: "Remover notificação?",
                  url: "notifications/" + n.id,
                  method: "DELETE",
                })
              }
            >
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {short && (
        <a href="#notificacoes" onClick={() => toggle("")}>
          Ver todas as notificações →
        </a>
      )}
    </div>
  );
  return (
    <>
      <aside className={menu === "side" ? "show" : ""}>
        <Brand />
        <nav>
          <small>MENU PRINCIPAL</small>
          {nav
            .filter(([k]) => k !== "usuarios" || admin)
            .map(([k, label, Icon]) => (
              <a
                key={k}
                className={page === k ? "selected" : ""}
                href={"#" + k}
                onClick={() => toggle("")}
              >
                <Icon />
                {label}
                {k === "notificacoes" && !!count && <em>{count}</em>}
              </a>
            ))}
        </nav>
        <div className="account">
          <Avatar u={me} />
          <div>
            <b>{me.username}</b>
            <small>{role(me)}</small>
          </div>
          <button className="icon" title="Sair" onClick={logout}>
            <LogOut />
          </button>
        </div>
      </aside>
      {menu && <div className="overlay" onClick={() => toggle("")} />}
      <main>
        <header>
          <button className="icon mobile" onClick={() => toggle("side")}>
            <Menu />
          </button>
          <span>Alencar Motors</span>
          <ChevronRight />
          <b>{title}</b>
          <button
            className="icon bell"
            title="Notificações"
            onClick={() => toggle(menu === "notes" ? "" : "notes")}
          >
            <Bell />
            {count > 0 && <em>{count}</em>}
          </button>
          <button
            className="plain flex"
            onClick={() => toggle(menu === "profile" ? "" : "profile")}
          >
            <Avatar u={me} />
            <span>{me.username}</span>
            <ChevronDown />
          </button>
          {menu === "notes" && (
            <div className="pop card">{notifications(true)}</div>
          )}
          {menu === "profile" && (
            <div className="pop card">
              <button
                className="plain"
                onClick={() => {
                  toggle("");
                  open({ title: "Meu perfil", kind: "profile", u: me });
                }}
              >
                Editar perfil
              </button>
              <button className="plain" onClick={logout}>
                Sair
              </button>
            </div>
          )}
        </header>
        <div className="content">
          {!detail && (
            <div className="row heading">
              <div>
                <h1>{title}</h1>
                <p>
                  {dash
                    ? "Visão geral da operação de transferências"
                    : listing
                      ? "Acompanhe processos, responsáveis e prazos"
                      : page === "usuarios"
                        ? "Gerencie contas e permissões"
                        : "Acompanhe as novidades da sua equipe"}
                </p>
              </div>
              {admin && (dash || listing) && (
                <button
                  onClick={() =>
                    open({ kind: "transfer", title: "Nova transferência" })
                  }
                >
                  <Plus /> Nova transferência
                </button>
              )}
              {admin && page === "usuarios" && (
                <button
                  onClick={() => open({ kind: "user", title: "Novo usuário" })}
                >
                  <Plus /> Novo usuário
                </button>
              )}
            </div>
          )}
          {(listing || (dash && admin)) && (
            <div className="dates">
              <CalendarDays /> Início entre{" "}
              <input
                aria-label="De"
                type="date"
                max={to}
                value={from}
                onChange={(e) => start(e.target.value)}
              />{" "}
              e{" "}
              <input
                aria-label="Até"
                type="date"
                min={from}
                value={to}
                onChange={(e) => end(e.target.value)}
              />
              {(from || to) && (
                <button
                  className="icon"
                  onClick={() => {
                    start("");
                    end("");
                  }}
                >
                  <X />
                </button>
              )}
            </div>
          )}
          {url && !data ? (
            <Empty error={error || "Carregando…"} />
          ) : dash ? (
            <Dashboard data={data} />
          ) : listing ? (
            <Listing
              key={page}
              rows={
                page === "minhas"
                  ? data.rows.filter((t: Transfer) =>
                      t.participants.some((u) => u.id === me.id),
                    )
                  : data.rows
              }
            />
          ) : detail ? (
            <Detail key={id} data={data} me={me} act={act} open={open} />
          ) : page === "notificacoes" ? (
            <article className="card">{notifications(false)}</article>
          ) : admin && page === "usuarios" ? (
            <article className="card">
              {accounts.error && <Empty error={accounts.error} />}
              {users.map((u) => (
                <div className="line" key={u.id}>
                  <Avatar u={u} />
                  <b>{u.username}</b>
                  <span>{role(u)}</span>
                  <small>{u.active ? "Ativo" : "Inativo"}</small>
                  {u.role !== "leader" && (
                    <div className="flex">
                      <button
                        className="ghost"
                        onClick={() =>
                          open({ title: "Editar usuário", kind: "user", u })
                        }
                      >
                        <Pencil /> Editar
                      </button>
                      {me.role === "leader" && u.id !== me.id && (
                        <button
                          className="ghost danger"
                          aria-label={"Remover " + u.username}
                          onClick={() =>
                            open({
                              kind: "confirm",
                              title:
                                "Remover " +
                                u.username +
                                "? O acesso será encerrado e o histórico será mantido.",
                              method: "DELETE",
                              url: "users/" + u.id,
                            })
                          }
                        >
                          <Trash2 /> Remover
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </article>
          ) : (
            <Empty error="Página indisponível" />
          )}
        </div>
      </main>
      {form && (
        <Dialog form={form} close={() => open(null)} users={users} act={act} />
      )}
      {notice && (
        <Feedback
          key={notice.id}
          message={notice.message}
          success={notice.success}
          dismiss={() => tell(null)}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
