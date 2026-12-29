import { createClient } from "@supabase/supabase-js";
import { create } from "zustand";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  api = process.env.NEXT_PUBLIC_API_URL;
const valid = (v?: string) =>
  !!v &&
  z.url().safeParse(v).success &&
  /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(v);
export const auth =
  url && key && valid(url) && valid(api) && !key.startsWith("sb_secret_")
    ? createClient(url, key).auth
    : null;
export type Line = {
  service: string;
  quantity: number;
  price: string;
  features: string;
};
export type Row = {
  id: string;
  name?: string;
  status?: string;
  reference?: string;
  created_at: string;
  items?: Line[];
  files?: Row[];
  history?: Row[];
  client_notes?: Row[];
  [key: string]: unknown;
};
export type Profile = {
  user: { id: string; name: string; email: string; role: string };
  modules: string[];
  settings: {
    theme: string;
    alerts: boolean;
    business: string;
    timezone: string;
    currency: string;
  };
  options: Record<string, Record<string, string[]>>;
};
export type Data = Record<string, Row[]>;
export type Editor = {
  kind: string;
  record?: Row;
  initial?: Record<string, unknown>;
};
type Controls = {
  edit?: Editor;
  show?: { kind: string; id: string };
  search: boolean;
  patch: (p: Partial<Controls>) => void;
};
export const useUI = create<Controls>((set) => ({
  search: false,
  patch: (p) => set(p),
}));
async function call(path: string, method = "GET", body?: unknown) {
  const token = (await auth?.getSession())?.data.session?.access_token;
  if (!token) throw Error("Sign in again");
  const form = body instanceof FormData;
  const r = await fetch(api + "/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      ...(form || !body ? {} : { "Content-Type": "application/json" }),
    },
    body: form ? body : JSON.stringify(body),
    cache: "no-store",
  });
  if (!r.ok) {
    const data = await r.json().catch(() => null);
    throw Error(data?.detail || "Unable to complete request");
  }
  return r;
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  return (await call(path, method, body)).json();
}
export async function openFile(path: string) {
  try {
    const blob = await (await call(path)).blob();
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.target = "_blank";
    link.rel = "noopener";
    link.href = href;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 120000);
  } catch {
    toast.error("File unavailable");
  }
}
export function useData<T>(path: string) {
  return useQuery<T>({
    queryKey: [path],
    queryFn: () => request<T>(path),
    enabled: !!path,
  });
}
const relatedQueries: Record<string, string[]> = {
  orders: ["clients", "payments"],
  invoices: ["orders"],
  payments: ["orders", "invoices", "clients"],
  tasks: ["projects"],
  inquiries: ["clients", "leads"],
  leads: ["inquiries", "clients"],
  demos: ["portfolio"],
};

export function useSave() {
  const q = useQueryClient();
  return async (path: string, method = "POST", data?: unknown) => {
    try {
      const result = await request<Row>(path, method, data);
      const kind = path.split("/")[0];
      const affected = new Set([kind, ...(relatedQueries[kind] ?? [])]);
      if (kind !== "me" && kind !== "notifications") {
        affected.add("activity");
        affected.add("overview");
        affected.add("notifications");
      }
      await q.invalidateQueries({
        predicate: ({ queryKey }) =>
          affected.has(String(queryKey[0]).split(/[/?]/)[0]),
      });
      toast.success("Saved");
      return result;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
      return null;
    }
  };
}
export const label = (s: string) =>
  s
    .replace(/_id$/, "")
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
export const title = (r?: Row) =>
  String(
    r?.reference || r?.name || r?.title || r?.transaction_ref || r?.id || "—",
  );
export const money = (x: unknown, c = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: c }).format(
    Number(x),
  );
export const iso = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
export const links: Record<string, string> = {
  client_id: "clients",
  project_id: "projects",
  order_id: "orders",
  lead_id: "leads",
  inquiry_id: "inquiries",
  demo_id: "demos",
  invoice_id: "invoices",
};
export function value(r: Row, k: string, data: Data) {
  if (k === "service" && r.items)
    return r.items.map((i) => i.service).join(", ");
  if (k === "client_id" && r.order_id && !r.client_id)
    return title(
      data.clients?.find(
        (x) =>
          x.id === data.orders?.find((o) => o.id === r.order_id)?.client_id,
      ),
    );
  const v = r[k];
  if (v == null) return "—";
  if (links[k]) return title(data[links[k]]?.find((x) => x.id === v));
  if (k === "created_at" || k === "updated_at")
    return new Date(String(v)).toLocaleDateString();
  if (
    [
      "total",
      "paid",
      "balance",
      "amount",
      "discount",
      "estimated_value",
    ].includes(k)
  )
    return money(v, String(r.currency));
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}
export function csv(name: string, records: string[][]) {
  const text = records
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            (/^[=+@\-\t\r]/.test(v) ? "'" : "") +
            v.replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.download = name + ".csv";
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
