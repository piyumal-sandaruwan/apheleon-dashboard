import {
  LayoutDashboard,
  Bell,
  Inbox,
  ContactRound,
  ShoppingBag,
  Users,
  FolderKanban,
  ListChecks,
  PanelsTopLeft,
  Receipt,
  Wallet,
  CreditCard,
  Images,
  Layers,
  Settings,
} from "lucide-react";
export const groups = [
  ["General", "overview", "notifications"],
  ["Sales", "inquiries", "leads", "orders"],
  ["Customers", "clients"],
  ["Operations", "projects", "tasks", "demos"],
  ["Finance", "invoices", "payments", "expenses"],
  ["Website", "portfolio", "services"],
  ["System", "settings"],
];
export const icons: Record<string, typeof Bell> = {
  overview: LayoutDashboard,
  notifications: Bell,
  inquiries: Inbox,
  leads: ContactRound,
  orders: ShoppingBag,
  clients: Users,
  projects: FolderKanban,
  tasks: ListChecks,
  demos: PanelsTopLeft,
  invoices: Receipt,
  payments: Wallet,
  expenses: CreditCard,
  portfolio: Images,
  services: Layers,
  settings: Settings,
};
export const singular: Record<string, string> = {
  inquiries: "inquiry",
  leads: "lead",
  orders: "order",
  clients: "client",
  projects: "project",
  tasks: "task",
  demos: "demo website",
  invoices: "invoice",
  payments: "payment",
  expenses: "expense",
  portfolio: "portfolio project",
  services: "service",
};
export const columns: Record<string, string> = {
  inquiries: "reference name service country status created_at",
  leads: "business name country status estimated_value follow_up",
  clients: "name business email country industry order_count",
  orders:
    "reference client_id service order_date deadline total paid balance payment_status status",
  projects: "name client_id status priority deadline progress",
  tasks: "name project_id status due_date priority milestone",
  demos: "name industry url expires published status",
  invoices:
    "reference client_id order_id invoice_date due_date total balance payment_status",
  payments:
    "transaction_ref client_id order_id kind amount method payment_date",
  expenses: "name category amount expense_date",
  portfolio: "name slug industry position published",
  services: "name description position published",
  notifications: "title created_at read",
};
const contact = "name email phone business country industry ";
export const fields: Record<string, string> = {
  inquiries:
    contact +
    "service demo_id features design budget timeline message source status notes",
  clients: contact + "city url notes",
  leads:
    contact +
    "city url source currency estimated_value demo_id follow_up status notes",
  orders:
    "client_id inquiry_id currency discount advance order_date deadline status requirements notes",
  projects:
    "name client_id order_id priority deadline github_url staging_url production_url requirements status notes",
  tasks: "name project_id priority due_date milestone status notes",
  demos:
    "name industry description url image_url lead_id client_id technologies expires status position",
  invoices: "order_id due_date",
  payments:
    "order_id invoice_id amount method payment_date transaction_ref kind notes",
  expenses: "name category currency amount expense_date notes",
  portfolio: "name slug industry url image_url position description",
  services: "name position image_url description",
};
export const canWrite = (role: string, k: string) =>
  role !== "Employee" || ["tasks", "notifications"].includes(k);
export const boards = ["leads", "projects", "tasks"];
