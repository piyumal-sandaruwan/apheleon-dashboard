import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Textarea } from "@/ui/textarea";
import { Card } from "@/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/ui/dialog";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/ui/sheet";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/ui/tabs";
import {
  auth,
  useUI,
  useData,
  useSave,
  label,
  title,
  value,
  links,
  iso,
  openFile,
  type Data,
  type Profile,
  type Editor,
  type Line,
  type Row,
} from "@/lib/api";
import { fields, singular, canWrite } from "@/lib/modules";
import type { Context } from "./records";
const blank = () => ({ service: "", quantity: 1, price: "", features: "" });
const dates = [
  "follow_up",
  "deadline",
  "due_date",
  "expires",
  "payment_date",
  "expense_date",
  "order_date",
];
const amounts = [
  "amount",
  "discount",
  "estimated_value",
  "advance",
  "position",
];
export function EditorForm({
  kind: k,
  record: r,
  initial,
  p,
  data,
}: Editor & { p: Profile; data: Data }) {
  const {
    register,
    handleSubmit,
    control,
    formState: { isSubmitting },
  } = useForm<Record<string, string>>();
  const patch = useUI((s) => s.patch),
    save = useSave(),
    close = () => patch({ edit: undefined });
  const [items, lines] = useState<Line[]>(
    r?.items?.map(({ service, quantity, price, features }) => ({
      service,
      quantity,
      price,
      features,
    })) || [blank()],
  );
  const keys = fields[k]
    .split(" ")
    .filter(
      (a) =>
        !(r && a === "advance") &&
        !(
          k === "orders" &&
          r &&
          (a === "client_id" ||
            a === "inquiry_id" ||
            (r.locked && ["currency", "discount", "order_date"].includes(a)))
        ),
    );
  const order =
    useWatch({ control, name: "order_id" }) || initial?.order_id || r?.order_id;
  const client =
    useWatch({ control, name: "client_id" }) ||
    initial?.client_id ||
    r?.client_id;
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="editor">
        <DialogHeader>
          <DialogTitle>
            {r ? "Edit" : "New"} {singular[k]}
          </DialogTitle>
          <DialogDescription>
            {k === "invoices"
              ? "Issue a single invoice using the order’s current line items and currency."
              : k === "payments"
                ? "Payments use the order currency. Use a unique transaction reference."
                : k === "orders"
                  ? "Payments and invoicing lock the customer and prices."
                  : "Enter the record details below."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="fields"
          onSubmit={handleSubmit(async (values) => {
            const body: Record<string, unknown> = {};
            for (const name of keys) {
              const v = values[name];
              if (name === "milestone") {
                body[name] = Boolean(v);
                continue;
              }
              if (!v && amounts.includes(name)) continue;
              if (!v && !r) continue;
              if (name === "email" && v && !z.email().safeParse(v).success) {
                toast.error("Enter a valid email");
                return;
              }
              body[name] = v || null;
            }
            if (k === "orders" && !r?.locked) body.items = items;
            const result = await save(
              k + (r ? "/" + r.id : ""),
              r ? "PATCH" : "POST",
              body,
            );
            if (result) close();
          })}
        >
          {keys.map((a) => {
            const def = String(
              r?.[a] ??
                initial?.[a] ??
                (a === "currency"
                  ? p.settings.currency
                  : ["payment_date", "order_date", "expense_date"].includes(a)
                    ? iso()
                    : amounts.includes(a) && a !== "amount"
                      ? "0"
                      : ""),
            );
            const opts = p.options[k]?.[a],
              target = links[a];
            const required =
              [
                "name",
                "message",
                "service",
                "slug",
                "amount",
                "method",
                "transaction_ref",
                "project_id",
              ].includes(a) ||
              (k === "inquiries" && a === "email") ||
              (a === "client_id" && ["orders", "projects"].includes(k)) ||
              (a === "order_id" && ["payments", "invoices"].includes(k));
            const long = [
              "requirements",
              "message",
              "features",
              "notes",
              "description",
            ].includes(a);
            return (
              <label key={a} className={long ? "wide" : ""}>
                {label(a)}
                {required ? " *" : ""}
                {target ? (
                  <select
                    defaultValue={def}
                    {...register(a)}
                    required={required}
                  >
                    <option value="">Select {label(a).toLowerCase()}</option>
                    {data[target]
                      ?.filter((x) =>
                        a === "invoice_id" && order
                          ? x.order_id === order
                          : a === "order_id" && client
                            ? x.client_id === client
                            : true,
                      )
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {title(x)} {x.currency ? String(x.currency) : ""}
                        </option>
                      ))}
                  </select>
                ) : opts ? (
                  <select defaultValue={def || opts[0]} {...register(a)}>
                    {opts.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : long ? (
                  <Textarea
                    defaultValue={def}
                    required={required}
                    {...register(a)}
                  />
                ) : a === "milestone" ? (
                  <input
                    type="checkbox"
                    defaultChecked={Boolean(r?.[a])}
                    {...register(a)}
                  />
                ) : (
                  <Input
                    defaultValue={def}
                    type={
                      dates.includes(a)
                        ? "date"
                        : amounts.includes(a)
                          ? "number"
                          : a.endsWith("url")
                            ? "url"
                            : a === "email"
                              ? "email"
                              : "text"
                    }
                    required={required}
                    step={a === "position" ? 1 : 0.01}
                    min={0}
                    {...register(a)}
                  />
                )}
              </label>
            );
          })}
          {k === "orders" && !r?.locked && (
            <div className="wide stack">
              <h3>Services & pricing</h3>
              {items.map((item, i) => (
                <div className="lineitem" key={i}>
                  {(["service", "quantity", "price", "features"] as const).map(
                    (key) => (
                      <label key={key}>
                        {label(key)}
                        <Input
                          value={item[key]}
                          required={key !== "features"}
                          type={
                            ["quantity", "price"].includes(key)
                              ? "number"
                              : "text"
                          }
                          min={key === "quantity" ? 1 : 0}
                          step={key === "price" ? 0.01 : 1}
                          onChange={(e) =>
                            lines(
                              items.map((v, n) =>
                                i === n
                                  ? {
                                      ...v,
                                      [key]:
                                        key === "quantity"
                                          ? Number(e.target.value)
                                          : e.target.value,
                                    }
                                  : v,
                              ),
                            )
                          }
                        />
                      </label>
                    ),
                  )}
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => lines(items.filter((_, n) => i !== n))}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <Button
                variant="outline"
                type="button"
                onClick={() => lines([...items, blank()])}
              >
                Add service
              </Button>
            </div>
          )}
          <div className="wide tools justify-end">
            <Button variant="outline" type="button" onClick={close}>
              Cancel
            </Button>
            <Button disabled={isSubmitting}>
              {isSubmitting
                ? "Saving…"
                : k === "invoices"
                  ? "Issue invoice"
                  : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function Detail({
  kind: k,
  id,
  p,
  data,
  open,
  drawer = false,
}: Context & { id: string; drawer?: boolean }) {
  const query = useData<Row>(k + "/" + id),
    r = query.data,
    patch = useUI((s) => s.patch),
    save = useSave(),
    router = useRouter();
  const [busy, spin] = useState(false);
  const close = () =>
    drawer ? patch({ show: undefined }) : router.push("/" + k);
  const write = canWrite(p.user.role, k);
  const create = (kind: string, initial: Record<string, unknown>) =>
    patch({ edit: { kind, initial } });
  async function action(a: string) {
    if (
      !confirm(
        label(a === "clients" || a === "leads" ? "convert to " + a : a) + "?",
      )
    )
      return;
    spin(true);
    const result = await save(k + "/" + id + "/actions/" + a);
    spin(false);
    if (result) {
      if (a === "archive") close();
      if (["clients", "leads"].includes(a)) open(a, result.id);
    }
  }
  const orderId = k === "orders" ? id : r?.order_id;
  const related = (key: string) =>
    data[key]?.filter((x) =>
      k === "clients"
        ? x.client_id === id ||
          (key === "payments" &&
            data.orders.some((o) => o.id === x.order_id && o.client_id === id))
        : k === "projects"
          ? x.project_id === id
          : x.order_id === orderId,
    ) || [];
  const tabs = (
    k === "clients"
      ? ["orders", "projects", "payments", "invoices"]
      : k === "orders"
        ? ["payments", "projects", "invoices"]
        : k === "projects"
          ? ["tasks"]
          : []
  ).filter((a) => p.modules.includes(a));
  const fileable = [
    "clients",
    "orders",
    "projects",
    "demos",
    "portfolio",
    "services",
  ].includes(k);
  const content = !r ? (
    <p>{query.isError ? query.error.message : "Loading…"}</p>
  ) : (
    <div className="stack">
      {!drawer && (
        <>
          <button className="textlink" onClick={close}>
            ← {label(k)}
          </button>
          <h1>{title(r)}</h1>
        </>
      )}
      <div className="tools">
        {write && !["payments", "invoices"].includes(k) && (
          <Button onClick={() => patch({ edit: { kind: k, record: r } })}>
            Edit
          </Button>
        )}
        {typeof r.email === "string" && <a href={"mailto:" + r.email}>Email</a>}
        {typeof r.phone === "string" && <a href={"tel:" + r.phone}>Call</a>}
        {["inquiries", "leads"].includes(k) && !r.client_id && (
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => action("clients")}
            >
              Convert to client
            </Button>
            {k === "inquiries" && !r.lead_id && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => action("leads")}
              >
                Convert to lead
              </Button>
            )}
          </>
        )}
        {(k === "clients" || (k === "inquiries" && !!r.client_id)) && (
          <Button
            onClick={() =>
              create("orders", {
                client_id: k === "clients" ? id : r.client_id,
                inquiry_id: k === "inquiries" ? id : undefined,
              })
            }
          >
            Create order
          </Button>
        )}
        {k === "orders" && (
          <>
            {!related("projects").length && (
              <Button
                onClick={() =>
                  create("projects", {
                    client_id: r.client_id,
                    order_id: id,
                    name: r.items?.[0]?.service,
                  })
                }
              >
                Create project
              </Button>
            )}
            {!related("invoices").length && (
              <Button
                onClick={() =>
                  create("invoices", {
                    order_id: id,
                    due_date:
                      String(r.deadline || "") >= iso()
                        ? r.deadline
                        : undefined,
                  })
                }
              >
                Generate invoice
              </Button>
            )}
          </>
        )}
        {["orders", "invoices"].includes(k) && (
          <Button
            onClick={() =>
              create("payments", {
                order_id: orderId,
                invoice_id: k === "invoices" ? id : related("invoices")[0]?.id,
              })
            }
          >
            Record payment
          </Button>
        )}
        {k === "invoices" && (
          <Button onClick={() => openFile("invoices/" + id + "/pdf")}>
            Print / PDF
          </Button>
        )}
        {k === "projects" && (
          <Button onClick={() => create("tasks", { project_id: id })}>
            Add task
          </Button>
        )}
        {typeof r.url === "string" && (
          <>
            <a href={r.url} target="_blank" rel="noreferrer">
              Preview ↗
            </a>
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(String(r.url))
                  .then(() => toast.success("URL copied"))
                  .catch(() => toast.error("Clipboard unavailable"))
              }
            >
              Copy URL
            </button>
          </>
        )}
        {"published" in r && (
          <Button
            disabled={busy}
            onClick={() => action(r.published ? "unpublish" : "publish")}
          >
            {r.published ? "Unpublish" : "Publish"}
          </Button>
        )}
        {write &&
          k !== "orders" &&
          !["payments", "invoices", "expenses"].includes(k) && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => action("archive")}
            >
              Archive
            </Button>
          )}
      </div>
      <Tabs defaultValue="overview">
        <TabsList className="flex-wrap h-auto! max-w-full">
          {[
            "overview",
            ...tabs,
            "notes",
            ...(fileable ? ["files"] : []),
            ...(r.history ? ["activity"] : []),
          ].map((a) => (
            <TabsTrigger key={a} value={a}>
              {label(a)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview">
          <Card>
            <dl>
              {Object.entries(r)
                .filter(
                  ([a, v]) =>
                    ![
                      "id",
                      "archived",
                      "notes",
                      "locked",
                      "updated_at",
                    ].includes(a) &&
                    v != null &&
                    typeof v !== "object",
                )
                .map(([a, v]) => (
                  <div key={a}>
                    <dt>{label(a)}</dt>
                    <dd>
                      {links[a] && data[links[a]] ? (
                        <button
                          className="textlink"
                          onClick={() => open(links[a], String(v))}
                        >
                          {value(r, a, data)}
                        </button>
                      ) : a.endsWith("url") ? (
                        <a href={String(v)} target="_blank" rel="noreferrer">
                          {String(v)}
                        </a>
                      ) : (
                        value(r, a, data)
                      )}
                    </dd>
                  </div>
                ))}
            </dl>
            {r.client_id && data.clients ? (
              <p>
                {
                  data.clients.find((x) => x.id === r.client_id)
                    ?.email as string
                }
              </p>
            ) : null}
            {r.items?.map((x, i) => (
              <div key={i} className="item">
                {x.service} · {x.quantity} × {x.price}
                <p>{x.features}</p>
              </div>
            ))}
          </Card>
        </TabsContent>
        {tabs.map((a) => (
          <TabsContent value={a} key={a}>
            {!related(a).length ? (
              <p>No related {a}.</p>
            ) : (
              related(a).map((x) => (
                <button
                  className="item"
                  key={x.id}
                  onClick={() => open(a, x.id)}
                >
                  {title(x)} ·{" "}
                  {String(x.status || x.payment_status || x.amount || "")} ↗
                </button>
              ))
            )}
          </TabsContent>
        ))}
        <TabsContent value="activity">
          {r.history?.map((x) => (
            <div className="item" key={x.id}>
              {String(x.action)} · {new Date(x.created_at).toLocaleString()}
            </div>
          ))}
        </TabsContent>
        <TabsContent value="notes">
          <p>{String(r.notes || "No internal notes.")}</p>
          {k === "clients" && (
            <>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  if (
                    await save("clients/" + id + "/notes", "POST", {
                      body: new FormData(f).get("body"),
                    })
                  )
                    f.reset();
                }}
              >
                <Textarea required name="body" />
                <Button>Add note</Button>
              </form>
              {r.client_notes?.map((x) => (
                <p key={x.id}>{String(x.body)}</p>
              ))}
            </>
          )}
        </TabsContent>
        <TabsContent value="files">
          {write && (
            <label>
              Upload image · JPG, PNG or WebP, up to 5 MB
              <Input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const b = new FormData();
                    b.set("file", f);
                    void save(k + "/" + id + "/files", "POST", b);
                  }
                }}
              />
            </label>
          )}
          {r.files?.map((x) => (
            <button
              className="item"
              key={x.id}
              onClick={() => openFile("files/" + x.id + "/content")}
            >
              {x.name} ↗
            </button>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
  return drawer ? (
    <Sheet open onOpenChange={(v) => !v && close()}>
      <SheetContent className="drawer">
        <SheetTitle>{title(r)}</SheetTitle>
        <SheetDescription>{label(k)} / Details</SheetDescription>
        {content}
      </SheetContent>
    </Sheet>
  ) : (
    content
  );
}
export function Preferences({
  p,
  choose,
}: {
  p: Profile;
  choose: (v: string) => void;
}) {
  const save = useSave();
  return (
    <>
      <h1>Settings</h1>
      <form
        className="settings"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const body = { ...Object.fromEntries(f), alerts: f.has("alerts") };
          if (await save("me", "PUT", body)) choose(String(f.get("theme")));
        }}
      >
        <Card>
          <h3>My profile</h3>
          <p>
            {p.user.email} · {p.user.role}
          </p>
          <label>
            Name
            <Input required name="name" defaultValue={p.user.name} />
          </label>
        </Card>
        <Card>
          <h3>Business information</h3>
          <label>
            Business name
            <Input
              required
              name="business"
              defaultValue={p.settings.business}
            />
          </label>
          <label>
            Timezone
            <Input
              name="timezone"
              required
              defaultValue={p.settings.timezone}
            />
          </label>
        </Card>
        <Card>
          <h3>Appearance & currency</h3>
          <label>
            Theme
            <select name="theme" defaultValue={p.settings.theme}>
              <option>Dark</option>
              <option>Light</option>
            </select>
          </label>
          <label>
            Default currency
            <select name="currency" defaultValue={p.settings.currency}>
              <option>USD</option>
              <option>LKR</option>
            </select>
          </label>
        </Card>
        <Card>
          <h3>Notifications</h3>
          <label>
            <input
              type="checkbox"
              name="alerts"
              defaultChecked={p.settings.alerts}
            />{" "}
            Refresh notifications every minute
          </label>
          <h3>Security</h3>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              const result = await auth?.resetPasswordForEmail(p.user.email, {
                redirectTo: location.origin + "/reset",
              });
              if (result?.error) toast.error(result.error.message);
              else toast.success("Check your inbox for reset instructions");
            }}
          >
            Request password reset
          </Button>
        </Card>
        <Button>Save preferences</Button>
      </form>
    </>
  );
}
