import { useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  type SortingState,
} from "@tanstack/react-table";
import {
  DndContext,
  useDraggable,
  useDroppable,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { motion } from "motion/react";
import {
  Plus,
  Download,
  ArrowUpDown,
  ChevronRight,
  GripVertical,
  MoreHorizontal,
  ChevronLeft,
} from "lucide-react";
import { Button } from "@/ui/button";
import { Badge } from "@/ui/badge";
import { Progress } from "@/ui/progress";
import { Input } from "@/ui/input";
import { Card } from "@/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import {
  label,
  title,
  value,
  csv,
  iso,
  useUI,
  useSave,
  type Profile,
  type Data,
  type Row,
} from "@/lib/api";
import { boards, columns, canWrite, singular } from "@/lib/modules";
export type Context = {
  kind: string;
  p: Profile;
  data: Data;
  open: (k: string, id: string) => void;
};
function Column({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: name });
  return (
    <div ref={setNodeRef} className={"lane " + (isOver ? "over" : "")}>
      <h3>{name}</h3>
      {children}
    </div>
  );
}
function Tile({ r, open, drag }: { r: Row; open: () => void; drag: boolean }) {
  const { setNodeRef, transform, attributes, listeners } = useDraggable({
    id: r.id,
    disabled: !drag,
  });
  return (
    <motion.div
      layout
      ref={setNodeRef}
      className="tile"
      style={
        transform ? { x: transform.x, y: transform.y, zIndex: 4 } : undefined
      }
    >
      {drag && (
        <button
          className="float-right touch-none"
          aria-label="Move card"
          {...attributes}
          {...listeners}
        >
          <GripVertical />
        </button>
      )}
      <button className="text-left w-full" onClick={open}>
        <h3>{title(r)}</h3>
        <p>
          {String(
            r.business || r.country || r.email || r.priority || r.status || "",
          )}
        </p>
        <p>{String(r.deadline || r.due_date || r.follow_up || "")}</p>
        {typeof r.progress === "number" && <Progress value={r.progress} />}
      </button>
    </motion.div>
  );
}
export default function Records({ kind: k, p, data, open }: Context) {
  const [search, set] = useState(""),
    [filters, filter] = useState<Record<string, string>>({}),
    [view, change] = useState("Table"),
    [sorting, sort] = useState<SortingState>([]),
    [month, pick] = useState(iso().slice(0, 7));
  const save = useSave(),
    patch = useUI((s) => s.patch),
    write = canWrite(p.user.role, k);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor),
  );
  const keys = useMemo(() => columns[k].split(" "), [k]);
  const cols = useMemo(
    () =>
      keys.map((key) => ({
        id: key,
        accessorFn: (r: Row) =>
          [
            "total",
            "paid",
            "balance",
            "amount",
            "estimated_value",
            "progress",
          ].includes(key)
            ? Number(r[key])
            : value(r, key, data),
      })),
    [keys, data],
  );
  const filtered = useMemo(
    () =>
      data[k].filter(
        (r) =>
          Object.entries(filters).every(
            ([key, x]) => !x || value(r, key, data) === x,
          ) &&
          [...Object.values(r), ...keys.map((key) => value(r, key, data))]
            .join(" ")
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [search, filters, data, k, keys],
  );
  const [pagination, paginate] = useState({ pageIndex: 0, pageSize: 10 });
  // TanStack Table exposes mutable getters. Keep its documented hook outside compiler memoization.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: filtered,
    columns: cols,
    state: { sorting, pagination },
    onSortingChange: sort,
    onPaginationChange: paginate,
    autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });
  function reset() {
    paginate({ ...pagination, pageIndex: 0 });
  }
  function inspect(r: Row) {
    if (k === "notifications") {
      void save(k + "/" + r.id, "PATCH", { read: true });
      open(String(r.entity), String(r.record_id));
      return;
    }
    if (k === "inquiries" && !r.read)
      void save(k + "/" + r.id, "PATCH", { read: true });
    open(k, r.id);
  }
  const views = [
    "Table",
    ...(["clients", "projects", "demos", "portfolio"].includes(k)
      ? ["Grid"]
      : []),
    ...(boards.includes(k) ? ["Board"] : []),
    ...(k === "tasks" ? ["Calendar"] : []),
  ];
  const filterKeys = [
    "status",
    "country",
    "industry",
    "currency",
    "payment_status",
    "priority",
    "category",
    "read",
    "client_id",
    "project_id",
    "service",
    "published",
  ].filter((key) => data[k].some((r) => key in r) || keys.includes(key));
  return (
    <>
      <div className="heading">
        <div>
          <h1>{k === "demos" ? "Demo websites" : label(k)}</h1>
          <p>
            {filtered.length} of {data[k].length} records
          </p>
        </div>
        <div className="tools">
          <Button
            variant="outline"
            onClick={() =>
              csv(k, [
                keys.map(label),
                ...filtered.map((r) => keys.map((a) => value(r, a, data))),
              ])
            }
          >
            <Download />
            Export CSV
          </Button>
          {write && singular[k] && (
            <Button onClick={() => patch({ edit: { kind: k } })}>
              <Plus />
              New {singular[k]}
            </Button>
          )}
        </div>
      </div>
      {k === "demos" && (
        <p className="notice">
          Visibility controls the portfolio listing. Protect private demo URLs
          at their host.
        </p>
      )}
      <div className="tools mb-5">
        <Input
          className="max-w-60"
          aria-label="Search records"
          placeholder={"Search " + k + "…"}
          value={search}
          onChange={(e) => {
            set(e.target.value);
            reset();
          }}
        />
        {filterKeys.map((key) => (
          <select
            key={key}
            aria-label={label(key)}
            value={filters[key] || ""}
            onChange={(e) => {
              filter({ ...filters, [key]: e.target.value });
              reset();
            }}
          >
            <option value="">{label(key)}</option>
            {[...new Set(data[k].map((r) => value(r, key, data)))]
              .sort()
              .map((x) => (
                <option key={x}>{x}</option>
              ))}
          </select>
        ))}
        {views.length > 1 && (
          <div className="segments">
            {views.map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => change(v)}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </div>
      {view === "Board" ? (
        <DndContext
          sensors={sensors}
          onDragEnd={({ active, over }) => {
            if (over && write)
              void save(k + "/" + active.id, "PATCH", { status: over.id });
          }}
        >
          <div className="board">
            {p.options[k].status.map((status) => (
              <Column name={status} key={status}>
                {filtered
                  .filter((r) => r.status === status)
                  .map((r) => (
                    <Tile
                      key={r.id}
                      r={r}
                      drag={write}
                      open={() => inspect(r)}
                    />
                  ))}
              </Column>
            ))}
          </div>
        </DndContext>
      ) : view === "Calendar" ? (
        <>
          <input
            aria-label="Calendar month"
            type="month"
            value={month}
            onChange={(e) => pick(e.target.value || iso().slice(0, 7))}
          />
          <div className="scroll">
            <div className="calendar">
              {"Sun Mon Tue Wed Thu Fri Sat".split(" ").map((x) => (
                <strong key={x}>{x}</strong>
              ))}
              {Array.from(
                {
                  length: new Date(
                    +month.slice(0, 4),
                    +month.slice(5),
                    0,
                  ).getDate(),
                },
                (_, i) => {
                  const day = month + "-" + String(i + 1).padStart(2, "0");
                  return (
                    <div
                      key={day}
                      style={
                        !i
                          ? {
                              gridColumnStart:
                                new Date(day + "T00:00").getDay() + 1,
                            }
                          : undefined
                      }
                    >
                      {i + 1}
                      {filtered
                        .filter((r) => r.due_date === day)
                        .map((r) => (
                          <button key={r.id} onClick={() => inspect(r)}>
                            {r.name}
                          </button>
                        ))}
                    </div>
                  );
                },
              )}
            </div>
          </div>
        </>
      ) : !filtered.length ? (
        <Card className="empty">
          <h3>No {k} to show</h3>
          <p>
            {data[k].length
              ? "Try a different search or filter."
              : "New records will appear here."}
          </p>
        </Card>
      ) : view === "Grid" ? (
        <div className="tiles">
          {filtered.map((r) => (
            <Tile key={r.id} r={r} drag={false} open={() => inspect(r)} />
          ))}
        </div>
      ) : (
        <Card className="tablecard">
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {table.getAllColumns().map((c) => (
                    <th key={c.id}>
                      <button onClick={c.getToggleSortingHandler()}>
                        {label(c.id)}{" "}
                        {c.getIsSorted() ? (
                          c.getIsSorted() === "asc" ? (
                            "↑"
                          ) : (
                            "↓"
                          )
                        ) : (
                          <ArrowUpDown />
                        )}
                      </button>
                    </th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.getRowModel().rows.map(({ original: r }) => (
                  <motion.tr
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.18 }}
                    key={r.id}
                  >
                    {keys.map((a, i) => {
                      const text = value(r, a, data);
                      return (
                        <td
                          key={a}
                          className={
                            a === "due_date" &&
                            text < iso() &&
                            r.status !== "Completed"
                              ? "late"
                              : ""
                          }
                        >
                          {!i ? (
                            <button
                              className="primary-link"
                              onClick={() => inspect(r)}
                            >
                              {r.read === false && <i />}
                              {text === "—" ? title(r) : text}
                            </button>
                          ) : a === "progress" ? (
                            <>
                              {text}%<Progress value={Number(text)} />
                            </>
                          ) : ["status", "priority", "payment_status"].includes(
                              a,
                            ) ? (
                            <Badge variant="secondary" data-status={text}>
                              {text}
                            </Badge>
                          ) : (
                            text
                          )}
                        </td>
                      );
                    })}
                    <td>
                      <DropdownMenu>
                        <DropdownMenuTrigger aria-label="Record actions">
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onSelect={() => inspect(r)}>
                            Open details
                          </DropdownMenuItem>
                          {write &&
                            !["payments", "invoices", "notifications"].includes(
                              k,
                            ) && (
                              <DropdownMenuItem
                                onSelect={() =>
                                  patch({ edit: { kind: k, record: r } })
                                }
                              >
                                Edit
                              </DropdownMenuItem>
                            )}
                          {k === "tasks" && r.status !== "Completed" && (
                            <DropdownMenuItem
                              onSelect={() =>
                                void save(k + "/" + r.id, "PATCH", {
                                  status: "Completed",
                                })
                              }
                            >
                              Complete task
                            </DropdownMenuItem>
                          )}
                          {k === "notifications" && (
                            <DropdownMenuItem
                              onSelect={() =>
                                void save(k + "/" + r.id, "PATCH", {
                                  read: !r.read,
                                })
                              }
                            >
                              Mark {r.read ? "unread" : "read"}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tools px-4 py-2">
            <p>
              Page {pagination.pageIndex + 1} of {table.getPageCount()}
            </p>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
            >
              <ChevronRight />
            </Button>
          </div>
        </Card>
      )}
    </>
  );
}
