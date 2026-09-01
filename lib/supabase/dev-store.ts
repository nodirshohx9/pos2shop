import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

/**
 * A minimal in-memory, in-process stand-in for the Supabase query builder —
 * NOT a real database. Used ONLY in development when NEXT_PUBLIC_SUPABASE_URL
 * / SUPABASE_SERVICE_ROLE_KEY still hold the placeholder values from
 * .env.example (see isPlaceholderSupabaseConfig() in ./admin.ts).
 *
 * Why this exists: without it, every `db.from(...)` call in the Telegram bot
 * (getSession, getLanguage, channel connect, product creation, ...) would
 * try to actually reach "https://placeholder.supabase.co", which fails only
 * after a slow DNS/connect timeout (~7s observed) — and because most call
 * sites don't check the returned `error`, that failure was silently
 * swallowed, so writes (like saving conversation state) looked like they
 * succeeded but never persisted. That combination is what made both the
 * "7 second database calls" and the "/skip loses the conversation" bugs
 * happen — the composer's `setSession()` call was quietly failing.
 *
 * This store implements just the subset of the query-builder API this
 * codebase actually uses (see the grep-audited method list below) with
 * real in-memory semantics (including PostgREST's foreign-table embeds,
 * e.g. `.select("*, shops(name)")`), so the ENTIRE bot — sessions, channel
 * connect, product creation, publishing — works instantly and correctly
 * with zero real database configured. It is process-local and non-durable
 * (a dev server restart clears it) — exactly like "local development
 * storage" is expected to behave. Production always requires real
 * Supabase; see isPlaceholderSupabaseConfig()'s production behavior.
 */

type Row = Record<string, unknown>;

function singularize(name: string): string {
  if (name.endsWith("ies")) return name.slice(0, -3) + "y";
  if (name.endsWith("ses")) return name.slice(0, -2);
  if (name.endsWith("s")) return name.slice(0, -1);
  return name;
}

class DevTable {
  rows: Row[] = [];
}

class DevQueryBuilder {
  private filters: { col: string; op: "eq" | "neq" | "in" | "not_eq"; val: unknown }[] = [];
  private embeds: string[] = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitN: number | null = null;
  private mode: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private payload: Row | Row[] | null = null;
  private upsertConflict = "id";

  constructor(private store: DevStore, private table: DevTable, private tableName: string) {}

  select(cols = "*") {
    for (const m of cols.matchAll(/(\w+)(?:!\w+)?\s*\(/g)) this.embeds.push(m[1]);
    return this;
  }
  insert(payload: Row | Row[]) {
    this.mode = "insert";
    this.payload = payload;
    return this;
  }
  update(payload: Row) {
    this.mode = "update";
    this.payload = payload;
    return this;
  }
  upsert(payload: Row | Row[], opts?: { onConflict?: string }) {
    this.mode = "upsert";
    this.payload = payload;
    this.upsertConflict = opts?.onConflict ?? "id";
    return this;
  }
  delete() {
    this.mode = "delete";
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push({ col, op: "eq", val });
    return this;
  }
  neq(col: string, val: unknown) {
    this.filters.push({ col, op: "neq", val });
    return this;
  }
  in(col: string, vals: unknown[]) {
    this.filters.push({ col, op: "in", val: vals });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderCol = col;
    this.orderAsc = opts?.ascending ?? true;
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  // No-ops accepted so call sites using them don't crash — this store
  // doesn't need real RLS/query-planning behavior.
  match(cols: Row) {
    for (const [col, val] of Object.entries(cols)) this.filters.push({ col, op: "eq", val });
    return this;
  }

  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      if (f.op === "eq") return row[f.col] === f.val;
      if (f.op === "neq") return row[f.col] !== f.val;
      if (f.op === "in") return (f.val as unknown[]).includes(row[f.col]);
      return true;
    });
  }

  private embedRow(row: Row): Row {
    const out = { ...row };
    for (const embedName of this.embeds) {
      const childTable = this.store.getTable(embedName);
      const singular = singularize(embedName);
      const fk = `${singular}_id`;
      if (fk in row) {
        out[embedName] = childTable.rows.find((r) => r.id === row[fk]) ?? null;
        continue;
      }
      const backFk = `${singularize(this.tableName)}_id`;
      out[embedName] = childTable.rows.filter((r) => r[backFk] === row.id);
    }
    return out;
  }

  private run(): { data: Row[] | null; error: null } {
    if (this.mode === "delete") {
      const removed = this.table.rows.filter((r) => this.matches(r));
      this.table.rows = this.table.rows.filter((r) => !this.matches(r));
      return { data: removed, error: null };
    }

    if (this.mode === "select") {
      let rows = this.table.rows.filter((r) => this.matches(r));
      if (this.orderCol) {
        const col = this.orderCol;
        rows = [...rows].sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return this.orderAsc ? cmp : -cmp;
        });
      }
      if (this.limitN != null) rows = rows.slice(0, this.limitN);
      return { data: rows.map((r) => this.embedRow(r)), error: null };
    }

    if (this.mode === "insert") {
      const payloads = Array.isArray(this.payload) ? this.payload : [this.payload as Row];
      const inserted = payloads.map((p) => {
        const row: Row = { id: randomUUID(), created_at: new Date().toISOString(), ...p };
        this.table.rows.push(row);
        return row;
      });
      return { data: inserted.map((r) => this.embedRow(r)), error: null };
    }

    if (this.mode === "update") {
      const rows = this.table.rows.filter((r) => this.matches(r));
      rows.forEach((r) => Object.assign(r, this.payload));
      return { data: rows.map((r) => this.embedRow(r)), error: null };
    }

    // upsert
    const payloads = Array.isArray(this.payload) ? this.payload : [this.payload as Row];
    const results: Row[] = [];
    for (const p of payloads) {
      const existing = this.table.rows.find((r) => r[this.upsertConflict] === p[this.upsertConflict]);
      if (existing) {
        Object.assign(existing, p);
        results.push(existing);
      } else {
        const row: Row = { id: randomUUID(), created_at: new Date().toISOString(), ...p };
        this.table.rows.push(row);
        results.push(row);
      }
    }
    return { data: results.map((r) => this.embedRow(r)), error: null };
  }

  // Makes `await builder` work for call sites that don't chain .single().
  then<TResult1 = { data: Row[] | null; error: null }, TResult2 = never>(
    onfulfilled?: ((value: { data: Row[] | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  async single() {
    const { data } = this.run();
    if (!data || data.length !== 1) {
      return { data: null, error: { message: `dev-store: expected exactly 1 row in "${this.tableName}", got ${data?.length ?? 0}` } };
    }
    return { data: data[0], error: null };
  }

  async maybeSingle() {
    const { data } = this.run();
    return { data: data?.[0] ?? null, error: null };
  }
}

class DevStore {
  private tables = new Map<string, DevTable>();

  getTable(name: string): DevTable {
    if (!this.tables.has(name)) this.tables.set(name, new DevTable());
    return this.tables.get(name)!;
  }

  from(name: string) {
    return new DevQueryBuilder(this, this.getTable(name), name);
  }
}

declare global {
  var __post2shopDevStore: DevStore | undefined;
}

/**
 * Returns the single process-wide dev store, surviving Next.js dev-mode
 * hot-reloads of this module (which would otherwise reset it on every file
 * save, wiping the seller's in-progress conversation).
 */
export function createDevStoreClient(): SupabaseClient {
  if (!globalThis.__post2shopDevStore) {
    globalThis.__post2shopDevStore = new DevStore();
    console.warn(
      "[supabase] Using the in-memory DEVELOPMENT data store (real Supabase credentials are placeholders). " +
        "Data is NOT persisted and resets when the server restarts. Configure real Supabase credentials for anything durable."
    );
  }
  return globalThis.__post2shopDevStore as unknown as SupabaseClient;
}
