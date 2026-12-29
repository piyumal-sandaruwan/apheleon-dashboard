import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ArrowUpRight,
  Download,
  CalendarDays,
  Wallet,
  ShoppingBag,
  FolderKanban,
  Users,
  Inbox,
  CircleDollarSign,
} from "lucide-react";
import { Card } from "@/ui/card";
import { Button } from "@/ui/button";
import CountUp from "@/ui/count";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/ui/chart";
import {
  type Row,
  type Profile,
  type Data,
  iso,
  csv,
  useData,
  title,
  money,
  label,
} from "@/lib/api";
import { useReducedMotion } from "motion/react";
type Report = {
  trends: Record<string, (number | string)[]>;
  current: Record<string, string | number>;
  previous: Record<string, string | number>;
  series: { day: string; revenue: string; expenses: string; net: string }[];
  groups: Record<string, Record<string, number>>;
};
const config = {
  revenue: { label: "Revenue", color: "#b6f961" },
  expenses: { label: "Expenses", color: "#ffa679" },
  net: { label: "Net cash flow", color: "#91b8fb" },
};
const destinations: Record<string, string> = {
  "Total revenue": "payments",
  "Total orders": "orders",
  "Active projects": "projects",
  "Total clients": "clients",
  "New inquiries": "inquiries",
  "Outstanding payments": "orders",
  "Open tasks": "tasks",
};
function Spark({ series }: { series: (number | string)[] }) {
  const values = series.map(Number),
    low = Math.min(...values),
    high = Math.max(...values);
  if (values.length < 2 || low === high) return null;
  return (
    <svg aria-hidden className="spark" viewBox="0 0 88 28">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        points={values
          .map((n, i) =>
            [
              (i * 88) / (values.length - 1),
              26 - ((n - low) * 24) / (high - low),
            ].join(","),
          )
          .join(" ")}
      />
    </svg>
  );
}
export default function Overview({
  p,
  data,
  navigate,
  open,
}: {
  p: Profile;
  data: Data;
  navigate: (k: string) => void;
  open: (k: string, id: string) => void;
}) {
  const [currency, set] = useState(p.settings.currency),
    [range, pick] = useState("Last 30 days"),
    [a, from] = useState(iso()),
    [b, to] = useState(iso()),
    reduce = useReducedMotion();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      timeZone: p.settings.timezone,
    }).format(new Date()),
  );
  const begin = new Date();
  if (range === "This year") begin.setMonth(0, 1);
  else if (range === "This month") begin.setDate(1);
  else begin.setDate(begin.getDate() - (range === "Last 7 days" ? 6 : 29));
  const start = range === "Custom" ? a : iso(begin),
    end = range === "Custom" ? b : iso();
  const { data: r, isError } = useData<Report>(
    start && end && start <= end
      ? "overview?start=" + start + "&end=" + end + "&currency=" + currency
      : "",
  );
  const activity = useData<Row[]>("activity");
  const finance = p.user.role !== "Employee";
  const lists: [string, string, Row[]][] = [
    [
      "Upcoming deadlines",
      "tasks",
      data.tasks
        .filter((t) => t.status !== "Completed" && t.due_date)
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))),
    ],
    ["Recent activity", "activity", activity.data || []],
  ];
  if (finance)
    lists.unshift(
      ["Recent orders", "orders", data.orders],
      [
        "New inquiries",
        "inquiries",
        data.inquiries.filter((i) => i.status === "New"),
      ],
      [
        "Pending payments",
        "invoices",
        data.invoices.filter((i) => Number(i.balance) > 0),
      ],
    );
  return (
    <>
      <div className="heading">
        <div>
          <h1>Overview</h1>
          <p>
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"},{" "}
            {p.user.name.split(" ")[0]}.
          </p>
        </div>
        <div className="tools">
          <CalendarDays />
          <select
            aria-label="Date range"
            value={range}
            onChange={(e) => pick(e.target.value)}
          >
            {[
              "Last 7 days",
              "Last 30 days",
              "This month",
              "This year",
              "Custom",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {range === "Custom" && (
            <>
              <input
                aria-label="Start date"
                type="date"
                value={a}
                onChange={(e) => from(e.target.value)}
              />
              <input
                aria-label="End date"
                type="date"
                min={a}
                value={b}
                onChange={(e) => to(e.target.value)}
              />
            </>
          )}
          {finance && (
            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => set(e.target.value)}
            >
              <option>USD</option>
              <option>LKR</option>
            </select>
          )}
          <Button
            disabled={!r}
            variant="outline"
            onClick={() =>
              r &&
              csv("report-" + currency, [
                ["Metric", start, end],
                ...Object.keys(r.current).map((k) => [
                  k,
                  String(r.current[k]),
                  "previous " + r.previous[k],
                ]),
                ["Date", "Revenue", "Expenses", "Net"],
                ...r.series.map((v) => [
                  v.day,
                  String(v.revenue),
                  String(v.expenses),
                  String(v.net),
                ]),
              ])
            }
          >
            <Download />
            Export report
          </Button>
        </div>
      </div>
      {!r ? (
        <p>
          {isError
            ? "Unable to calculate report. Check the range (up to 732 days)."
            : start > end || !start || !end
              ? "Select a valid date range."
              : "Calculating report…"}
        </p>
      ) : (
        <>
          <div className="metrics">
            {Object.entries(r.current).map(([k, v], i) => {
              const amount = ["Total revenue", "Outstanding payments"].includes(
                  k,
                ),
                Icon = [
                  Wallet,
                  ShoppingBag,
                  FolderKanban,
                  Users,
                  Inbox,
                  CircleDollarSign,
                ][i],
                diff = Number(v) - Number(r.previous[k]);
              return (
                <button
                  className="metric"
                  key={k}
                  onClick={() => navigate(destinations[k])}
                >
                  <span>
                    <Icon />
                    {k}
                    <ArrowUpRight className="ml-auto" />
                  </span>
                  <strong>
                    <Spark series={r.trends[k]} />
                    {amount ? (
                      money(v, currency)
                    ) : reduce ? (
                      String(v)
                    ) : (
                      <CountUp to={Number(v)} duration={0.5} />
                    )}
                  </strong>
                  <p>
                    <b>
                      {diff > 0 ? "+" : ""}
                      {amount ? money(diff, currency) : diff}
                    </b>{" "}
                    vs previous period
                  </p>
                </button>
              );
            })}
          </div>
          {finance && (
            <>
              <Card className="chart">
                <div className="heading">
                  <div>
                    <h2>Revenue overview</h2>
                    <p>
                      {start} – {end} · {currency}
                    </p>
                  </div>
                  <div className="tools">
                    {Object.values(config).map((c) => (
                      <span key={c.label}>
                        <i style={{ background: c.color }} /> {c.label}
                      </span>
                    ))}
                  </div>
                </div>
                {r.series.some(
                  (x) => Number(x.revenue) || Number(x.expenses),
                ) ? (
                  <ChartContainer className="h-72 w-full" config={config}>
                    <AreaChart
                      data={r.series.map((x) => ({
                        ...x,
                        revenue: +x.revenue,
                        expenses: +x.expenses,
                        net: +x.net,
                      }))}
                    >
                      <defs>
                        <linearGradient id="cash" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor="#c0ff6b"
                            stopOpacity={0.24}
                          />
                          <stop
                            offset="100%"
                            stopColor="#c0ff6b"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="day"
                        tickFormatter={(v) => v.slice(5)}
                        minTickGap={28}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        width={62}
                        tickFormatter={(v) =>
                          Intl.NumberFormat("en", {
                            notation: "compact",
                          }).format(v)
                        }
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      {Object.entries(config).map(([k, c]) => (
                        <Area
                          key={k}
                          dataKey={k}
                          type="monotone"
                          stroke={c.color}
                          strokeWidth={2}
                          fill={k === "revenue" ? "url(#cash)" : "none"}
                          isAnimationActive={!reduce}
                          animationDuration={350}
                          strokeDasharray={k === "net" ? "5 4" : undefined}
                        />
                      ))}
                    </AreaChart>
                  </ChartContainer>
                ) : (
                  <div className="empty">
                    <Wallet />
                    <h3>No cash movements in this period</h3>
                    <p>Recorded payments and expenses will appear here.</p>
                  </div>
                )}
              </Card>
              <div className="breakdowns">
                {Object.entries(r.groups).map(([k, group]) => (
                  <Card key={k}>
                    <h3>{k}</h3>
                    {!Object.keys(group).length ? (
                      <p>No data for this period</p>
                    ) : (
                      Object.entries(group)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 6)
                        .map(([name, x]) => (
                          <div key={name}>
                            <div className="flex justify-between gap-3">
                              <span>{name}</span>
                              <b>
                                {k.startsWith("Revenue")
                                  ? money(x, currency)
                                  : x}
                              </b>
                            </div>
                            <div className="bar">
                              <div
                                style={{
                                  width:
                                    (100 * Math.abs(x)) /
                                      (k === "Lead conversion"
                                        ? 100
                                        : Math.max(
                                            ...Object.values(group).map(
                                              Math.abs,
                                            ),
                                            1,
                                          )) +
                                    "%",
                                }}
                              />
                            </div>
                          </div>
                        ))
                    )}
                  </Card>
                ))}
              </div>
            </>
          )}
          <div className="panels">
            {lists.map(([name, k, records]) => (
              <Card key={k}>
                <h2>{name}</h2>
                {!records.length ? (
                  <p>Nothing to display yet.</p>
                ) : (
                  records.slice(0, 5).map((x, i) =>
                    k === "activity" ? (
                      <div key={i} className="item">
                        {label(String(x.entity))} · {String(x.action)}
                        <p>{new Date(x.created_at).toLocaleString()}</p>
                      </div>
                    ) : (
                      <button
                        key={x.id}
                        className="item"
                        onClick={() => open(k, x.id)}
                      >
                        {title(x)}
                        <span>
                          {x.currency
                            ? money(x.balance ?? x.total, String(x.currency))
                            : String(x.due_date || x.service || "")}
                        </span>
                      </button>
                    ),
                  )
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}
