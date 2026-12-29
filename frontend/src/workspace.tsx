"use client";
import { useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { MotionConfig, motion } from "motion/react";
import { Toaster, toast } from "sonner";
import {
  Eye,
  EyeOff,
  ArrowUpRight,
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  LogOut,
  ChevronsUpDown,
  Settings,
  ChevronRight,
  LoaderCircle,
} from "lucide-react";
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/ui/dropdown-menu";
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandItem,
  CommandGroup,
  CommandEmpty,
} from "@/ui/command";
import { Button } from "@/ui/button";
import { Avatar, AvatarFallback } from "@/ui/avatar";
import { Input } from "@/ui/input";
import { Skeleton } from "@/ui/skeleton";
import {
  auth,
  useUI,
  request,
  useData,
  label,
  title,
  type Row,
  type Data,
  type Profile,
} from "@/lib/api";
import { canWrite, groups, icons, singular } from "@/lib/modules";
import Overview from "./overview";
import Records from "./records";
import { EditorForm, Detail, Preferences } from "./forms";
const brand = <Image src="/logo.svg" alt="" width={40} height={36} priority />;
function Login({ reset = false, done }: { reset?: boolean; done: () => void }) {
  const [mode, set] = useState(reset ? "reset" : "login"),
    [visible, toggle] = useState(false),
    [busy, spin] = useState(false),
    [msg, say] = useState("");
  const configured = !!auth;
  return (
    <main className="login">
      <aside className="art">
        <div className="brand">{brand} Apheleon OS</div>
        <svg viewBox="-300 -300 600 600" aria-hidden="true">
          <g fill="none">
            {Array.from({ length: 40 }, (_, i) => (
              <ellipse
                key={i}
                rx={214 - i * 1.9}
                ry={74 + i * 1.65}
                transform={"rotate(" + (-28 + i * 3) + ")"}
                stroke={i % 7 ? "#646b5a" : "#c0ff6b"}
                strokeWidth={i % 7 ? 0.65 : 1}
              />
            ))}
            <circle r="248" stroke="#777" strokeDasharray="1 6" />
            <ellipse
              rx="287"
              ry="104"
              stroke="#c0ff6b"
              transform="rotate(-28)"
            />
            <circle cx="250" cy="-137" r="5" fill="#c0ff6b" />
          </g>
          <image href="/logo.svg" x="-48" y="-44" width="96" height="88" />
        </svg>
        <div className="tech flex justify-between">
          <span>APHELEON / WORKSPACE</span>
          <span>01 — OS</span>
        </div>
      </aside>
      <section>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!auth) return;
            spin(true);
            say("");
            const f = new FormData(e.currentTarget);
            const email = String(f.get("email")),
              password = String(f.get("password"));
            try {
              const { error } =
                mode === "forgot"
                  ? await auth.resetPasswordForEmail(email, {
                      redirectTo: location.origin + "/reset",
                    })
                  : mode === "reset"
                    ? await auth.updateUser({ password })
                    : await auth.signInWithPassword({ email, password });
              if (error) say(error.message);
              else if (mode === "forgot")
                say(
                  "If your account exists, check your inbox for a reset link.",
                );
              else done();
            } catch {
              say("Unable to connect. Try again.");
            } finally {
              spin(false);
            }
          }}
        >
          <div className="brand md:hidden!">{brand} Apheleon OS</div>
          <div className="eyebrow">
            <i /> Business workspace
          </div>
          <h1>
            {mode === "login"
              ? "Welcome back"
              : mode === "forgot"
                ? "Reset password"
                : "Set a new password"}
          </h1>
          <p>
            {mode === "login"
              ? "Sign in to manage your Apheleon workspace."
              : mode === "forgot"
                ? "Enter your work email to receive a reset link."
                : "Choose at least eight characters."}
          </p>
          {mode !== "reset" && (
            <label>
              Work email
              <Input
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@company.com"
                required
              />
            </label>
          )}
          {mode !== "forgot" && (
            <label>
              {mode === "reset" ? "New password" : "Password"}
              <div className="relative">
                <Input
                  name="password"
                  placeholder="Enter password"
                  minLength={mode === "reset" ? 8 : 1}
                  type={visible ? "text" : "password"}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  required
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  className="absolute right-3 top-3"
                  onClick={() => toggle(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
          )}
          {mode === "login" && (
            <button
              className="textlink"
              type="button"
              onClick={() => {
                set("forgot");
                say("");
              }}
            >
              Forgot password?
            </button>
          )}
          {(!configured || msg) && (
            <p role="alert">
              {configured
                ? msg
                : "Workspace setup required. Configure the public Supabase and API environment variables to enable sign-in."}
            </p>
          )}
          <Button className="w-full mt-6" disabled={!configured || busy}>
            {busy ? (
              <LoaderCircle className="animate-spin" />
            ) : mode === "login" ? (
              "Sign in"
            ) : mode === "forgot" ? (
              "Send reset link"
            ) : (
              "Update password"
            )}
            <ArrowUpRight />
          </Button>
          {mode !== "login" && (
            <button
              className="textlink mt-5"
              type="button"
              onClick={() => {
                set("login");
                say("");
                if (reset) void auth?.signOut();
              }}
            >
              Back to sign in
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
export default function Workspace() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 30000,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );
  const [uid, set] = useState<string | null | undefined>(),
    path = usePathname(),
    router = useRouter();
  useEffect(() => {
    if (!auth) return;
    let lastUser: string | undefined;
    const { data } = auth.onAuthStateChange((event, session) => {
      if (!session || lastUser !== session.user.id) {
        client.clear();
        useUI.setState({ show: undefined, edit: undefined, search: false });
      }
      lastUser = session?.user.id;
      set(session?.user.id ?? null);
      if (event === "PASSWORD_RECOVERY") router.replace("/reset");
    });
    return () => data.subscription.unsubscribe();
  }, [client, router]);
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <div className="dark app">
          {!auth || uid === null || path === "/reset" ? (
            <Login
              key={path}
              reset={path === "/reset"}
              done={() => router.replace("/")}
            />
          ) : !uid ? (
            <Loading />
          ) : (
            <Session key={uid} />
          )}
        </div>
        <Toaster richColors />
      </MotionConfig>
    </QueryClientProvider>
  );
}
function Loading() {
  return (
    <div className="p-8 space-y-6">
      <Skeleton className="w-48 h-10" />
      <Skeleton className="h-44" />
      <Skeleton className="h-80" />
    </div>
  );
}
function Session() {
  const me = useData<Profile>("me");
  if (me.isError)
    return (
      <div className="p-10">
        <h1>Workspace unavailable</h1>
        <p>{me.error.message}</p>
        <Button onClick={() => me.refetch()}>Retry</Button>{" "}
        <Button variant="outline" onClick={() => auth?.signOut()}>
          Sign out
        </Button>
      </div>
    );
  return me.data ? <Shell profile={me.data} /> : <Loading />;
}
function Shell({ profile: p }: { profile: Profile }) {
  const section = usePathname().split("/")[1] || "overview";
  const dependencies: Record<string, string[]> = {
    overview: ["orders", "tasks", "inquiries", "invoices"],
    tasks: ["projects"],
    orders: ["clients", "inquiries", "payments", "projects", "invoices"],
    clients: ["orders", "projects", "payments", "invoices"],
    projects: ["clients", "orders", "tasks"],
    payments: ["clients", "orders", "invoices"],
    invoices: ["clients", "orders"],
    inquiries: ["clients", "leads", "demos"],
    leads: ["clients", "demos"],
    demos: ["clients", "leads"],
  };
  const needed = new Set([section, ...(dependencies[section] ?? [])]);
  const results = useQueries({
    queries: p.modules.map((k) => ({
      queryKey: [k],
      queryFn: () => request<Row[]>(k),
      refetchInterval:
        ["notifications", "inquiries"].includes(k) && p.settings.alerts
          ? 60000
          : false,
    })),
  });
  const data: Data = Object.fromEntries(
    p.modules.map((k, i) => [k, results[i].data || []]),
  );
  const [theme, choose] = useState(p.settings.theme);
  const { patch } = useUI();
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        patch({ search: true });
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [patch]);
  const dark = theme === "Dark";
  return (
    <div className={dark ? "dark surface" : "light surface"}>
      <SidebarProvider>
        <Dashboard
          {...{ p, data, dark, choose }}
          loading={results.some((r, i) => needed.has(p.modules[i]) && r.isLoading)}
          failed={p.modules.filter((k, i) => needed.has(k) && results[i].isError)}
        />
      </SidebarProvider>
    </div>
  );
}
function Dashboard({
  p,
  data,
  dark,
  choose,
  loading,
  failed,
}: {
  p: Profile;
  data: Data;
  dark: boolean;
  choose: (theme: string) => void;
  loading: boolean;
  failed: string[];
}) {
  const path = usePathname(),
    router = useRouter(),
    q = useQueryClient();
  const [, segment, id] = path.split("/"),
    kind = segment || "overview",
    u = p.user;
  const ui = useUI(),
    { setOpenMobile } = useSidebar();
  const unread = data.notifications.filter((r) => !r.read).length;
  const modules = ["overview", ...p.modules, "settings"];
  const navigate = (k: string) => {
    setOpenMobile(false);
    ui.patch({ show: undefined, search: false });
    router.push(k === "overview" ? "/" : "/" + k);
  };
  function open(k: string, key: string) {
    ui.patch({ search: false });
    if (["orders", "clients", "projects"].includes(k)) {
      ui.patch({ show: undefined });
      router.push("/" + k + "/" + key);
    } else ui.patch({ show: { kind: k, id: key } });
  }
  const avatar = (
    <Avatar>
      <AvatarFallback>
        {u.name
          .split(" ")
          .map((x) => x[0])
          .slice(0, 2)
          .join("")}
      </AvatarFallback>
    </Avatar>
  );
  const menu = (full: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex items-center gap-3 text-left"
      >
        {avatar}
        {full && (
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <div className="truncate">{u.name}</div>
            <p>{u.role}</p>
          </div>
        )}
        {full && (
          <ChevronsUpDown className="group-data-[collapsible=icon]:hidden" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={() => navigate("settings")}>
          <Settings />
          Profile settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => auth?.signOut()}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const detail =
    ui.show || (id && p.modules.includes(kind) ? { kind, id } : undefined);
  const titleFor = (s: string) => (s === "demos" ? "Demo websites" : label(s));
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader className="px-3 py-5">
          <Link href="/" className="brand">
            {brand}
            <div className="group-data-[collapsible=icon]:hidden">
              Apheleon OS<p>Business Workspace</p>
            </div>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          {groups.map(
            ([name, ...list]) =>
              list.some((k) => modules.includes(k)) && (
                <SidebarGroup key={name}>
                  <SidebarGroupLabel>{name}</SidebarGroupLabel>
                  <SidebarMenu>
                    {list
                      .filter((k) => modules.includes(k))
                      .map((k) => {
                        const Icon = icons[k];
                        return (
                          <SidebarMenuItem key={k}>
                            <SidebarMenuButton
                              isActive={kind === k}
                              tooltip={titleFor(k)}
                              onClick={() => navigate(k)}
                            >
                              <Icon />
                              <span>{titleFor(k)}</span>
                              {k === "notifications" && !!unread && (
                                <b className="ml-auto">{unread}</b>
                              )}
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                  </SidebarMenu>
                </SidebarGroup>
              ),
          )}
        </SidebarContent>
        <SidebarFooter className="border-t p-3">{menu(true)}</SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header>
          <SidebarTrigger />
          <div className="crumb">
            <span>Workspace</span>
            <ChevronRight />
            {titleFor(kind)}
            {id && (
              <>
                <ChevronRight />
                {title(data[kind]?.find((r) => r.id === id))}
              </>
            )}
          </div>
          <button
            className="search ml-auto"
            onClick={() => ui.patch({ search: true })}
            aria-label="Search"
          >
            <Search />
            <span>Search workspace</span>
            <kbd>Ctrl K</kbd>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button aria-label="Quick create">
                <Plus />
                <span className="hidden sm:inline">Create</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {p.modules
                .filter((k) => singular[k] && canWrite(u.role, k))
                .map((k) => (
                  <DropdownMenuItem
                    key={k}
                    onSelect={() => ui.patch({ edit: { kind: k } })}
                  >
                    New {singular[k]}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Notifications"
            className="relative"
            onClick={() => navigate("notifications")}
          >
            <Bell />
            {!!unread && <b className="bubble">{unread}</b>}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Toggle theme"
            onClick={async () => {
              const theme = dark ? "Light" : "Dark";
              choose(theme);
              try {
                await request("me", "PUT", {
                  ...p.settings,
                  name: u.name,
                  theme,
                });
                await q.invalidateQueries({ queryKey: ["me"] });
              } catch {
                choose(p.settings.theme);
                toast.error("Theme could not be saved");
              }
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
          {menu(false)}
        </header>
        <motion.section
          className="page"
          key={path}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
        >
          {failed.length ? (
            <div role="alert">
              Unable to load {failed.join(", ")}.{" "}
              <Button onClick={() => q.invalidateQueries()}>Retry</Button>
            </div>
          ) : loading ? (
            <Loading />
          ) : kind === "overview" ? (
            <Overview {...{ data, p, open, navigate }} />
          ) : kind === "settings" ? (
            <Preferences {...{ p, choose }} />
          ) : !modules.includes(kind) ? (
            <p>Page unavailable.</p>
          ) : id && detail && !ui.show ? (
            <Detail key={id} {...{ p, data, open, ...detail }} />
          ) : (
            <Records key={kind} {...{ p, data, open, kind }} />
          )}
        </motion.section>
      </SidebarInset>
      <CommandDialog
        open={ui.search}
        onOpenChange={(search) => ui.patch({ search })}
      >
        <CommandInput placeholder="Search workspace…" />
        <CommandList>
          <CommandEmpty>No matching records</CommandEmpty>
          <CommandGroup heading="Go to">
            {modules.map((k) => (
              <CommandItem key={k} onSelect={() => navigate(k)}>
                {titleFor(k)}
              </CommandItem>
            ))}
          </CommandGroup>
          {p.modules
            .filter((k) =>
              [
                "clients",
                "orders",
                "projects",
                "leads",
                "inquiries",
                "demos",
              ].includes(k),
            )
            .map((k) => (
              <CommandGroup key={k} heading={titleFor(k)}>
                {data[k].map((r) => (
                  <CommandItem
                    key={r.id}
                    value={[k, title(r), r.business, r.email, r.id].join(" ")}
                    onSelect={() => open(k, r.id)}
                  >
                    {title(r)} · {label(k)}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
        </CommandList>
      </CommandDialog>
      {ui.show && (
        <Detail key={ui.show.id} {...{ p, data, open, ...ui.show }} drawer />
      )}
      {ui.edit && (
        <EditorForm key={ui.edit.kind} {...{ p, data, ...ui.edit }} />
      )}
    </>
  );
}
