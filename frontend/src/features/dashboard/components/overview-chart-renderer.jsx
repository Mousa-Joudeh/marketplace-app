import { useId } from "react";
import {
	Area,
	Bar,
	CartesianGrid,
	Cell,
	ComposedChart,
	Line,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { formatChartValue } from "../utils/overview-chart-model";
import { OverviewChartTooltip } from "./overview-chart-tooltip";

const axis = {
	stroke: "var(--muted-foreground)",
	tickLine: false,
	axisLine: false,
	fontSize: 11,
};
const compactNumber = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const ticks = (value) => (Number.isFinite(value) ? compactNumber.format(value) : "");

function SeriesLegend({ entries }) {
	return (
		<ul
			aria-label="Series legend"
			className="text-muted-foreground flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs"
		>
			{entries.map(({ key, color, label, period }) => (
				<li
					key={key}
					className="flex items-center gap-2"
				>
					<span
						aria-hidden="true"
						className={"w-4 border-t-2 " + (period === "previous" ? "border-dashed" : "")}
						style={{ borderColor: color }}
					/>
					{label}
				</li>
			))}
		</ul>
	);
}

function CompositionChart({ type, model, large }) {
	const previous = model.entries.find(({ period }) => period === "previous");
	const current = model.entries.find(({ period }) => period === "current");
	return (
		<div className="grid min-w-0 flex-1 items-center gap-3 @[32rem]:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
			<div className={`relative min-w-0 self-stretch ${large ? "min-h-56 sm:min-h-64" : "h-48"}`}>
				<ResponsiveContainer
					className="absolute inset-0"
					width="100%"
					height="100%"
					minWidth={0}
				>
					<PieChart accessibilityLayer>
						<Pie
							data={model.shares}
							nameKey="label"
							dataKey="value"
							fill="var(--primary)"
							innerRadius={type === "donut" ? "62%" : 0}
							outerRadius="86%"
							paddingAngle={2}
							stroke="var(--card)"
							strokeWidth={1}
							isAnimationActive={false}
						>
							{model.shares.map((row) => (
								<Cell
									key={row.id}
									fill={row.color}
								/>
							))}
						</Pie>
						<Tooltip content={<OverviewChartTooltip entries={model.entries} />} />
					</PieChart>
				</ResponsiveContainer>
				{type === "donut" && (
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 grid place-content-center text-center"
					>
						<strong className="text-xl tabular-nums">{formatChartValue(model.total)}</strong>
						<span className="text-muted-foreground text-xs">Total</span>
					</div>
				)}
			</div>
			<div className="max-h-56 min-w-0 overflow-y-auto">
				<dl
					aria-label="Category totals"
					className="text-muted-foreground flex flex-col gap-2 text-xs"
				>
					{model.rows.map((row) => {
						const share = model.shares.find(({ id }) => id === row.id);
						return (
							<div
								key={row.id}
								className="flex items-baseline justify-between gap-3"
							>
								<dt className="flex min-w-0 items-baseline gap-2 break-words">
									{share && (
										<span
											aria-hidden="true"
											className="size-2 shrink-0 rounded-sm"
											style={{ background: share.color }}
										/>
									)}
									{row.label}
								</dt>
								<dd className="text-foreground shrink-0 text-right font-medium tabular-nums">
									{formatChartValue(row[current?.key])}
									{previous && (
										<span className="text-muted-foreground block font-normal">
											Prior {formatChartValue(row[previous.key])}
										</span>
									)}
								</dd>
							</div>
						);
					})}
				</dl>
			</div>
		</div>
	);
}

export function OverviewChartRenderer({ type, model, large, formatValue }) {
	const uid = useId().replace(/[^a-z0-9-]/gi, "");
	if (["pie", "donut"].includes(type)) {
		if (!(model.total > 0))
			return <p className="text-muted-foreground py-8 text-sm">No positive total for a share chart.</p>;
		return (
			<CompositionChart
				type={type}
				model={model}
				large={large}
			/>
		);
	}

	const horizontal = type === "horizontal_bar";
	const horizontalHeight = Math.max(190, model.rows.length * (model.entries.length > 1 ? 35 : 25) + 24);
	return (
		<div className="flex min-w-0 flex-1 flex-col gap-3">
			<SeriesLegend entries={model.entries} />
			<div
				className={
					horizontal ? "flex min-w-0 flex-auto flex-col overflow-y-auto" : "flex min-w-0 flex-1 flex-col"
				}
				style={horizontal ? { height: Math.min(horizontalHeight, 320) } : undefined}
			>
				<div
					className={`relative flex-1 ${large ? "min-h-64 sm:min-h-72" : "min-h-52"}`}
					style={horizontal ? { minHeight: horizontalHeight } : undefined}
				>
					<ResponsiveContainer
						className="absolute inset-0"
						width="100%"
						height="100%"
						minWidth={0}
					>
						<ComposedChart
							data={model.rows}
							layout={horizontal ? "vertical" : "horizontal"}
							margin={{ top: 8, right: 12, bottom: 2, left: 0 }}
							accessibilityLayer
							barGap={3}
						>
							<defs>
								{model.entries.map(({ key, color }) => (
									<linearGradient
										key={key}
										id={uid + key}
										x1="0"
										x2="0"
										y1="0"
										y2="1"
									>
										<stop
											offset="0%"
											stopColor={color}
											stopOpacity={0.19}
										/>
										<stop
											offset="100%"
											stopColor={color}
											stopOpacity={0.015}
										/>
									</linearGradient>
								))}
								<pattern
									id={uid + "stripe"}
									width="6"
									height="6"
									patternUnits="userSpaceOnUse"
									patternTransform="rotate(45)"
								>
									<rect
										width="6"
										height="6"
										fill="var(--muted)"
									/>
									<line
										x1="0"
										x2="0"
										y1="0"
										y2="6"
										stroke="var(--muted-foreground)"
										strokeWidth="2"
									/>
								</pattern>
							</defs>
							<CartesianGrid
								horizontal={!horizontal}
								vertical={horizontal}
								stroke="var(--border)"
								strokeDasharray="3 4"
							/>
							<XAxis
								{...axis}
								type={horizontal ? "number" : "category"}
								dataKey={horizontal ? undefined : "label"}
								tickFormatter={horizontal ? ticks : undefined}
								minTickGap={24}
							/>
							<YAxis
								{...axis}
								type={horizontal ? "category" : "number"}
								dataKey={horizontal ? "label" : undefined}
								tickFormatter={
									horizontal
										? (value) => (value.length > 19 ? value.slice(0, 18) + "…" : value)
										: ticks
								}
								width={horizontal ? 112 : 42}
								allowDecimals={Boolean(formatValue)}
							/>
							<Tooltip
								content={
									<OverviewChartTooltip
										entries={model.entries}
										isDate={model.isDate}
										formatValue={formatValue}
									/>
								}
							/>
							{model.entries.map(({ key, color, label, period }) => {
								const props = { dataKey: key, name: label, isAnimationActive: false };
								if (type === "area" && period === "current") {
									return (
										<Area
											key={key}
											{...props}
											type="monotone"
											stroke={color}
											strokeWidth={1.8}
											fill={"url(#" + uid + key + ")"}
											dot={model.rows.length < 3}
											connectNulls={false}
										/>
									);
								}
								if (type === "line" || type === "area") {
									return (
										<Line
											key={key}
											{...props}
											type="monotone"
											stroke={color}
											strokeWidth={1.8}
											strokeDasharray={period === "previous" ? "5 4" : undefined}
											dot={model.rows.length < 3}
											connectNulls={false}
										/>
									);
								}
								return (
									<Bar
										key={key}
										{...props}
										fill={period === "previous" ? "url(#" + uid + "stripe)" : color}
										maxBarSize={horizontal ? 13 : 27}
										radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
									/>
								);
							})}
						</ComposedChart>
					</ResponsiveContainer>
				</div>
			</div>
		</div>
	);
}
