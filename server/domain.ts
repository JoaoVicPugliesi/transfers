export const day = 86400000;
export function timing(
  t: {
    initial_date: string;
    term_date: string;
    final_date: string | null;
    status: string;
  },
  now: number,
) {
  const end = Date.parse(t.term_date),
    final = t.final_date ? Date.parse(t.final_date) : null;
  const done = final !== null || t.status === "concluded";
  return {
    status: done ? "concluded" : now >= end ? "delayed" : "pending",
    remaining: done ? null : end - now,
    duration: final === null ? null : final - Date.parse(t.initial_date),
    late: Math.max(0, (final ?? now) - end),
  };
}
export function dashboard(rows: any[], today: string) {
  const completed = rows.filter((t) => t.duration != null);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(today.slice(0, 7) + "-01T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() - 5 + i);
    const month = d.toISOString().slice(0, 7);
    return {
      month,
      created: rows.filter((t) => t.initial_date.startsWith(month)).length,
      completed: completed.filter((t) => t.final_date.startsWith(month)).length,
    };
  });
  const count = (s: string) => rows.filter((t) => t.status === s).length;
  return {
    months,
    total: rows.length,
    active: rows.length - count("concluded"),
    pending: count("pending"),
    delayed: count("delayed"),
    completed: count("concluded"),
    soon: rows.filter((t) => t.status === "pending" && t.remaining <= 3 * day)
      .length,
    average: completed.length
      ? completed.reduce((a, t) => a + t.duration, 0) / completed.length
      : null,
  };
}
