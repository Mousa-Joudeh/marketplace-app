import { useId } from "react";
import {
	AiMagicIcon,
	Analytics01Icon,
	Briefcase01Icon,
	Calendar03Icon,
	MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { overviewDestination } from "../api/overview.api";

const icons = { ai: AiMagicIcon, marketplace: Briefcase01Icon, bookings: Calendar03Icon };
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, signDisplay: "exceptZero" });

export function KpiTrend({ points, expanded, label = "Daily trend for the selected period" }) {
	const gradient = "overview-trend-" + useId();

	return (
		<div
			className={expanded ? "h-full min-h-0 min-w-0" : "h-9 min-w-0"}
			role="img"
			aria-label={label}
		>
			<ResponsiveContainer
				width="100%"
				height="100%"
				minWidth={0}
			>
				<AreaChart
					data={points}
					margin={{ left: 1, right: 1, top: 4, bottom: 0 }}
					accessibilityLayer={false}
				>
					<defs>
						<linearGradient
							id={gradient}
							x1="0"
							x2="0"
							y1="0"
							y2="1"
						>
							<stop
								offset="0%"
								stopColor="var(--primary)"
								stopOpacity={0.2}
							/>
							<stop
								offset="100%"
								stopColor="var(--primary)"
								stopOpacity={0.015}
							/>
						</linearGradient>
					</defs>
					<Area
						type="monotone"
						dataKey="value"
						stroke="var(--primary)"
						strokeWidth={expanded ? 2 : 1.5}
						fill={"url(#" + gradient + ")"}
						isAnimationActive={false}
					/>
				</AreaChart>
			</ResponsiveContainer>
		</div>
	);
}

function KpiHeader({ definition, destination, context }) {
	const tooltipId = useId();
	const Icon = icons[definition.category] ?? Analytics01Icon;
	return (
		<div
			className={
				"flex min-w-0 items-center gap-2 border-b px-4 [.compact_&]:px-3 " + (context ? "min-h-14" : "h-11")
			}
		>
			<HugeiconsIcon
				icon={Icon}
				size={16}
				className="text-primary shrink-0"
				aria-hidden="true"
			/>
			<div className="min-w-0 flex-1">
				<h3 className="truncate text-sm font-medium">
					<Tooltip>
						<TooltipTrigger
							render={
								<button
									type="button"
									aria-describedby={tooltipId}
									className="focus-visible:outline-ring block w-full truncate rounded-sm text-left focus-visible:outline-2"
								/>
							}
						>
							{definition.label}
						</TooltipTrigger>
						<TooltipContent
							id={tooltipId}
							role="tooltip"
							className="whitespace-normal"
						>
							<span>
								<strong>{definition.label}</strong>
								{definition.definition && (
									<>
										<br />
										{definition.definition}
									</>
								)}
							</span>
						</TooltipContent>
					</Tooltip>
				</h3>
				{context && <p className="text-muted-foreground truncate text-xs">{context}</p>}
			</div>
			{destination && (
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label={"Options for " + definition.label}
							/>
						}
					>
						<HugeiconsIcon
							icon={MoreHorizontalIcon}
							aria-hidden="true"
						/>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="end"
						className="min-w-36"
					>
						<DropdownMenuGroup>
							<DropdownMenuItem render={<Link to={destination} />}>View records</DropdownMenuItem>
						</DropdownMenuGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</div>
	);
}

export function OverviewKpiCard({
	definition,
	reading,
	trend,
	period,
	featured,
	expanded,
	placement,
	resolveDestination,
	formatValue = number.format,
	wrapValue = false,
}) {
	const value = reading?.state === "available" && Number.isFinite(reading.value) ? formatValue(reading.value) : null;
	const comparison = reading?.comparison;
	const hasPrevious = comparison?.state === "available" && Number.isFinite(comparison.value);
	const hasComparison = value !== null && hasPrevious && Number.isFinite(comparison.absolute_change);
	const change = hasComparison
		? Number.isFinite(comparison.percent_change)
			? signed.format(comparison.percent_change) + "%"
			: signed.format(comparison.absolute_change)
		: null;
	const context =
		definition.scope === "snapshot"
			? "Current snapshot"
			: definition.scope === "lifetime"
				? "Lifetime total"
				: period.is_partial
					? "Selected period · Partial"
					: "Selected period";
	const unavailable =
		reading?.state === "not_applicable"
			? "Not applicable"
			: reading?.state === "error"
				? "Could not load"
				: "Unavailable";
	const points = trend?.points ?? [];
	const observed = points.filter((point) => Number.isFinite(point.value));
	const hasChart = observed.length >= 2;
	const peak = expanded && hasChart ? Math.max(...observed.map((point) => point.value)) : null;
	const destination = overviewDestination(reading?.drill_down, resolveDestination);

	return (
		<Card
			size="sm"
			data-slot="overview-kpi-card"
			data-kpi-id={definition.id}
			data-expanded={expanded}
			className="flex h-full min-w-0 gap-0 border py-0 shadow-none ring-0"
			style={placement}
			aria-label={featured ? "Featured KPI: " + definition.label : undefined}
		>
			<KpiHeader
				definition={definition}
				destination={destination}
				context={expanded ? context : null}
			/>
			{expanded ? (
				<div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pt-3 pb-4 [.compact_&]:px-3">
					{(hasPrevious || peak !== null) && (
						<dl
							className={
								"text-muted-foreground grid shrink-0 text-center text-xs " +
								(hasPrevious && peak !== null ? "grid-cols-2 divide-x" : "grid-cols-1")
							}
						>
							{hasPrevious && (
								<div className="px-2">
									<dt>Previous period</dt>
									<dd className="text-foreground mt-1 font-medium tabular-nums">
										{formatValue(comparison.value)}
									</dd>
								</div>
							)}
							{peak !== null && (
								<div className="px-2">
									<dt>Highest daily value</dt>
									<dd className="text-foreground mt-1 font-medium tabular-nums">
										{formatValue(peak)}
									</dd>
								</div>
							)}
						</dl>
					)}
					{hasChart && (
						<div className="min-h-0 flex-1 pb-1">
							<KpiTrend
								points={points}
								label={trend?.label}
								expanded
							/>
						</div>
					)}
					<div className={hasChart ? "text-center" : "m-auto text-center"}>
						<p className="text-muted-foreground text-xs">
							{definition.scope === "period" ? "Current period" : context}
						</p>
						<MetricValue
							value={value}
							unavailable={unavailable}
							change={change}
							expanded
							wrapValue={wrapValue}
						/>
					</div>
				</div>
			) : (
				<div className="flex min-h-0 flex-1 flex-col gap-1.5 px-4 pt-2.5 pb-2 [.compact_&]:px-3">
					<div
						data-slot="overview-kpi-value-row"
						className="flex min-h-0 flex-1 items-center gap-3"
					>
						<div className="min-w-0 flex-1">
							<MetricValue
								value={value}
								unavailable={unavailable}
								change={change}
								wrapValue={wrapValue}
							/>
						</div>
						{hasChart && (
							<div className="w-[34%] max-w-28 min-w-12 shrink-0">
								<KpiTrend
									points={points}
									label={trend?.label}
								/>
							</div>
						)}
					</div>
					<p className="text-muted-foreground mt-auto truncate text-xs leading-tight">{context}</p>
				</div>
			)}
		</Card>
	);
}

function MetricValue({ value, unavailable, change, expanded, wrapValue }) {
	return (
		<>
			<p
				data-slot="overview-kpi-value"
				title={value ?? undefined}
				className={
					value === null
						? "text-muted-foreground truncate text-sm"
						: "leading-tight font-semibold tracking-tight tabular-nums " +
							(wrapValue
								? "text-xl wrap-anywhere"
								: expanded
									? "truncate text-[2rem]"
									: "truncate text-[1.75rem]")
				}
			>
				{value ?? unavailable}
			</p>
			{change !== null && (
				<p className="text-muted-foreground truncate text-xs leading-tight tabular-nums">
					<span className="text-foreground font-medium">{change}</span> vs prior
				</p>
			)}
		</>
	);
}
