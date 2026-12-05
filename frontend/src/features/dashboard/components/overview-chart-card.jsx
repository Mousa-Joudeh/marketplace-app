import { useMemo, useRef, useState } from "react";
import { Analytics01Icon, Calendar03Icon, ChartHistogramIcon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { overviewDestination } from "../api/overview.api";
import { buildChartModel, chartTypeLabels, formatChartValue } from "../utils/overview-chart-model";
import { BookingCreationHeatmap } from "./booking-creation-heatmap";
import { OverviewChartRenderer } from "./overview-chart-renderer";

function Summary({ model, scope }) {
	if (model.total === null) return null;
	return (
		<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
			<strong className="text-2xl font-semibold tracking-tight tabular-nums">
				{formatChartValue(model.total)}
			</strong>
			{scope === "period" && model.previousTotal !== null && (
				<span className="text-muted-foreground text-xs tabular-nums">
					Previous period {formatChartValue(model.previousTotal)}
				</span>
			)}
		</div>
	);
}

function DateContext({ scope, period }) {
	if (scope === "snapshot") return <p className="text-muted-foreground text-xs">Current snapshot</p>;
	if (scope === "lifetime") return <p className="text-muted-foreground text-xs">Lifetime total</p>;
	return (
		<div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
			<span className="inline-flex items-center gap-1">
				<HugeiconsIcon
					icon={Calendar03Icon}
					size={13}
					aria-hidden="true"
				/>
				{period.date_from} – {period.date_to}
				{period.is_partial ? " · Partial" : ""}
			</span>
			{period.previous && (
				<span>
					Prior {period.previous.date_from} – {period.previous.date_to}
					{period.previous.is_partial ? " · Partial" : ""}
				</span>
			)}
		</div>
	);
}

function ChartValues({ title, model, open, onOpenChange, resolveDestination, finalFocus }) {
	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
		>
			<DialogContent
				className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-xl"
				finalFocus={finalFocus}
			>
				<div className="flex flex-col gap-1">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>Chart values and available record links.</DialogDescription>
				</div>
				<div className="min-h-0 overflow-auto">
					<table className="w-full border-collapse text-left text-xs">
						<thead className="bg-popover sticky top-0">
							<tr>
								{["Date or category", "Series", "Value", "Records"].map((label) => (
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
								model.entries.flatMap((entry) => {
									const point = row.points[entry.key];
									if (!point) return [];
									const destination = overviewDestination(point.drill_down, resolveDestination);
									const label = model.isDate ? point.key : row.label;
									return (
										<tr
											key={row.id + ":" + entry.key}
											className="border-b last:border-b-0"
										>
											<td className="p-2">{label}</td>
											<td className="p-2">{entry.label}</td>
											<td className="p-2 tabular-nums">{formatChartValue(point.value)}</td>
											<td className="p-2">
												{destination ? (
													<Link
														to={destination}
														aria-label={"View records for " + label + ", " + entry.label}
														className="focus-visible:outline-ring rounded-sm underline underline-offset-2 focus-visible:outline-2"
													>
														View records
													</Link>
												) : (
													"—"
												)}
											</td>
										</tr>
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

function ChartControls({ choices, type, onChange, title }) {
	if (choices.length < 2) return null;
	return (
		<Select
			value={type}
			onValueChange={onChange}
			items={choices.map((value) => ({ value, label: chartTypeLabels[value] }))}
		>
			<SelectTrigger
				aria-label={"Visualization for " + title}
				size="sm"
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent alignItemWithTrigger={false}>
				<SelectGroup>
					{choices.map((value) => (
						<SelectItem
							key={value}
							value={value}
						>
							{chartTypeLabels[value]}
						</SelectItem>
					))}
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}

export function OverviewChartCard({ definition, chart, period, failed, large, resolveDestination }) {
	const model = useMemo(() => buildChartModel(definition, chart), [definition, chart]);
	const [requestedType, setRequestedType] = useState(null);
	const [dataOpen, setDataOpen] = useState(false);
	const overflow = useRef(null);
	const type = model.types.includes(requestedType) ? requestedType : model.types[0];
	const scope = chart?.scope ?? definition.scope ?? "period";
	const hasValues = model.hasData && !model.isHeatmap;
	const Icon = model.isHeatmap ? ChartHistogramIcon : Analytics01Icon;

	return (
		<Card
			data-slot="overview-chart-card"
			data-chart-id={definition.id}
			className={`@container min-w-0 gap-0 border py-0 shadow-none ring-0 ${large ? "flex-1" : ""}`}
		>
			<div className="flex min-w-0 flex-col gap-2 border-b px-4 py-3">
				<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
					<h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
						<HugeiconsIcon
							icon={Icon}
							size={17}
							className="text-primary shrink-0"
							aria-hidden="true"
						/>
						{definition.label}
					</h3>
					<div className="flex min-w-0 items-center gap-1.5">
						{chart && (
							<ChartControls
								choices={model.types}
								type={type}
								onChange={setRequestedType}
								title={definition.label}
							/>
						)}
						{hasValues && (
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											ref={overflow}
											variant="outline"
											size="icon-sm"
											aria-label={"Options for chart " + definition.label}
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
									className="min-w-40"
								>
									<DropdownMenuGroup>
										<DropdownMenuItem onClick={() => setDataOpen(true)}>
											View chart data
										</DropdownMenuItem>
									</DropdownMenuGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						)}
					</div>
				</div>
				<Summary
					model={model}
					scope={scope}
				/>
				<DateContext
					scope={scope}
					period={period}
				/>
			</div>
			<div className={large ? "flex min-w-0 flex-1 flex-col justify-center p-4" : "min-w-0 p-4"}>
				{!chart && !failed ? (
					<Skeleton
						className={large ? "min-h-72 flex-1" : "h-52"}
						aria-label="Loading chart"
					/>
				) : !model.hasData ? (
					<p
						role={failed || chart?.state === "error" ? "alert" : "status"}
						className="text-muted-foreground grid min-h-40 place-content-center text-center text-sm"
					>
						{failed || chart?.state === "error"
							? "Could not load chart data."
							: chart?.state === "unavailable"
								? "Chart data is unavailable."
								: "No data points for this selection."}
					</p>
				) : model.isHeatmap ? (
					<BookingCreationHeatmap
						readings={model.heatmap}
						period={period}
					/>
				) : (
					<OverviewChartRenderer
						type={type}
						model={model}
						large={large}
					/>
				)}
				{model.hasData && model.partialData && (
					<p
						role="status"
						className="text-muted-foreground mt-3 text-xs"
					>
						Some series or readings are unavailable.
					</p>
				)}
			</div>
			{model.insight && (
				<p className="bg-primary/8 text-foreground mx-4 mb-4 rounded-md px-3 py-2.5 text-xs">{model.insight}</p>
			)}
			{dataOpen && (
				<ChartValues
					title={definition.label}
					model={model}
					open={dataOpen}
					onOpenChange={setDataOpen}
					finalFocus={overflow}
					resolveDestination={resolveDestination}
				/>
			)}
		</Card>
	);
}
