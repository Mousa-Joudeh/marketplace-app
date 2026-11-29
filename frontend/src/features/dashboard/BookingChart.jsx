import { useId, useSyncExternalStore } from "react";
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { usePreferences } from "@/app/providers/Preferences";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const subscribe = (callback) => {
    reducedMotion.addEventListener("change", callback);
    return () => reducedMotion.removeEventListener("change", callback);
};

function useChartMotion() {
    const { preferences } = usePreferences();
    const systemReduced = useSyncExternalStore(subscribe, () => reducedMotion.matches);
    return !systemReduced && !preferences.reduceMotion;
}

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 };
const tooltipStyle = {
    background: "var(--popover)",
    borderColor: "var(--border)",
    color: "var(--popover-foreground)",
    borderRadius: 12,
    fontSize: 12,
    boxShadow: "0 4px 18px rgb(0 0 0 / 10%)",
};
const number = new Intl.NumberFormat("en");
const day = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", day: "numeric" });
const formatDay = (value) => day.format(new Date(value + "T00:00:00Z"));
const formatTool = (value) =>
    value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

export default function BookingChart({ data, metric = "new_bookings", expanded = false }) {
    const animate = useChartMotion();
    const gradientId = useId();
    const label = {
        page_visits: "Page visits",
        payments: "Payment transactions",
        new_bookings: "New bookings",
    }[metric];
    const color = metric === "new_bookings" ? "var(--primary)" : "var(--chart-3)";
    return (
        <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-4xl font-semibold tracking-tight tabular-nums">
                        {number.format(data.totals[metric])}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{label}</p>
                </div>
                <p className="text-sm text-muted-foreground">
                    {formatDay(data.date_from)} – {formatDay(data.date_to)}
                </p>
            </div>
            <div className={expanded ? "h-72 min-w-0 sm:h-96" : "h-56 min-w-0"}>
                <ResponsiveContainer
                    width="100%"
                    height="100%"
                >
                    <AreaChart
                        data={data.daily}
                        margin={{ top: 8, right: 24, bottom: 0, left: 0 }}
                    >
                        <defs>
                            <linearGradient
                                id={gradientId}
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                            >
                                <stop
                                    offset="0%"
                                    stopColor={color}
                                    stopOpacity={0.25}
                                />
                                <stop
                                    offset="100%"
                                    stopColor={color}
                                    stopOpacity={0.025}
                                />
                            </linearGradient>
                        </defs>
                        <CartesianGrid
                            vertical={false}
                            stroke="var(--border)"
                            strokeDasharray="4 5"
                        />
                        <XAxis
                            dataKey="date"
                            minTickGap={28}
                            tickFormatter={formatDay}
                            tick={axisTick}
                            tickLine={false}
                            axisLine={false}
                            tickMargin={9}
                        />
                        <YAxis
                            allowDecimals={false}
                            width={34}
                            tick={axisTick}
                            tickLine={false}
                            axisLine={false}
                        />
                        <Tooltip
                            isAnimationActive={animate}
                            labelFormatter={formatDay}
                            contentStyle={tooltipStyle}
                            itemStyle={{ color: "var(--popover-foreground)" }}
                            cursor={{ stroke: color, strokeDasharray: "4 4" }}
                        />
                        <Area
                            type="monotone"
                            dataKey={metric}
                            name={label}
                            stroke={color}
                            fill={"url(#" + gradientId + ")"}
                            fillOpacity={1}
                            strokeWidth={1.5}
                            activeDot={{ r: 5, fill: color, stroke: "var(--card)", strokeWidth: 2 }}
                            isAnimationActive={animate}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </>
    );
}

export function SessionsChart({ data }) {
    const animate = useChartMotion();
    const counts = new Map();
    for (const { tool_key, count } of data.sessions.by_tool_and_status) {
        const tool = tool_key || "Unknown tool";
        counts.set(tool, (counts.get(tool) ?? 0) + count);
    }
    const tools = [...counts]
        .map(([tool, count]) => ({ tool, count }))
        .sort((a, b) => b.count - a.count || a.tool.localeCompare(b.tool));
    const visible = tools.slice(0, 6);
    return (
        <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-4xl font-semibold tracking-tight tabular-nums">
                        {number.format(data.sessions.count)}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Total sessions{tools.length > visible.length ? " · Top 6 tools below" : ""}
                    </p>
                </div>
                <p className="text-sm text-muted-foreground">
                    {formatDay(data.date_from)} – {formatDay(data.date_to)}
                </p>
            </div>
            {visible.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">
                    No AI sessions in this date range.
                </p>
            ) : (
                <div className="h-72 min-w-0 sm:h-96">
                    <ResponsiveContainer
                        width="100%"
                        height="100%"
                    >
                        <BarChart
                            data={visible}
                            layout="vertical"
                            margin={{ top: 8, right: 14, bottom: 0, left: 0 }}
                        >
                            <CartesianGrid
                                horizontal={false}
                                stroke="var(--border)"
                                strokeDasharray="4 5"
                            />
                            <XAxis
                                type="number"
                                allowDecimals={false}
                                tick={axisTick}
                                tickLine={false}
                                axisLine={false}
                            />
                            <YAxis
                                type="category"
                                dataKey="tool"
                                width={92}
                                tick={axisTick}
                                tickLine={false}
                                axisLine={false}
                                tickFormatter={(value) =>
                                    formatTool(value).length > 14
                                        ? formatTool(value).slice(0, 13) + "…"
                                        : formatTool(value)
                                }
                            />
                            <Tooltip
                                isAnimationActive={animate}
                                labelFormatter={formatTool}
                                contentStyle={tooltipStyle}
                                itemStyle={{ color: "var(--popover-foreground)" }}
                                cursor={{ fill: "var(--muted)", opacity: 0.55 }}
                            />
                            <Bar
                                dataKey="count"
                                name="Sessions"
                                fill="var(--primary)"
                                radius={[0, 7, 7, 0]}
                                maxBarSize={34}
                                isAnimationActive={animate}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            )}
        </>
    );
}
