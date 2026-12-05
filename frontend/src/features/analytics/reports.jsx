import { PageHeading } from "@/components/layout/page-heading";
import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import moment from "moment";
import { admin } from "@/services/admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FilterField } from "@/components/layout/filter-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { columnLabel } from "@/features/resources/resources";

const BookingChart = lazy(() => import("@/features/dashboard/booking-chart"));

function RangeForm({ onApply, action, busy, disabled }) {
	const [start, setStart] = useState("");
	const [end, setEnd] = useState("");
	const days = moment.utc(end).diff(moment.utc(start), "days") + 1;
	const error =
		start || end
			? !start || !end
				? "Choose both dates."
				: days < 1 || days > 90
					? "Choose a date range of 1 to 90 days."
					: ""
			: "";
	return (
		<form
			className="flex flex-wrap items-end gap-(--form-gap-tight)"
			onSubmit={(event) => {
				event.preventDefault();
				if (!error) onApply(start ? { date_from: start, date_to: end } : {});
			}}
		>
			<FilterField
				id="report-start"
				label="From"
				className="w-full sm:w-40"
			>
				<Input
					id="report-start"
					type="date"
					value={start}
					onChange={(event) => setStart(event.target.value)}
				/>
			</FilterField>
			<FilterField
				id="report-end"
				label="To"
				className="w-full sm:w-40"
			>
				<Input
					id="report-end"
					type="date"
					value={end}
					onChange={(event) => setEnd(event.target.value)}
				/>
			</FilterField>
			<Button
				type="submit"
				disabled={busy || disabled || Boolean(error)}
			>
				{busy ? "Loading…" : action}
			</Button>
			{error && (
				<p
					role="alert"
					className="text-destructive w-full text-sm"
				>
					{error}
				</p>
			)}
			<p className="text-muted-foreground w-full text-sm">Default range is 30 days in Asia/Amman.</p>
		</form>
	);
}

function Totals({ values }) {
	return (
		<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
			{Object.entries(values).map(([name, value]) => (
				<Card
					key={name}
					size="sm"
				>
					<CardContent>
						<p className="text-muted-foreground text-sm">{columnLabel(name)}</p>
						<p className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString()}</p>
					</CardContent>
				</Card>
			))}
		</div>
	);
}

function GroupsTable({ title, fields, rows }) {
	return (
		<Card>
			<CardHeader>
				<h2 className="font-semibold">{title}</h2>
			</CardHeader>
			<CardContent>
				{rows.length ? (
					<Table>
						<TableHeader>
							<TableRow>
								{fields.map((field) => (
									<TableHead key={field}>{columnLabel(field)}</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map((row) => (
								<TableRow key={row[fields[0]] + ":" + row[fields[1]]}>
									{fields.map((field) => (
										<TableCell key={field}>{row[field] ?? "—"}</TableCell>
									))}
								</TableRow>
							))}
						</TableBody>
					</Table>
				) : (
					<p className="text-muted-foreground text-sm">No activity in this range.</p>
				)}
			</CardContent>
		</Card>
	);
}

export function ReportsPage({ operations = false }) {
	const [range, setRange] = useState({});
	const query = useQuery({
		queryKey: [operations ? "ai-operations" : "analytics", range],
		queryFn: ({ signal }) => (operations ? admin.operations(signal, range) : admin.analytics(signal, range)),
	});
	const report = query.data;
	return (
		<section className="space-y-5">
			<PageHeading
				title={operations ? "AI operations" : "Analytics"}
				description={
					operations
						? "Monitor AI sessions, token usage, and subscription starts."
						: "Track page visits and new bookings over a date range."
				}
			/>
			<RangeForm
				action="Apply dates"
				busy={query.isFetching}
				onApply={setRange}
			/>
			{query.isPending ? (
				<Skeleton className="h-60" />
			) : query.isError ? (
				<div
					role="alert"
					className="space-y-3"
				>
					<p>{query.error.message}</p>
					<Button onClick={() => query.refetch()}>Retry</Button>
				</div>
			) : (
				<>
					{operations ? (
						<>
							<Totals
								values={{
									ai_sessions: report.sessions.count,
									input_tokens: report.sessions.input_tokens ?? 0,
									output_tokens: report.sessions.output_tokens ?? 0,
									subscription_starts: report.subscriptions_started.count,
								}}
							/>
							<GroupsTable
								title="Usage by tool and status"
								fields={["tool_key", "status", "count", "input_tokens", "output_tokens"]}
								rows={report.sessions.by_tool_and_status}
							/>
							<GroupsTable
								title="Subscription starts by plan and status"
								fields={["plan_code", "status", "count"]}
								rows={report.subscriptions_started.by_plan_and_status}
							/>
						</>
					) : (
						<>
							<Totals values={report.totals} />
							<div className="grid gap-4 xl:grid-cols-2">
								{["page_visits", "new_bookings"].map((metric) => (
									<Card
										key={metric}
										className="min-w-0"
									>
										<CardHeader>
											<h2 className="font-semibold">{columnLabel(metric)}</h2>
										</CardHeader>
										<CardContent>
											<Suspense fallback={<Skeleton className="h-56" />}>
												<BookingChart
													data={report}
													metric={metric}
												/>
											</Suspense>
										</CardContent>
									</Card>
								))}
							</div>
						</>
					)}
				</>
			)}
		</section>
	);
}

export function InsightsPage() {
	const mutation = useMutation({ mutationFn: (range) => admin.insights(range) });
	const [clock, setClock] = useState(Date.now);
	const retryAt = mutation.error?.retryAt;
	useEffect(() => {
		if (!retryAt) return;
		const timer = setTimeout(() => setClock(Date.now()), Math.max(0, retryAt - Date.now()) + 10);
		return () => clearTimeout(timer);
	}, [retryAt]);
	const data = mutation.data;
	return (
		<section className="space-y-5">
			<PageHeading
				title="AI insights"
				description="Generate an activity report with observations and recommended actions."
			/>
			<RangeForm
				action="Generate report"
				busy={mutation.isPending}
				disabled={Boolean(retryAt && retryAt > clock)}
				onApply={(range) => mutation.mutate(range)}
			/>
			{mutation.isPending && <Skeleton className="h-48" />}
			{mutation.isError && (
				<p
					role="alert"
					className="text-destructive"
				>
					{mutation.error.message}
				</p>
			)}
			{data?.status === "no_data" && (
				<p className="rounded-xl border p-5">There is no activity to analyze in this date range.</p>
			)}
			{data?.insights && (
				<Card>
					<CardHeader>
						<h2 className="font-semibold">
							Report · {data.report.date_from} to {data.report.date_to}
						</h2>
					</CardHeader>
					<CardContent
						lang="ar"
						dir="rtl"
						className="space-y-4"
					>
						<p>{data.insights.summary}</p>
						{[
							["الملاحظات", data.insights.observations],
							["الإجراءات المقترحة", data.insights.recommended_actions],
						].map(([title, items]) => (
							<div key={title}>
								<h3 className="font-semibold">{title}</h3>
								<ul className="list-disc ps-5">
									{items.map((item, index) => (
										<li key={index}>{item}</li>
									))}
								</ul>
							</div>
						))}
					</CardContent>
				</Card>
			)}
		</section>
	);
}
