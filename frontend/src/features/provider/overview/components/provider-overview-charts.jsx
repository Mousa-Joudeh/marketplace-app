import { useState } from "react";
import { Link } from "react-router";
import { bookingDrillDown } from "@/features/provider/bookings/utils/provider-booking-model.js";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { OverviewChartRenderer } from "@/features/dashboard/components/overview-chart-renderer";
import { formatChartValue } from "@/features/dashboard/utils/overview-chart-model";
import { formatBookingValue, providerChart } from "../utils/provider-overview-model.js";

function PeriodLabel({ label, range }) {
	return (
		<span>
			{label} <time dateTime={range.from}>{range.from}</time> – <time dateTime={range.until}>{range.until}</time>
		</span>
	);
}

function ChartValues({ title, model, formatValue, chartId, period }) {
	return (
		<Dialog>
			<DialogTrigger
				render={
					<Button
						variant="outline"
						size="sm"
						aria-label={"View values for " + title}
					/>
				}
			>
				View values
			</DialogTrigger>
			<DialogContent className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-xl">
				<div className="flex flex-col gap-1">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>Values returned for each chart period.</DialogDescription>
				</div>
				<div className="min-h-0 overflow-auto">
					<table className="w-full border-collapse text-left text-xs">
						<thead className="bg-popover sticky top-0">
							<tr>
								{["Date or category", "Series", "Value"].map((label) => (
									<th
										key={label}
										scope="col"
										className="border-b p-2 font-semibold"
									>
										{label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{model.rows.flatMap((row) =>
								model.entries.flatMap(({ key, label }) => {
									const point = row.points[key];
									const [from, until] = point?.range?.split(" – ") ?? [];
									const route = bookingDrillDown(
										chartId,
										chartId === "bookings_created_trend" ? { from, until } : period,
										chartId === "booking_status" ? row.id : undefined,
									);
									return point ? (
										<tr
											key={row.id + ":" + key}
											className="border-b last:border-b-0"
										>
											<td className="p-2">{point.range ?? row.label}</td>
											<td className="p-2">{label}</td>
											<td className="p-2 tabular-nums">
												{point.value === null ? (
													"—"
												) : route ? (
													<Link
														className="underline"
														to={route}
														aria-label={
															"View bookings for " +
															(point.range ?? row.label) +
															", " +
															label
														}
													>
														{formatValue(point.value)}
													</Link>
												) : (
													formatValue(point.value)
												)}
											</td>
										</tr>
									) : (
										[]
									);
								}),
							)}
						</tbody>
					</table>
				</div>
			</DialogContent>
		</Dialog>
	);
}

function ProviderChartCard({ definition, chart, failed, large }) {
	const presentation = chart && providerChart(definition, chart);
	const formatValue = definition.unit === "JOD" ? formatBookingValue : undefined;
	return (
		<Card className="@container min-w-0 gap-3 border shadow-none ring-0">
			<CardHeader>
				<CardTitle>
					<h3>{definition.label}</h3>
				</CardTitle>
				<CardDescription>{definition.definition}</CardDescription>
				{presentation?.model.rows.length > 0 && (
					<CardAction>
						<ChartValues
							title={definition.label}
							model={presentation.model}
							chartId={definition.id}
							period={chart.data.period}
							formatValue={formatValue ?? formatChartValue}
						/>
					</CardAction>
				)}
			</CardHeader>
			<CardContent>
				{failed && <p className="text-muted-foreground">Chart unavailable.</p>}
				{!chart && !failed && (
					<Skeleton
						className="h-56"
						aria-label="Loading chart"
					/>
				)}
				{chart && (
					<>
						<div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
							<PeriodLabel
								label="Current"
								range={chart.data.period}
							/>
							{definition.supports_comparison && chart.comparison && (
								<PeriodLabel
									label="Previous"
									range={chart.comparison.period}
								/>
							)}
						</div>
						{presentation.model.rows.length ? (
							<OverviewChartRenderer
								type={presentation.type}
								model={presentation.model}
								large={large}
								formatValue={formatValue}
							/>
						) : (
							<p className="text-muted-foreground py-8 text-sm">No data for this period.</p>
						)}
					</>
				)}
			</CardContent>
		</Card>
	);
}

export function ProviderOverviewCharts({ definitions, charts, failed, queue }) {
	const [requestedId, setRequestedId] = useState(null);
	const main = definitions.find(({ id }) => id === requestedId) ?? definitions[0];
	const remaining = definitions.filter(({ id }) => id !== main?.id);
	if (!main) return queue;

	function card(definition, large = false) {
		return (
			<ProviderChartCard
				key={definition.id}
				definition={definition}
				chart={charts?.find(({ id }) => id === definition.id)}
				failed={failed}
				large={large}
			/>
		);
	}

	return (
		<div className="flex min-w-0 flex-col gap-6">
			<section
				className="@container flex min-w-0 flex-col gap-3"
				aria-labelledby="provider-performance-title"
			>
				<h2
					id="provider-performance-title"
					className="text-lg font-semibold tracking-tight"
				>
					Business Performance Explorer
				</h2>
				<div className="grid min-w-0 items-start gap-4 @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @2xl:items-stretch">
					<div className="flex min-w-0 flex-col gap-2">
						{definitions.length > 1 && (
							<div className="flex justify-end">
								<Select
									value={main.id}
									onValueChange={setRequestedId}
									items={definitions.map(({ id, label }) => ({ value: id, label }))}
								>
									<SelectTrigger
										aria-label="Main Explorer chart"
										className="max-w-full min-w-0"
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent
										alignItemWithTrigger={false}
										align="end"
									>
										<SelectGroup>
											{definitions.map(({ id, label }) => (
												<SelectItem
													key={id}
													value={id}
												>
													{label}
												</SelectItem>
											))}
										</SelectGroup>
									</SelectContent>
								</Select>
							</div>
						)}
						{card(main, true)}
					</div>
					{queue}
				</div>
			</section>
			{remaining.length > 0 && (
				<section
					className="@container flex min-w-0 flex-col gap-3"
					aria-labelledby="provider-chart-widgets"
				>
					<h2
						id="provider-chart-widgets"
						className="text-lg font-semibold tracking-tight"
					>
						Chart widgets
					</h2>
					<div className="grid min-w-0 gap-4 @3xl:grid-cols-2">
						{remaining.map((definition) => card(definition))}
					</div>
				</section>
			)}
		</div>
	);
}
