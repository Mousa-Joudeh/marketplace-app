import { PageHeading } from "@/components/layout/PageHeading";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import {
    ArrowDownRight,
    ArrowUpRight,
    BadgeCheck,
    Briefcase,
    CalendarCheck,
    Camera,
    Clapperboard,
    Minus,
    Users,
} from "lucide-react";
import moment from "moment";
import { admin, mockMode } from "@/services/admin";
import { usePreferences } from "@/app/providers/Preferences";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    readPage,
    readPageSize,
    readRecordWindow,
    RecordPagination,
} from "@/components/data-display/RecordPagination";
import { downloadCsv } from "@/lib/downloadCsv";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { FilterField } from "@/components/layout/FilterField";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadPaymentActivity } from "./paymentActivity";
import { RecordLink, RecordMenu, RecordSheet, useRecordSheet } from "@/features/resources/RecordSheet";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

const BookingChart = lazy(() => import("./BookingChart"));
const SessionsChart = lazy(() => import("./BookingChart").then(({ SessionsChart }) => ({ default: SessionsChart })));
const activityTabs = [
    { metric: "new_bookings", label: "Bookings" },
    { metric: "payments", label: "Payments" },
];
const queues = [
    { value: "pending_providers", label: "Pending providers" },
    { value: "upcoming_pending_bookings", label: "Upcoming pending bookings" },
];
const metrics = [
    ["bookings", "Bookings", CalendarCheck, "Total reservations created"],
    ["spaces", "Spaces", Camera, "Total spaces in the catalog"],
    ["services", "Services", Clapperboard, "Total services in the catalog"],
    ["pending_providers", "Pending providers", Users, "Profiles awaiting approval"],
];
const shortcuts = [
    { label: "Manage users", to: "/users", Icon: Users },
    { label: "Approval queue", to: "/work-queue?type=pending_providers", Icon: BadgeCheck },
    { label: "Manage providers", to: "/providers?status=all", Icon: Briefcase },
    { label: "Browse spaces", to: "/spaces", Icon: Camera },
];
const dateFormat = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Amman",
});
const formatDate = (value) =>
    value && moment(value).isValid() ? dateFormat.format(moment(value).toDate()) : "—";

function BookingTrend({ current, previous }) {
    if (current == null || !(previous > 0)) return null;
    const change = (current - previous) / previous;
    const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
    const percent = new Intl.NumberFormat("en", {
        style: "percent",
        maximumFractionDigits: 1,
        signDisplay: "exceptZero",
    });
    return (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span
                className={
                    "inline-flex items-center gap-1 font-semibold " +
                    (change > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : change < 0
                          ? "text-destructive"
                          : "text-muted-foreground")
                }
            >
                <Icon
                    size={14}
                    aria-hidden="true"
                />
                {percent.format(change)}
            </span>
            <span className="text-muted-foreground">30-day bookings vs prior 30 days</span>
        </p>
    );
}

function MetricCards({ values, currentBookings, previousBookings }) {
    const root = useRef(null);
    const { preferences } = usePreferences();
    useEffect(() => {
        if (preferences.reduceMotion) return;
        const media = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (media.matches) return;
        let active = true;
        let context;
        import("gsap")
            .then(({ gsap }) => {
                if (!active || media.matches) return;
                context = gsap.context(() => {
                    gsap.from("[data-metric]", {
                        opacity: 0,
                        y: 8,
                        duration: 0.25,
                        stagger: 0.045,
                        clearProps: "opacity,transform",
                    });
                }, root);
            })
            .catch(() => {});
        const stop = () => {
            if (media.matches) context?.revert();
        };
        media.addEventListener("change", stop);
        return () => {
            active = false;
            media.removeEventListener("change", stop);
            context?.revert();
        };
    }, [preferences.reduceMotion]);
    return (
        <div
            ref={root}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
            {metrics.map(([key, label, Icon, description]) => (
                <Card
                    key={key}
                    size="sm"
                    className="border py-0 shadow-none ring-0"
                    data-metric
                >
                    <CardContent className="flex min-h-40 flex-col gap-2 p-5">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-medium text-muted-foreground">{label}</h2>
                            <Icon
                                size={19}
                                strokeWidth={1.5}
                                className="shrink-0 text-primary/85"
                                aria-hidden="true"
                            />
                        </div>
                        <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">
                            {values[key].toLocaleString()}
                        </p>
                        {key === "bookings" && (
                            <BookingTrend
                                current={currentBookings}
                                previous={previousBookings}
                            />
                        )}
                        <p className="mt-auto text-xs text-muted-foreground">{description}</p>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

function useQueue(type, page = 1, size = 15) {
    return useQuery({
        queryKey: ["work-queue", type, page, size],
        queryFn: async ({ signal }) => {
            const result = await readRecordWindow(
                (serverPage) => admin.queue({ type, page: serverPage }, signal),
                page,
                size,
                (response) => response.items,
            );
            return { ...result.response, items: result.page };
        },
    });
}

function QueryState({ query, children, className = "h-28 w-full" }) {
    if (query.isPending) return <Skeleton className={className} />;
    if (query.isError)
        return (
            <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
            >
                <p className="text-sm">Could not load this section.</p>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => query.refetch()}
                    disabled={query.isFetching}
                >
                    Retry
                </Button>
            </div>
        );
    return children(query.data);
}

function Panel({ title, action, children }) {
    return (
        <Card className="min-w-0">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{title}</h2>
                {action}
            </CardHeader>
            <CardContent>{children}</CardContent>
        </Card>
    );
}

function Records({ kind, headers, rows, empty, selection }) {
    const sheet = useRecordSheet();
    if (!rows.length) return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;
    return (
        <>
        <RecordSheet record={sheet.record} onClose={sheet.close} />
        <Table>
            <TableHeader>
                <TableRow>
                    {selection && (
                        <TableHead className="w-11">
                            <Checkbox
                                aria-label="Select all queue records on this page"
                                checked={selection.ids.size === rows.length}
                                indeterminate={
                                    selection.ids.size > 0 && selection.ids.size < rows.length
                                }
                                onCheckedChange={(checked) =>
                                    selection.set(
                                        checked ? new Set(rows.map((row) => row.id)) : new Set(),
                                    )
                                }
                            />
                        </TableHead>
                    )}
                    {headers.map((header) => (
                        <TableHead key={header}>{header}</TableHead>
                    ))}
                    <TableHead className="text-right">Actions</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map(({ id, cells, name }) => (
                    <TableRow
                        key={id}
                        className={
                            selection?.ids.has(id) ? "bg-primary/8 hover:bg-primary/12" : undefined
                        }
                    >
                        {selection && (
                            <TableCell>
                                <Checkbox
                                    aria-label={"Select " + name}
                                    checked={selection.ids.has(id)}
                                    onCheckedChange={(checked) => {
                                        const next = new Set(selection.ids);
                                        if (checked) next.add(id);
                                        else next.delete(id);
                                        selection.set(next);
                                    }}
                                />
                            </TableCell>
                        )}
                        {cells.map((cell, index) => (
                            <TableCell key={headers[index]}>
                                {index === 0 ? <RecordLink kind={kind} id={id} name={name} onOpen={sheet.open} /> : cell}
                            </TableCell>
                        ))}
                        <TableCell className="text-right">
                            <RecordMenu kind={kind} id={id} name={name} onOpen={sheet.open} />
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
        </>
    );
}

function QueueRecords({ type, rows, selectable = false }) {
    const providers = type === "pending_providers";
    const [ids, setIds] = useState(() => new Set());
    const selected = rows.filter((row) => ids.has(row.id));
    const visibleIds = new Set(selected.map((row) => row.id));
    const headers = providers ? ["Provider", "City", "Submitted"] : ["Booking", "Status", "Starts"];
    return (
        <>
            {selectable && selected.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-primary/8 px-3 py-2 text-sm">
                    <span className="font-medium text-primary">{selected.length} selected</span>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                            downloadCsv(
                                type + "-selected",
                                headers,
                                selected.map((row) =>
                                    providers
                                        ? [row.display_name, row.city, formatDate(row.created_at)]
                                        : [row.reference, row.status, formatDate(row.starts_at)],
                                ),
                            )
                        }
                    >
                        Export selected
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setIds(new Set())}
                    >
                        Clear selection
                    </Button>
                </div>
            )}
            <Records
                kind={providers ? "providers" : "bookings"}
                selection={selectable ? { ids: visibleIds, set: setIds } : undefined}
                headers={headers}
                empty={
                    providers
                        ? "No providers are waiting for approval."
                        : "No pending bookings start in the next 24 hours."
                }
                rows={rows.map((row) => ({
                    id: row.id,
                    name: providers ? row.display_name : row.reference,
                    cells: providers
                        ? [
                              row.display_name,
                              row.city ?? "—",
                              formatDate(row.created_at),
                          ]
                        : [
                              row.reference,
                              row.status,
                              formatDate(row.starts_at),
                          ],
                }))}
            />
        </>
    );
}

export function OverviewPage() {
    const [activeMetric, setActiveMetric] = useState("new_bookings");
    const dashboard = useQuery({
        queryKey: ["dashboard"],
        queryFn: ({ signal }) => admin.dashboard(signal),
        refetchInterval: 60_000,
    });
    const analytics = useQuery({
        queryKey: ["analytics"],
        queryFn: ({ signal }) => admin.analytics(signal),
    });
    const operations = useQuery({
        queryKey: ["ai-operations", {}],
        queryFn: ({ signal }) => admin.operations(signal),
    });
    const start = analytics.data?.date_from;
    const payments = useQuery({
        queryKey: ["payment-activity", start, analytics.data?.date_to],
        enabled: activeMetric === "payments" && Boolean(analytics.data),
        queryFn: ({ signal }) => loadPaymentActivity(analytics.data, signal),
    });
    const priorAnalytics = useQuery({
        queryKey: ["analytics", "previous-30-days", start],
        enabled: Boolean(start),
        queryFn: ({ signal }) =>
            admin.analytics(signal, {
                date_from: moment.utc(start).subtract(30, "days").format("YYYY-MM-DD"),
                date_to: moment.utc(start).subtract(1, "day").format("YYYY-MM-DD"),
            }),
    });
    const providers = useQueue("pending_providers");
    const upcoming = useQueue("upcoming_pending_bookings");
    return (
        <div className="mx-auto max-w-screen-2xl space-y-6">
            <div className="space-y-4">
                <div>
                    <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {mockMode
                            ? "Marketplace activity · Demo data"
                            : "Marketplace activity and items that need attention."}
                    </p>
                </div>
                <nav
                    aria-label="Overview shortcuts"
                    className="flex flex-wrap gap-2"
                >
                    {shortcuts.map(({ label, to, Icon }) => (
                        <Button
                            key={to}
                            render={<Link to={to} />}
                            nativeButton={false}
                            variant="outline"
                            className="gap-2 bg-card px-3 dark:bg-card"
                        >
                            <Icon
                                aria-hidden="true"
                                className="text-primary"
                            />
                            {label}
                            {label === "Approval queue" && providers.data && (
                                <span className="rounded-md bg-primary/12 px-1.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                                    {providers.data.counts.pending_providers.toLocaleString()}
                                </span>
                            )}
                        </Button>
                    ))}
                </nav>
            </div>
            <QueryState query={dashboard}>
                {(data) => (
                    <MetricCards
                        values={data.metrics}
                        currentBookings={analytics.data?.totals.new_bookings}
                        previousBookings={priorAnalytics.data?.totals.new_bookings}
                    />
                )}
            </QueryState>
            <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                <Card className="min-w-0">
                    <Tabs value={activeMetric} onValueChange={setActiveMetric} className="min-w-0 gap-5">
                        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="font-semibold">Marketplace activity</h2>
                            <TabsList aria-label="Marketplace activity metric" className="rounded-xl">
                                {activityTabs.map(({ metric, label }) => (
                                    <TabsTrigger key={metric} value={metric} className="rounded-lg data-active:shadow-sm">
                                        {label}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                        </CardHeader>
                        <CardContent>
                            <QueryState query={analytics} className="h-72 w-full sm:h-96">
                                {(data) => (
                                    <Suspense fallback={<Skeleton className="h-72 w-full sm:h-96" />}>
                                        {activityTabs.map(({ metric }) => (
                                            <TabsContent key={metric} value={metric} className="min-w-0">
                                                {metric === "payments" ? (
                                                    <QueryState query={payments} className="h-72 w-full sm:h-96">
                                                        {(paymentData) => <BookingChart data={paymentData} metric={metric} expanded />}
                                                    </QueryState>
                                                ) : <BookingChart data={data} metric={metric} expanded />}
                                            </TabsContent>
                                        ))}
                                    </Suspense>
                                )}
                            </QueryState>
                        </CardContent>
                    </Tabs>
                </Card>
                <Panel title="AI sessions by tool">
                    <QueryState query={operations} className="h-72 w-full sm:h-96">
                        {(data) => (
                            <Suspense fallback={<Skeleton className="h-72 w-full sm:h-96" />}>
                                <SessionsChart data={data} />
                            </Suspense>
                        )}
                    </QueryState>
                </Panel>
            </div>
            <div className="grid gap-4">
                <Panel title="Recent bookings">
                    <QueryState query={dashboard}>
                        {(data) => (
                            <Records
                                kind="bookings"
                                headers={["Booking", "Status", "Created"]}
                                empty="No recent bookings."
                                rows={data.recent_bookings.map((row) => ({
                                    id: row.id,
                                    name: row.reference,
                                    cells: [
                                        row.reference,
                                        row.status,
                                        formatDate(row.created_at),
                                    ],
                                }))}
                            />
                        )}
                    </QueryState>
                </Panel>
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
                {[providers, upcoming].map((query, index) => {
                    const { value, label } = queues[index];
                    return (
                        <Panel
                            key={value}
                            title={label}
                            action={
                                <Link
                                    className="text-sm underline"
                                    to={"/work-queue?type=" + value}
                                >
                                    View queue
                                </Link>
                            }
                        >
                            <QueryState query={query}>
                                {(data) => (
                                    <QueueRecords
                                        type={value}
                                        rows={data.items.data.slice(0, 5)}
                                    />
                                )}
                            </QueryState>
                        </Panel>
                    );
                })}
            </div>
        </div>
    );
}

export function WorkQueuePage() {
    const [params, setParams] = useSearchParams();
    const type =
        queues.find((queue) => queue.value === params.get("type"))?.value ?? queues[0].value;
    const page = readPage(params.get("page"));
    const size = readPageSize(params.get("size"));
    const query = useQueue(type, page, size);
    const changePage = (next, nextSize = size) =>
        setParams({ type, page: String(next), size: String(nextSize) });
    return (
        <div className="space-y-5">
            <PageHeading
                title="Work queue"
                description="Review pending provider approvals and upcoming bookings that need attention."
            />
            <FilterField
                id="queue-type"
                label="Queue"
                className="w-full sm:w-60"
            >
                <Select
                    items={queues}
                    value={type}
                    onValueChange={(value) => setParams({ type: value, size: String(size) })}
                >
                    <SelectTrigger
                        id="queue-type"
                        className="w-full"
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent
                        align="start"
                        alignItemWithTrigger={false}
                        className="w-[max(var(--anchor-width),15rem)] max-w-[calc(100vw-1rem)]"
                    >
                        {queues.map(({ value, label }) => (
                            <SelectItem
                                key={value}
                                value={value}
                            >
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterField>
            <QueryState query={query}>
                {(data) => (
                    <Panel title={queues.find((queue) => queue.value === type).label}>
                        <p className="pb-3 text-sm text-muted-foreground">
                            {data.counts.pending_providers} pending providers ·{" "}
                            {data.counts.upcoming_pending_bookings} upcoming pending bookings
                        </p>
                        <QueueRecords
                            key={type + ":" + page + ":" + size}
                            type={type}
                            rows={data.items.data}
                            selectable
                        />
                        <div className="mt-4">
                            <RecordPagination
                                records={data.items}
                                size={size}
                                onPage={changePage}
                                onSize={(value) => changePage(1, value)}
                            />
                        </div>
                    </Panel>
                )}
            </QueryState>
        </div>
    );
}
