import { PageHeading } from "@/components/layout/page-heading";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import moment from "moment";
import { admin } from "@/services/admin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { readPage, readPageSize, RecordPagination } from "@/components/data-display/record-pagination";
import { downloadCsv } from "@/lib/download-csv";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { FilterField } from "@/components/layout/filter-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { RecordLink, RecordMenu, RecordSheet, useRecordSheet } from "@/features/resources/record-sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const queues = [
	{ value: "past_start_pending_bookings", label: "Past-start pending bookings" },
	{ value: "upcoming_pending_bookings", label: "Upcoming pending bookings" },
	{ value: "pending_providers", label: "Pending provider applications" },
];
const dateFormat = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Amman",
});
const formatDate = (value) => (value && moment(value).isValid() ? dateFormat.format(moment(value).toDate()) : "—");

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

function Panel({ title, children }) {
	return (
		<Card className="min-w-0">
			<CardHeader>
				<h2 className="font-semibold">{title}</h2>
			</CardHeader>
			<CardContent>{children}</CardContent>
		</Card>
	);
}

function Records({ kind, headers, rows, empty, selection }) {
	const sheet = useRecordSheet();
	if (!rows.length) return <p className="text-muted-foreground py-6 text-sm">{empty}</p>;
	return (
		<>
			<RecordSheet
				record={sheet.record}
				onClose={sheet.close}
			/>
			<Table>
				<TableHeader>
					<TableRow>
						{selection && (
							<TableHead className="w-11">
								<Checkbox
									aria-label="Select all queue records on this page"
									checked={selection.ids.size === rows.length}
									indeterminate={selection.ids.size > 0 && selection.ids.size < rows.length}
									onCheckedChange={(checked) =>
										selection.set(checked ? new Set(rows.map((row) => row.id)) : new Set())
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
							className={selection?.ids.has(id) ? "bg-primary/8 hover:bg-primary/12" : undefined}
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
									{index === 0 ? (
										<RecordLink
											kind={kind}
											id={id}
											name={name}
											onOpen={sheet.open}
										/>
									) : (
										cell
									)}
								</TableCell>
							))}
							<TableCell className="text-right">
								<RecordMenu
									kind={kind}
									id={id}
									name={name}
									onOpen={sheet.open}
								/>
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
				<div className="bg-primary/8 mb-3 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm">
					<span className="text-primary font-medium">{selected.length} selected</span>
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
						: type === "past_start_pending_bookings"
							? "No pending bookings have passed their start time."
							: "No pending bookings start in the next 24 hours."
				}
				rows={rows.map((row) => ({
					id: row.id,
					name: providers ? row.display_name : row.reference,
					cells: providers
						? [row.display_name, row.city ?? "—", formatDate(row.created_at)]
						: [row.reference, row.status, formatDate(row.starts_at)],
				}))}
			/>
		</>
	);
}

export function WorkQueuePage() {
	const [params, setParams] = useSearchParams();
	const type = queues.find((queue) => queue.value === params.get("type"))?.value ?? "pending_providers";
	const page = readPage(params.get("page"));
	const size = readPageSize(params.get("size"));
	const asOf = params.get("as_of");
	const filters = { type, page, per_page: size, ...(asOf ? { as_of: asOf } : {}) };
	const query = useQuery({
		queryKey: ["work-queue", "smart", filters],
		queryFn: ({ signal }) => admin.smartQueue(filters, signal),
	});
	const changePage = (next, nextSize = size) => {
		const snapshot = query.data?.as_of;
		setParams({
			type,
			page: String(next),
			size: String(nextSize),
			...(snapshot ? { as_of: snapshot } : {}),
		});
	};
	return (
		<div className="space-y-5">
			<PageHeading
				title="Work queue"
				description="Review pending provider applications and bookings that need attention."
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
						<ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 pb-3 text-sm">
							{queues.map(({ value, label }) => (
								<li key={value}>
									{label} ({data.counts.by_type[value].toLocaleString()})
								</li>
							))}
						</ul>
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
