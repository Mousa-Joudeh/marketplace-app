import { useQuery } from "@tanstack/react-query";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getKpiTrend, readOverviewReport } from "@/features/dashboard/api/overview.api";
import { KpiTrend } from "@/features/dashboard/components/overview-kpi-card";
import { providerComparison } from "./resources";

const metrics = [
	{ id: "pending_providers", label: "Pending approvals", definition: "Provider profiles awaiting approval." },
	{
		id: "approved_active_providers",
		label: "Approved and active",
		definition: "Approved provider profiles with an active provider account.",
	},
	{
		id: "new_provider_profiles",
		label: "New provider profiles",
		definition: "Existing provider profiles created during the reporting period.",
		period: true,
		trend_chart_id: "provider_growth_trend",
	},
	{
		id: "providers_receiving_bookings",
		label: "Providers receiving bookings",
		definition: "Distinct provider profiles with a booking created during the reporting period.",
		period: true,
	},
];
const selection = { kpi_ids: metrics.map(({ id }) => id), chart_widget_ids: [] };
const format = new Intl.NumberFormat();
function ProviderKpi({ metric, report, loading }) {
	const reading = report?.kpis?.[metric.id];
	const available = reading?.state === "available" && Number.isFinite(reading.value);
	const comparison = available && metric.period ? providerComparison(reading.comparison) : null;
	const period = report?.period;
	const points = getKpiTrend(report, metric)?.points ?? [];
	const showTrend = available && points.filter(({ value }) => Number.isFinite(value)).length >= 2;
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
								className="text-muted-foreground size-6"
								aria-label={metric.label + " definition"}
							/>
						}
					>
						<HugeiconsIcon
							icon={InformationCircleIcon}
							aria-hidden="true"
						/>
					</TooltipTrigger>
					<TooltipContent className="block">
						<p>{metric.definition}</p>
						{metric.period ? (
							<p>
								{period
									? `${period.date_from} to ${period.date_to} · ${period.timezone}${period.is_partial ? " · Today in progress" : ""}`
									: "Last 30 calendar days · Asia/Amman"}
							</p>
						) : (
							<p>Current snapshot{report?.as_of ? ` · ${report.as_of}` : ""}</p>
						)}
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
						{available ? format.format(reading.value) : <span aria-label="Unavailable">—</span>}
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
			<p className="text-muted-foreground text-xs">{metric.period ? "Last 30 days" : "Current snapshot"}</p>
		</div>
	);
}

export function ProviderKpiStrip() {
	const report = useQuery({
		queryKey: ["dashboard", "providers-kpis"],
		queryFn: ({ signal }) => readOverviewReport({ compare: "1" }, selection, signal),
		staleTime: 60_000,
	});
	return (
		<section
			aria-label="Provider metrics"
			aria-busy={report.isPending}
			className="bg-card rounded-xl border"
		>
			<div className="bg-border grid grid-cols-1 gap-px overflow-hidden rounded-[inherit] sm:grid-cols-2 lg:grid-cols-4">
				{metrics.map((metric) => (
					<ProviderKpi
						key={metric.id}
						metric={metric}
						report={report.data}
						loading={report.isPending}
					/>
				))}
			</div>
			{report.isError && (
				<div
					role="alert"
					className="flex items-center justify-between gap-2 border-t px-4 py-2 text-sm"
				>
					Provider metrics could not be refreshed.
					<Button
						size="sm"
						variant="outline"
						onClick={() => report.refetch()}
					>
						Retry metrics
					</Button>
				</div>
			)}
		</section>
	);
}
