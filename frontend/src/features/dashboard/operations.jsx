import { Fragment, useEffect, useEffectEvent, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router";
import { Briefcase01Icon, Calendar03Icon, Download01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown, ArrowDownUp, ArrowUp, Ellipsis } from "lucide-react";
import { PageHeading } from "@/components/layout/page-heading";
import { readPage } from "@/components/data-display/record-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
	Pagination,
	PaginationContent,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from "@/components/ui/pagination";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RecordLink, RecordMenu, RecordSheet, useRecordSheet } from "@/features/resources/record-sheet";
import { downloadCsv } from "@/lib/download-csv";
import { admin } from "@/services/admin";

export const queues = [
	{
		value: "past_start_pending_bookings",
		label: "Past-start pending bookings",
		tone: "bg-destructive/10 text-destructive",
	},
	{
		value: "upcoming_pending_bookings",
		label: "Upcoming pending bookings",
		tone: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	},
	{ value: "pending_providers", label: "Pending provider applications", tone: "bg-muted text-foreground" },
];
const sizes = [10, 25, 50];
const sorts = ["default", "oldest", "newest"];
const sizeOptions = sizes.map((size) => ({ value: String(size), label: String(size) }));
const maxPage = 10_000;
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });
const formatDate = (value) => (value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : "—");

export function readQueueParams(params) {
	const size = Number(params.get("size"));
	const sort = params.get("sort");
	const asOf = params.get("as_of");
	return {
		type: queues.find(({ value }) => value === params.get("type"))?.value ?? queues[0].value,
		page: Math.min(readPage(params.get("page")), maxPage),
		size: sizes.includes(size) ? size : sizes[0],
		search: (params.get("search") ?? "").trim().slice(0, 100),
		sort: sorts.includes(sort) ? sort : "default",
		asOf,
	};
}

export function bookingDuration(startsAt, asOf) {
	const minutes = Math.floor(Math.abs(Date.parse(startsAt) - Date.parse(asOf)) / 60_000);
	if (!Number.isFinite(minutes)) return "—";
	if (!minutes) return "< 1 min";
	const hours = Math.floor(minutes / 60);
	const remainder = minutes % 60;
	return [hours && `${hours} hr`, remainder && `${remainder} min`].filter(Boolean).join(" ");
}

function QueueCards({ type, counts, onChange }) {
	return (
		<div className="grid gap-2 md:grid-cols-3">
			{queues.map(({ value, label, tone }) => (
				<Card
					key={value}
					size="sm"
					className="relative p-0"
				>
					<Button
						type="button"
						variant="ghost"
						aria-pressed={type === value}
						className="aria-pressed:border-primary aria-pressed:bg-primary/5 h-auto w-full flex-1 justify-start gap-3 rounded-xl border border-transparent px-3 py-2 text-left whitespace-normal"
						onClick={() => onChange(value)}
					>
						<span className={`grid size-8 shrink-0 place-items-center rounded-full ${tone}`}>
							<HugeiconsIcon
								icon={value === "pending_providers" ? Briefcase01Icon : Calendar03Icon}
								aria-hidden="true"
							/>
						</span>
						<span className="grid gap-0.5">
							<span className="text-xs">{label}</span>
							{counts ? (
								<span className="text-lg font-semibold tabular-nums">
									{counts[value].toLocaleString()}
								</span>
							) : (
								<span aria-label="Count unavailable">—</span>
							)}
						</span>
					</Button>
				</Card>
			))}
		</div>
	);
}

function QueueSearch({ search, providers, onSearch }) {
	const [draft, setDraft] = useState(search);
	const [previousSearch, setPreviousSearch] = useState(search);
	if (search !== previousSearch) {
		setPreviousSearch(search);
		if (draft.trim() !== search) setDraft(search);
	}
	const applySearch = useEffectEvent(onSearch);
	useEffect(() => {
		if (draft.trim() === search) return;
		const timer = window.setTimeout(() => applySearch(draft.trim()), 350);
		return () => window.clearTimeout(timer);
	}, [draft, search]);
	return (
		<InputGroup className="w-full sm:w-64">
			<InputGroupInput
				type="search"
				aria-label="Search queue"
				placeholder={providers ? "Search provider name or city" : "Search booking reference"}
				maxLength={100}
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
			/>
			<InputGroupAddon>
				<HugeiconsIcon
					icon={Search01Icon}
					aria-hidden="true"
				/>
			</InputGroupAddon>
		</InputGroup>
	);
}

function QueueSelect({ label, options, value, onChange }) {
	return (
		<div className="flex items-center gap-2 text-sm">
			<span aria-hidden="true">{label}</span>
			<Select
				items={options}
				value={value}
				onValueChange={onChange}
			>
				<SelectTrigger
					aria-label={label}
					size="sm"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectGroup>
						{options.map(({ value, label }) => (
							<SelectItem
								key={value}
								value={value}
							>
								{label}
							</SelectItem>
						))}
					</SelectGroup>
				</SelectContent>
			</Select>
		</div>
	);
}

function QueuePagination({ items, size, pageParams, onSize }) {
	const { current_page: page, last_page: last, total, from, to } = items;
	const navigate = useNavigate();
	const lastPage = Math.min(last, maxPage);
	const pages = [...new Set([1, page - 1, page, page + 1, lastPage])]
		.filter((number) => number >= 1 && number <= lastPage)
		.sort((a, b) => a - b);
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
			<p
				aria-live="polite"
				className="text-muted-foreground tabular-nums"
			>
				{from ?? 0}–{to ?? 0} of {total.toLocaleString()} records
			</p>
			<div className="flex flex-wrap items-center gap-2">
				<QueueSelect
					label="Rows per page"
					options={sizeOptions}
					value={String(size)}
					onChange={(next) => onSize(Number(next))}
				/>
				<Pagination className="mx-0 w-auto">
					<PaginationContent className="flex-wrap">
						<PaginationItem>
							<PaginationPrevious
								size="sm"
								disabled={page <= 1}
								onClick={page > 1 ? () => navigate({ search: "?" + pageParams(page - 1) }) : undefined}
							/>
						</PaginationItem>
						{pages.map((number, index) => (
							<Fragment key={number}>
								{index > 0 && number - pages[index - 1] > 1 && (
									<PaginationItem
										aria-hidden="true"
										className="flex size-9 items-center justify-center"
									>
										<Ellipsis className="size-4" />
									</PaginationItem>
								)}
								<PaginationItem>
									{number === page ? (
										<PaginationLink
											isActive
											size="icon-sm"
										>
											<span className="sr-only">Page </span>
											{number}
										</PaginationLink>
									) : (
										<PaginationLink
											aria-label={`Go to page ${number}`}
											size="icon-sm"
											onClick={() => navigate({ search: "?" + pageParams(number) })}
										>
											{number}
										</PaginationLink>
									)}
								</PaginationItem>
							</Fragment>
						))}
						<PaginationItem>
							<PaginationNext
								size="sm"
								disabled={page >= lastPage}
								onClick={
									page < lastPage ? () => navigate({ search: "?" + pageParams(page + 1) }) : undefined
								}
							/>
						</PaginationItem>
					</PaginationContent>
				</Pagination>
			</div>
		</div>
	);
}

function QueueTable({ type, items, asOf, search, sort, onSort }) {
	const providers = type === "pending_providers";
	const kind = providers ? "providers" : "bookings";
	const sheet = useRecordSheet();
	const rows = items.data;
	const [selection, setSelection] = useState(() => ({ rows, ids: new Set() }));
	if (selection.rows !== rows) {
		setSelection({ rows, ids: new Set(rows.filter(({ id }) => selection.ids.has(id)).map(({ id }) => id)) });
	}
	const setIds = (ids) => setSelection({ rows, ids });
	const fields = providers
		? ["Provider name", "City", "Profile created", "Priority", "Status"]
		: [
				"Booking reference",
				"Scheduled start",
				type === queues[0].value ? "Overdue duration" : "Time remaining",
				"Priority",
				"Status",
			];
	const dateColumn = providers ? 2 : 1;
	const nextSort = sort === "default" ? "oldest" : sort === "oldest" ? "newest" : "default";
	const SortIcon = sort === "oldest" ? ArrowUp : sort === "newest" ? ArrowDown : ArrowDownUp;
	const selected = rows.filter(({ id }) => selection.ids.has(id));
	const name = (row) => (providers ? row.display_name : row.reference);
	const values = (row) =>
		providers
			? [name(row), row.city, formatDate(row.created_at), row.priority, row.approval_status]
			: [name(row), formatDate(row.starts_at), bookingDuration(row.starts_at, asOf), row.priority, row.status];
	const empty = search
		? "No records match your search."
		: providers
			? "No providers are waiting for approval."
			: type === queues[0].value
				? "No pending bookings have passed their start time."
				: "No pending bookings start in the next 24 hours.";
	return (
		<>
			<RecordSheet
				record={sheet.record}
				onClose={sheet.close}
			/>
			<span
				aria-live="polite"
				className="sr-only"
			>
				{selected.length} selected
			</span>
			{selected.length > 0 && (
				<div className="bg-primary/8 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm">
					<span
						aria-hidden="true"
						className="text-primary font-medium"
					>
						{selected.length} selected
					</span>
					<Button
						size="sm"
						variant="outline"
						onClick={() => {
							const columns = providers ? fields : fields.filter((_, index) => index !== 2);
							const records = selected.map((row) =>
								values(row).filter((_, index) => providers || index !== 2),
							);
							downloadCsv(`${type}-selected`, columns, records);
						}}
					>
						<HugeiconsIcon
							icon={Download01Icon}
							aria-hidden="true"
						/>
						Export selected
					</Button>
					<Button
						size="sm"
						variant="ghost"
						onClick={() => setIds(new Set())}
					>
						Clear selection
					</Button>
				</div>
			)}
			{rows.length ? (
				<Table
					aria-label="Work queue records"
					className="border-separate border-spacing-y-0.5 whitespace-nowrap"
				>
					<TableHeader className="[&_th]:text-muted-foreground">
						<TableRow className="hover:bg-transparent">
							<TableHead className="w-10">
								<Checkbox
									aria-label="Select all records on this page"
									checked={selected.length === rows.length}
									indeterminate={selected.length > 0 && selected.length < rows.length}
									onCheckedChange={(checked) =>
										setIds(new Set(checked ? rows.map(({ id }) => id) : []))
									}
								/>
							</TableHead>
							{fields.map((field, index) =>
								index === dateColumn ? (
									<TableHead
										key={field}
										aria-sort={
											sort === "default" ? "none" : sort === "oldest" ? "ascending" : "descending"
										}
									>
										<Button
											variant="ghost"
											size="sm"
											aria-label={`${field}, sort ${nextSort}`}
											onClick={() => onSort(nextSort)}
										>
											{field} <SortIcon aria-hidden="true" />
										</Button>
									</TableHead>
								) : (
									<TableHead key={field}>{field}</TableHead>
								),
							)}
							<TableHead className="text-right">Actions</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((row) => (
							<TableRow
								key={row.id}
								data-state={selection.ids.has(row.id) ? "selected" : undefined}
								className="odd:bg-muted/45 odd:hover:bg-muted/70 data-[state=selected]:bg-primary/10 h-[48px]"
							>
								<TableCell className="rounded-s-lg py-1">
									<Checkbox
										aria-label={`Select ${name(row)}`}
										checked={selection.ids.has(row.id)}
										onCheckedChange={(checked) => {
											const next = new Set(selection.ids);
											if (checked) next.add(row.id);
											else next.delete(row.id);
											setIds(next);
										}}
									/>
								</TableCell>
								{values(row).map((value, index) => (
									<TableCell
										key={fields[index]}
										className={index === 0 ? "py-1 [&>button]:whitespace-nowrap" : "py-1"}
									>
										{index === 0 ? (
											<RecordLink
												kind={kind}
												id={row.id}
												name={value}
												onOpen={sheet.open}
											/>
										) : index === fields.length - 2 ? (
											<Badge
												variant="outline"
												className={`capitalize ${queues.find((queue) => queue.value === type).tone}`}
											>
												{value}
											</Badge>
										) : (
											<span className={index === fields.length - 1 ? "capitalize" : undefined}>
												{value ?? "—"}
											</span>
										)}
									</TableCell>
								))}
								<TableCell className="rounded-e-lg py-1 text-right">
									<RecordMenu
										kind={kind}
										id={row.id}
										name={name(row)}
										onOpen={sheet.open}
									/>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<p
					role="status"
					className="text-muted-foreground py-6 text-sm"
				>
					{empty}
				</p>
			)}
		</>
	);
}

export function WorkQueuePage() {
	const [params, setParams] = useSearchParams();
	const { type, page, size, search, sort, asOf } = readQueueParams(params);
	const client = useQueryClient();
	const filters = { type, page, per_page: size, sort, ...(search ? { search } : {}) };
	const queryKey = ["work-queue", "smart", filters, asOf];
	const query = useQuery({
		queryKey,
		queryFn: ({ signal }) =>
			admin.smartQueue(
				{ ...filters, ...(!client.getQueryData(queryKey) && asOf ? { as_of: asOf } : {}) },
				signal,
			),
		refetchInterval: 60_000,
		placeholderData: keepPreviousData,
		refetchOnWindowFocus: false,
		staleTime: 60_000,
	});
	const data = query.isPlaceholderData ? undefined : query.data;
	const changeQueue = (value) => {
		if (value !== type) setParams({ type: value, size: String(size) });
	};
	const changeSort = (next) => setParams({ type, size: String(size), sort: next, ...(search ? { search } : {}) });
	const last = Math.min(data?.items.last_page ?? page, maxPage);
	const pageParams = (next, nextSize = size) => {
		const anchor = data?.as_of ?? asOf;
		return new URLSearchParams({
			type,
			page: String(next),
			size: String(nextSize),
			sort,
			...(search ? { search } : {}),
			...(anchor ? { as_of: anchor } : {}),
		});
	};
	return (
		<div className="min-w-0 space-y-3">
			<PageHeading
				title="Work Queue"
				description="Manage records that require administrative attention."
			/>
			<QueueCards
				type={type}
				counts={query.data?.counts.by_type}
				onChange={changeQueue}
			/>
			<Card size="sm">
				<CardContent className="space-y-2">
					<div className="flex flex-wrap items-center justify-end gap-2">
						<QueueSearch
							key={type}
							search={search}
							providers={type === "pending_providers"}
							onSearch={(next) =>
								setParams(
									{ type, size: String(size), sort, ...(next ? { search: next } : {}) },
									{ replace: true },
								)
							}
						/>
					</div>
					<Tabs
						value={type}
						onValueChange={changeQueue}
					>
						<div className="overflow-x-auto pb-2">
							<TabsList
								// variant="line"
								className="w-full min-w-max"
							>
								{queues.map(({ value, label }) => (
									<TabsTrigger
										key={value}
										value={value}
										className="after:bg-primary"
									>
										{label}
									</TabsTrigger>
								))}
							</TabsList>
						</div>
						<TabsContent value={type}>
							<div className="space-y-2">
								{(query.isPending || query.isPlaceholderData) && (
									<div
										role="status"
										aria-label="Loading queue records"
										className="space-y-2"
									>
										{[0, 1, 2, 3].map((index) => (
											<Skeleton
												key={index}
												className="h-8 w-full"
											/>
										))}
									</div>
								)}
								{query.isError && (
									<div
										role="alert"
										className="flex flex-wrap items-center gap-2 text-sm"
									>
										<p>{data ? "Could not refresh the queue." : "Could not load the queue."}</p>
										<Button
											size="sm"
											variant="outline"
											disabled={query.isFetching}
											onClick={() => query.refetch()}
										>
											Retry
										</Button>
									</div>
								)}
								{data && (
									<>
										{page > last ? (
											<Button
												variant="outline"
												onClick={() => setParams(pageParams(last))}
											>
												Go to page {last}
											</Button>
										) : (
											<QueueTable
												key={JSON.stringify([type, page, size, search, sort, asOf])}
												type={type}
												items={data.items}
												asOf={data.as_of}
												search={search}
												sort={sort}
												onSort={changeSort}
											/>
										)}
										<QueuePagination
											items={data.items}
											size={size}
											pageParams={pageParams}
											onSize={(next) => setParams(pageParams(1, next))}
										/>
									</>
								)}
							</div>
						</TabsContent>
					</Tabs>
				</CardContent>
			</Card>
		</div>
	);
}
