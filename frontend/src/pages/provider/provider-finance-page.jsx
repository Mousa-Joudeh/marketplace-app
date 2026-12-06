import { useOutletContext, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { formatBookingValue } from "@/features/provider/overview/utils/provider-overview-model.js";
import { providerReporting } from "@/features/provider/reporting/api/provider-reporting.api.js";
import { ProviderReportPeriod } from "@/features/provider/reporting/components/provider-report-period.jsx";
import { ProviderReportExport } from "@/features/provider/reporting/components/provider-report-export.jsx";
import { periodFilters, reportPeriod } from "@/features/provider/reporting/utils/provider-reporting-model.js";

export function Component() {
	const { user, onDenied } = useOutletContext();
	const [params, setParams] = useSearchParams();
	const range = reportPeriod(params);
	const { period } = range;
	const summary = useQuery({
		queryKey: [...workspaceKey(user.id), "finance", period],
		queryFn: async ({ signal }) => {
			const { data } = await providerReporting.finance(period, signal);
			if (
				data?.from !== period.date_from ||
				data?.until !== period.date_to ||
				data?.timezone !== "Asia/Amman" ||
				data?.currency !== "JOD" ||
				!/^\d+\.\d{3}$/.test(data.booking_value) ||
				!Number.isSafeInteger(data.booking_count)
			) {
				throw new Error("The finance summary did not match the selected period.");
			}
			return data;
		},
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, summary.error);
	if (denied) return null;

	return (
		<div className="mx-auto grid max-w-screen-2xl min-w-0 gap-6">
			<PageHeading
				title="Finance"
				description="JOD booking value for confirmed or completed bookings, grouped by confirmation date."
			/>
			<div className="flex flex-wrap items-start gap-3">
				<ProviderReportPeriod
					{...range}
					onChange={(next) => setParams(periodFilters(next))}
				/>
				<ProviderReportExport
					key={[user.id, period.date_from, period.date_to].join(":")}
					period={period}
					onDenied={onDenied}
					finance
				/>
			</div>
			{summary.isPending && (
				<Skeleton
					className="h-32"
					role="status"
					aria-label="Loading finance summary"
				/>
			)}
			{summary.isError && (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-2 text-sm"
				>
					<p>Could not load the finance summary.</p>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => summary.refetch()}
					>
						Retry summary
					</Button>
				</div>
			)}
			{summary.isSuccess && (
				<section
					aria-label="Finance summary"
					className="grid gap-3 sm:grid-cols-3"
				>
					{[
						["Booking value", formatBookingValue(summary.data.booking_value)],
						["Qualifying bookings", summary.data.booking_count.toLocaleString()],
						["Settlement status", "Unavailable"],
					].map(([label, value]) => (
						<Card
							key={label}
							className="min-w-0"
						>
							<CardHeader>
								<CardTitle>{label}</CardTitle>
							</CardHeader>
							<CardContent>
								<p className="text-xl font-semibold break-words tabular-nums">{value}</p>
							</CardContent>
						</Card>
					))}
					{summary.data.booking_count === 0 && (
						<p className="text-muted-foreground text-sm sm:col-span-3">
							No qualifying bookings were confirmed in this period.
						</p>
					)}
				</section>
			)}
		</div>
	);
}
