import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getKpiTrend, readOverviewReport } from "@/features/dashboard/api/overview.api";
import { KpiTrend } from "@/features/dashboard/components/overview-kpi-card";
import { averageReviewRating, providerComparison, resources } from "./resources";

const format = new Intl.NumberFormat();

const ratingFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function ManagementKpi({ metric, reading, report, loading }) {
	const available = Number.isFinite(reading?.value);
	const comparison = available && metric.period ? providerComparison(reading.comparison) : null;
	const period = report?.period;
	const points = getKpiTrend(report, metric)?.points ?? [];
	const showTrend = available && points.filter(({ value }) => Number.isFinite(value)).length >= 2;
	const periodLabel =
		metric.period && period
			? period.date_from + " to " + period.date_to
			: metric.period
				? "Reporting period"
				: "Current snapshot";
	return (
		<div className="bg-card flex min-w-0 flex-col gap-1 p-3 sm:p-4">
			<div className="flex items-center gap-1 text-sm font-medium">
				<h3>{metric.label}</h3>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								className="text-muted-foreground size-6 shrink-0"
								aria-label={metric.label + " definition"}
							/>
						}
					>
						<Info aria-hidden="true" />
					</TooltipTrigger>
					<TooltipContent className="block">
						<p>{metric.definition}</p>
						<p>
							{periodLabel}
							{metric.period && period && " · " + period.timezone}
						</p>
						{metric.period && period?.is_partial && <p>Today in progress</p>}
						{comparison !== null && period?.previous && (
							<p>
								Previous period {period.previous.date_from} to {period.previous.date_to}. Count{" "}
								{format.format(reading.comparison.value)}.
							</p>
						)}
					</TooltipContent>
				</Tooltip>
			</div>
			<div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1">
				{loading ? (
					<Skeleton className="h-6 w-12" />
				) : (
					<span className="text-xl font-semibold tabular-nums lg:text-2xl">
						{available ? (
							(metric.average ? ratingFormat : format).format(reading.value)
						) : (
							<span aria-label="Unavailable">—</span>
						)}
					</span>
				)}
				{comparison !== null && (
					<span
						className="text-muted-foreground text-xs tabular-nums"
						aria-label={comparison + " versus previous period"}
					>
						{comparison}
					</span>
				)}
				{showTrend && (
					<div className="min-w-16 flex-1">
						<KpiTrend points={points} />
					</div>
				)}
			</div>
			<p className="text-muted-foreground text-xs">{periodLabel}</p>
		</div>
	);
}

export function ManagementKpiStrip({ account, kind, metrics, snapshots, ratings = [] }) {
	const ids = metrics.flatMap(({ id }) => (id ? [id] : []));
	const report = useQuery({
		queryKey: ["dashboard", "management-kpis", account, kind, ids],
		queryFn: ({ signal }) => readOverviewReport({ compare: "1" }, { kpi_ids: ids, chart_widget_ids: [] }, signal),
		enabled: ids.length > 0,
		staleTime: 30_000,
	});
	const sources = new Map(
		metrics.filter(({ id, average }) => !id && !average).map(({ label }, index) => [label, snapshots[index]]),
	);
	const average =
		!snapshots[0]?.isError && !ratings.some((query) => query.isError)
			? averageReviewRating(
					snapshots[0]?.data?.total,
					ratings.map((query) => query.data?.total),
				)
			: null;
	const failed = [...snapshots, ...ratings, report].filter(({ isError }) => isError);
	return (
		<section
			aria-label={resources[kind].title + " metrics"}
			className="bg-card rounded-xl border"
		>
			<div
				className={
					"bg-border grid gap-px overflow-hidden rounded-[inherit] sm:grid-cols-2 " +
					(metrics.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4")
				}
			>
				{metrics.map((metric) => {
					const source = sources.get(metric.label);
					const reading = report.data?.kpis?.[metric.id];
					return (
						<ManagementKpi
							key={metric.label}
							metric={metric}
							reading={
								metric.average
									? { value: average }
									: source
										? { value: source.data?.total }
										: reading?.state === "available"
											? reading
											: undefined
							}
							report={report.data}
							loading={
								metric.average
									? snapshots[0]?.isPending || ratings.some((query) => query.isPending)
									: (source?.isPending ?? report.isPending)
							}
						/>
					);
				})}
			</div>
			{failed.length > 0 && (
				<div
					role="alert"
					className="flex items-center justify-between gap-2 border-t px-4 py-2 text-sm"
				>
					Some metrics are unavailable.
					<Button
						variant="outline"
						size="sm"
						onClick={() => failed.forEach((source) => source.refetch())}
					>
						Retry metrics
					</Button>
				</div>
			)}
		</section>
	);
}
