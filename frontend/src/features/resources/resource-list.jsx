import { adminPages } from "@/config/admin-navigation";
import { PageHeading } from "@/components/layout/page-heading";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from "@tanstack/react-table";
import { useSearchParams } from "react-router";
import { ArrowDown, ArrowDownUp, ArrowUp, Building2, Download, Layers, Package, Wrench } from "lucide-react";
import { Download01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { records } from "@/services/api/resources";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FilterField } from "@/components/layout/filter-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
	columnLabel,
	formatValue,
	formatRecordedAmount,
	managementResources,
	managementColumnLabel,
	providerDrilldowns,
	recordTitle,
	providerInitials,
	providerListFilters,
	providerRecordPage,
	providerTabs,
	readRecordDataset,
	resourceDescriptions,
	resources,
	valueAt,
} from "./resources";
import { ProviderKpiStrip } from "./provider-kpi-strip";
import { ManagementResourceList } from "./management-resource-list";
import { RecordLink, RecordMenu, RecordSheet, useRecordSheet } from "./record-sheet";
import { BulkReviews } from "./bulk-reviews";
import {
	readPage,
	readPageSize,
	readRecordWindow,
	RecordPagination,
} from "@/components/data-display/record-pagination";
import { downloadCsv } from "@/lib/download-csv";

function SearchField({ value, onSearch, limit, resetVersion, providers, placeholder }) {
	const compact = providers || Boolean(placeholder);
	const [search, setSearch] = useState({ value, resetVersion, draft: value });
	if (search.value !== value || search.resetVersion !== resetVersion) {
		const preserveDraft = search.resetVersion === resetVersion && search.draft.trim() === value;
		setSearch({ value, resetVersion, draft: preserveDraft ? search.draft : value });
	}
	const { draft } = search;
	const submitSearch = useEffectEvent(onSearch);
	useEffect(() => {
		const term = draft.trim();
		if (term === value) return;
		const timer = setTimeout(() => submitSearch(term), 300);
		return () => clearTimeout(timer);
	}, [draft, value]);
	return (
		<FilterField
			id="resource-search"
			label="Search"
			className={compact ? "w-full sm:w-60 [&>label]:sr-only" : "w-full sm:w-52"}
		>
			<div className="relative">
				{compact && (
					<HugeiconsIcon
						icon={Search01Icon}
						className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
						aria-hidden="true"
					/>
				)}
				<Input
					id="resource-search"
					type="search"
					value={draft}
					maxLength={limit}
					className={compact ? "pl-9" : undefined}
					placeholder={providers ? "Name or city" : placeholder}
					onChange={(event) => {
						const draft = event.target.value;
						setSearch((current) => ({ ...current, draft }));
					}}
				/>
			</div>
		</FilterField>
	);
}

function Filter({ name, label = columnLabel(name), options, value, onChange, compact = false, required = false }) {
	const any = { value: "", label: compact ? columnLabel(name) : "Any" };
	return (
		<FilterField
			id={"filter-" + name}
			label={label}
			className={
				name === "sort"
					? "w-52 max-w-full [&>label]:sr-only"
					: compact
						? "w-full sm:w-40 [&>label]:sr-only"
						: "w-full sm:w-36"
			}
		>
			{Array.isArray(options) ? (
				<Select
					items={required ? options : [any, ...options]}
					value={value}
					onValueChange={onChange}
				>
					<SelectTrigger
						id={"filter-" + name}
						className="w-full"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{!required && <SelectItem value="">{any.label}</SelectItem>}
						{options.map((option) => (
							<SelectItem
								key={option.value}
								value={option.value}
							>
								{option.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			) : (
				<Input
					id={"filter-" + name}
					type={options}
					maxLength={name === "status" && options === "text" ? 255 : undefined}
					min={options === "number" ? 1 : undefined}
					placeholder={name === "parent_id" ? "root or ID" : undefined}
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
		</FilterField>
	);
}

const providerStatusTone = {
	approved: "capitalize bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
	pending: "capitalize bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	rejected: "capitalize bg-destructive/10 text-destructive",
	draft: "capitalize bg-muted text-muted-foreground",
};

const managementStatusTone = {
	active: providerStatusTone.approved,
	confirmed: providerStatusTone.approved,
	completed: providerStatusTone.approved,
	pending: providerStatusTone.pending,
	failed: providerStatusTone.rejected,
	cancelled: providerStatusTone.rejected,
	rejected: providerStatusTone.rejected,
	published: providerStatusTone.approved,
	suspended: providerStatusTone.rejected,
	inactive: providerStatusTone.draft,
	hidden: providerStatusTone.pending,
	draft: providerStatusTone.draft,
};
const resourceIcons = { categories: Layers, spaces: Building2, services: Wrench, packages: Package };

function RecordsTable({ kind, rows, controlledSorting, onControlledSortingChange }) {
	const providers = kind === "providers";
	const controlled = Boolean(onControlledSortingChange);
	const management = Object.hasOwn(managementResources, kind) ? managementResources[kind] : null;
	const striped = providers || Boolean(management);
	const fields = management?.columns ?? resources[kind].columns;
	const ResourceIcon = resourceIcons[kind];
	const [sorting, setSorting] = useState([]);
	const [selected, setSelected] = useState({});
	const [previousRows, setPreviousRows] = useState(rows);
	if (striped && previousRows !== rows) {
		setPreviousRows(rows);
		setSelected(Object.fromEntries(rows.filter(({ id }) => selected[id]).map(({ id }) => [id, true])));
	}
	const sheet = useRecordSheet();
	const columns = useMemo(() => {
		const recordColumns = fields.map((key, index) => ({
			id: key,
			accessorFn: (row) => valueAt(row, key),
			header: ({ column }) => {
				const heading =
					(providers && { display_name: "Provider", created_at: "Profile created" }[key]) ||
					(management ? managementColumnLabel(kind, key) : columnLabel(key));
				if (management && !controlled) return heading;
				const direction = column.getIsSorted();
				const SortIcon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowDownUp;
				return (
					<Button
						variant="ghost"
						size="sm"
						onClick={column.getToggleSortingHandler()}
						aria-label={
							(controlled ? "Sort by " : "Sort this page by ") +
							heading +
							(direction ? ", " + direction : "")
						}
					>
						{heading} <SortIcon aria-hidden="true" />
					</Button>
				);
			},
			cell: ({ row, getValue, table }) => {
				const value = ["amount", "total_amount"].includes(key)
					? formatRecordedAmount(getValue(), row.original.currency)
					: formatValue(getValue(), key);
				const avatar = providers
					? row.original.logo_url
					: kind === "users"
						? row.original.avatar_path
						: undefined;
				if (index === 0)
					return (
						<div className="flex items-center gap-2">
							{(providers || kind === "users") && (
								<Avatar
									size="sm"
									aria-hidden="true"
								>
									{avatar && (
										<AvatarImage
											src={avatar}
											alt=""
										/>
									)}
									<AvatarFallback>{providerInitials(value)}</AvatarFallback>
								</Avatar>
							)}
							{ResourceIcon && (
								<span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-md">
									<ResourceIcon
										className="size-4"
										aria-hidden="true"
									/>
								</span>
							)}
							<RecordLink
								kind={kind}
								id={row.original.id}
								name={kind === "reviews" ? recordTitle(row.original) : value}
								onOpen={table.options.meta.openRecord}
							/>
						</div>
					);
				if (key === "status" || key === "approval_status") {
					return (
						<Badge
							variant="outline"
							className={
								providers ? providerStatusTone[value] : management && managementStatusTone[getValue()]
							}
						>
							{value}
						</Badge>
					);
				}
				if (management && key === "is_active") {
					const status = getValue() ? "active" : "inactive";
					return (
						<Badge
							variant="outline"
							className={managementStatusTone[status]}
						>
							{status}
						</Badge>
					);
				}
				if (management && key === "parent_id") return getValue() == null ? "Top level" : "ID " + value;
				return value;
			},
		}));
		recordColumns.push({
			id: "actions",
			header: () => <span className="block text-right">Actions</span>,
			cell: ({ row, table }) => (
				<div className="flex justify-end">
					<RecordMenu
						kind={kind}
						id={row.original.id}
						name={
							kind === "reviews"
								? recordTitle(row.original)
								: formatValue(valueAt(row.original, fields[0]))
						}
						onOpen={table.options.meta.openRecord}
						detailsTo={striped ? adminPages[kind].path + "/" + row.original.id : undefined}
					/>
				</div>
			),
		});
		return [
			{
				id: "selection",
				header: ({ table }) => (
					<Checkbox
						aria-label={"Select all " + kind + " on this page"}
						checked={table.getIsAllRowsSelected()}
						indeterminate={table.getIsSomeRowsSelected()}
						onCheckedChange={(checked) => table.toggleAllRowsSelected(checked)}
					/>
				),
				cell: ({ row }) => (
					<Checkbox
						aria-label={
							"Select " +
							(kind === "reviews"
								? recordTitle(row.original)
								: formatValue(valueAt(row.original, fields[0])))
						}
						checked={row.getIsSelected()}
						onCheckedChange={(checked) => row.toggleSelected(checked)}
					/>
				),
			},
			...recordColumns,
		];
	}, [controlled, fields, kind, management, providers, ResourceIcon, striped]);
	const table = useReactTable({
		data: rows,
		columns,
		meta: { openRecord: sheet.open },
		state: { sorting: controlledSorting ?? sorting, rowSelection: selected },
		onSortingChange: onControlledSortingChange ?? setSorting,
		onRowSelectionChange: setSelected,
		getRowId: (row) => String(row.id),
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: striped ? undefined : getSortedRowModel(),
		manualSorting: striped,
		enableMultiSort: !controlled,
		enableSortingRemoval: !controlled,
	});
	const selection = table.getSelectedRowModel().rows.map((row) => row.original);
	return (
		<>
			<RecordSheet
				record={sheet.record}
				onClose={sheet.close}
			/>
			{selection.length > 0 && (
				<div className="bg-primary/8 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm">
					<span
						className="text-foreground font-medium"
						aria-live="polite"
					>
						{selection.length} selected
					</span>
					<Button
						size="sm"
						variant="outline"
						onClick={() =>
							downloadRecords(kind + "-selected", management?.exportColumns ?? fields, selection)
						}
						disabled={!selection.length}
					>
						{providers ? (
							<HugeiconsIcon
								icon={Download01Icon}
								aria-hidden="true"
							/>
						) : (
							<Download />
						)}
						Export selected
					</Button>
					<Button
						size="sm"
						variant="ghost"
						onClick={() => setSelected({})}
						disabled={!selection.length}
					>
						Clear selection
					</Button>
				</div>
			)}
			{kind === "reviews" && (
				<BulkReviews
					rows={selection}
					onDone={() => setSelected({})}
				/>
			)}
			<Table
				aria-label={
					providers ? "Provider records" : management ? resources[kind].title + " records" : undefined
				}
				className={striped ? "border-separate border-spacing-y-0.5 whitespace-nowrap" : undefined}
			>
				<TableHeader className={striped ? "[&_th]:text-muted-foreground" : undefined}>
					{table.getHeaderGroups().map((group) => (
						<TableRow
							key={group.id}
							className={striped ? "hover:bg-transparent" : undefined}
						>
							{group.headers.map((header) => (
								<TableHead
									key={header.id}
									className={striped && header.id === "selection" ? "w-10" : undefined}
									aria-sort={
										management && !controlled
											? undefined
											: ({ asc: "ascending", desc: "descending" }[header.column.getIsSorted()] ??
												"none")
									}
								>
									{flexRender(header.column.columnDef.header, header.getContext())}
								</TableHead>
							))}
						</TableRow>
					))}
				</TableHeader>
				<TableBody>
					{table.getRowModel().rows.map((row) => (
						<TableRow
							key={row.id}
							data-state={striped && row.getIsSelected() ? "selected" : undefined}
							className={
								striped
									? "odd:bg-muted/45 odd:hover:bg-muted/70 data-[state=selected]:bg-primary/10 h-[48px]"
									: row.getIsSelected()
										? "bg-primary/8 hover:bg-primary/12"
										: undefined
							}
						>
							{row.getVisibleCells().map((cell) => (
								<TableCell
									key={cell.id}
									className={
										striped
											? "py-1 first:rounded-s-lg last:rounded-e-lg [&_button]:whitespace-nowrap"
											: undefined
									}
								>
									{flexRender(cell.column.columnDef.cell, cell.getContext())}
								</TableCell>
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
		</>
	);
}

async function exportRows(kind, filters, columns) {
	const rows = [];
	for (let page = 1; ; page++) {
		const result = await records.list(kind, { ...filters, page });
		rows.push(...result.data);
		if (page >= result.last_page) break;
	}
	downloadRecords(kind, columns, rows);
}

function downloadRecords(name, columns, rows) {
	downloadCsv(
		name,
		columns.map(columnLabel),
		rows.map((row) => columns.map((key) => formatValue(valueAt(row, key), key))),
	);
}

function providerDatasetQuery(filters, enabled = true) {
	return {
		queryKey: ["records", "providers", filters],
		queryFn: ({ signal }) =>
			readRecordDataset((page) => records.list("providers", { status: "all", ...filters, page }, signal)),
		staleTime: 60_000,
		refetchOnWindowFocus: false,
		enabled,
	};
}

const drilldownKeys = ["marketplace_metric", "period_from", "period_before"];
const extraFilterKeys = ["search", "account_status", "approval_status", ...drilldownKeys];
const providerSortOptions = [
	{ value: "display_name", label: "Sort: Provider" },
	{ value: "city", label: "Sort: City" },
	{ value: "approval_status", label: "Sort: Approval status" },
	{ value: "created_at", label: "Sort: Profile created" },
];
const defaultProviderSort = [{ id: "created_at", desc: true }];

function ProvidersList() {
	const [params, setParams] = useSearchParams();
	const [searchResetVersion, setSearchResetVersion] = useState(0);
	const filters = useMemo(() => providerListFilters(params), [params]);
	const { status, marketplace_metric: metric } = filters;
	const hasDrilldown = drilldownKeys.some((key) => params.has(key));
	const hasExtraFilters = Boolean(filters.account_status || filters.approval_status || metric);
	const page = readPage(params.get("page"));
	const size = readPageSize(params.get("size"));
	const directory = useQuery(providerDatasetQuery({}));
	const drilldown = useQuery(
		providerDatasetQuery(
			metric
				? {
						marketplace_metric: metric,
						...(filters.period_from && {
							period_from: filters.period_from,
							period_before: filters.period_before,
						}),
					}
				: null,
			Boolean(metric),
		),
	);
	const account = useQuery(
		providerDatasetQuery(
			filters.account_status ? { account_status: filters.account_status } : null,
			Boolean(filters.account_status),
		),
	);
	const list = metric ? drilldown : directory;
	const activeQueries = filters.account_status ? [list, account] : [list];
	const failed = activeQueries.find((query) => query.isError);
	const loading = activeQueries.some((query) => query.isPending);

	function update(changes, remove = []) {
		setParams((previous) => {
			const next = new URLSearchParams(previous);
			next.delete("page");
			for (const key of remove) next.delete(key);
			for (const [key, value] of Object.entries(changes)) {
				if (value) next.set(key, value);
				else next.delete(key);
			}
			return next;
		});
	}

	const requestedSort = providerSortOptions.find(({ value }) => value === params.get("sort"));
	const sortDescending = params.get("direction") === "desc";
	const sorting = useMemo(
		() => (requestedSort ? [{ id: requestedSort.value, desc: sortDescending }] : defaultProviderSort),
		[requestedSort, sortDescending],
	);
	const accountIds = useMemo(() => account.data && new Set(account.data.map(({ id }) => String(id))), [account.data]);
	const result = useMemo(
		() => providerRecordPage(list.data ?? [], filters, sorting[0], page, size, accountIds),
		[list.data, filters, sorting, page, size, accountIds],
	);

	function changeTab(value) {
		if (value === status) return;
		update({ status: value }, [...extraFilterKeys, "sort", "direction"]);
		setSearchResetVersion((version) => version + 1);
	}

	function changeSort(updater) {
		const [next] = typeof updater === "function" ? updater(sorting) : updater;
		update({ sort: next?.id, direction: next ? (next.desc ? "desc" : "asc") : null });
	}

	return (
		<section className="flex min-w-0 flex-col gap-5">
			<PageHeading
				title="Providers"
				description={resourceDescriptions.providers.list}
			/>
			<ProviderKpiStrip />
			<Tabs
				value={status}
				onValueChange={changeTab}
				className="min-w-0 gap-3"
			>
				<div className="overflow-x-auto border-b">
					<TabsList
						variant="line"
						aria-label="Provider approval status"
						className="min-w-max px-0"
					>
						{providerTabs.map(({ value, label }) => {
							const count =
								value === status
									? !loading && !failed
										? result.total
										: undefined
									: directory.data?.filter((row) => value === "all" || row.approval_status === value)
											.length;
							return (
								<TabsTrigger
									key={value}
									value={value}
									className="after:bg-primary group-data-horizontal/tabs:after:bottom-[-3px]"
									title={
										value === status && hasExtraFilters ? "Additional filters active" : undefined
									}
								>
									{label}
									{value === status && hasExtraFilters && (
										<>
											<span
												className="size-2 rounded-full bg-orange-600"
												aria-hidden="true"
											/>
											<span className="sr-only">Additional filters active</span>
										</>
									)}
									{Number.isFinite(count) && (
										<Badge
											variant="secondary"
											className="rounded-md tabular-nums"
										>
											{count.toLocaleString()}
										</Badge>
									)}
								</TabsTrigger>
							);
						})}
					</TabsList>
				</div>
				<TabsContent
					value={status}
					className="bg-card min-w-0 rounded-xl border"
				>
					<div className="flex flex-wrap items-end gap-2 border-b p-3">
						<SearchField
							providers
							value={filters.search ?? ""}
							resetVersion={searchResetVersion}
							limit={100}
							onSearch={(search) => update({ search })}
						/>
						<Filter
							compact
							name="account_status"
							options={resources.providers.filters[0][1]}
							value={filters.account_status ?? ""}
							onChange={(account_status) => update({ account_status })}
						/>
						<Filter
							compact
							name="approval_status"
							label="Approval status"
							options={providerTabs.slice(1)}
							value={filters.approval_status ?? ""}
							onChange={(approval_status) => update({ approval_status })}
						/>

						<div className="ml-auto flex min-w-0 items-center gap-2">
							<Filter
								compact
								name="sort"
								options={providerSortOptions}
								value={sorting[0].id}
								onChange={(id) => changeSort([{ id, desc: id === "created_at" }])}
								required
							/>
							<Button
								variant="outline"
								size="icon"
								aria-label={
									sorting[0].desc ? "Change to ascending order" : "Change to descending order"
								}
								onClick={() => changeSort([{ ...sorting[0], desc: !sorting[0].desc }])}
							>
								{sorting[0].desc ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
							</Button>
						</div>
					</div>
					{(filters.search || filters.account_status || filters.approval_status || hasDrilldown) && (
						<div
							className="flex flex-wrap items-center gap-2 border-b px-3 py-2"
							aria-label="Active provider filters"
						>
							{filters.search && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => update({ search: null })}
									aria-label="Remove search filter"
								>
									<span className="max-w-40 truncate">Search: {filters.search}</span>{" "}
									<span aria-hidden="true">×</span>
								</Button>
							)}
							{filters.account_status && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => update({ account_status: null })}
									aria-label="Remove account status filter"
								>
									Account: {columnLabel(filters.account_status)} <span aria-hidden="true">×</span>
								</Button>
							)}
							{filters.approval_status && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => update({ approval_status: null })}
									aria-label="Remove approval status filter"
								>
									Approval: {columnLabel(filters.approval_status)} <span aria-hidden="true">×</span>
								</Button>
							)}
							{hasDrilldown && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => update({}, drilldownKeys)}
									aria-label="Remove marketplace metric filter"
								>
									{metric ? providerDrilldowns[metric].label : "Marketplace metric filter"}{" "}
									<span aria-hidden="true">×</span>
								</Button>
							)}
							<Button
								variant="ghost"
								size="sm"
								onClick={() => {
									update({}, extraFilterKeys);
									setSearchResetVersion((version) => version + 1);
								}}
							>
								Clear filters
							</Button>
						</div>
					)}
					{loading && !failed ? (
						<div
							className="p-3"
							role="status"
							aria-label="Loading providers"
						>
							<Skeleton className="h-56" />
						</div>
					) : failed ? (
						<div
							className="flex flex-wrap items-center justify-between gap-2 p-3"
							role="alert"
						>
							<p>{failed.error.message}</p>
							<Button
								variant="outline"
								size="sm"
								onClick={() => failed.refetch()}
							>
								Retry
							</Button>
						</div>
					) : (
						<div className="flex flex-col gap-3 p-3">
							<RecordsTable
								key={JSON.stringify([filters, page, size])}
								kind="providers"
								rows={result.data}
								controlledSorting={sorting}
								onControlledSortingChange={changeSort}
							/>
							{!result.data.length && (
								<p className="text-muted-foreground p-4 text-sm">
									{result.total
										? "No providers on this page."
										: "No providers match the current filters."}
								</p>
							)}
							<RecordPagination
								records={result}
								compact
								size={size}
								onSize={(nextSize) => update({ size: nextSize === 15 ? null : nextSize })}
								onPage={(nextPage) => update({ page: nextPage === 1 ? null : nextPage })}
							/>
						</div>
					)}
				</TabsContent>
			</Tabs>
		</section>
	);
}

export function ResourceList({ kind }) {
	if (Object.hasOwn(managementResources, kind)) {
		return (
			<ManagementResourceList
				kind={kind}
				{...{ SearchField, Filter, RecordsTable, downloadRecords }}
			/>
		);
	}
	return kind === "providers" ? <ProvidersList /> : <GenericResourceList kind={kind} />;
}

function GenericResourceList({ kind }) {
	const config = resources[kind];
	const [params, setParams] = useSearchParams();
	const [exporting, setExporting] = useState(false);
	const [exportError, setExportError] = useState("");
	const [searchResetVersion, setSearchResetVersion] = useState(0);
	const filters = Object.fromEntries(
		["search", ...config.filters.map(([name]) => name)]
			.filter((name) => params.get(name))
			.map((name) => [name, params.get(name)]),
	);
	const page = readPage(params.get("page"));
	const size = readPageSize(params.get("size"));
	const invalidDates = Boolean(filters.date_from && filters.date_to && filters.date_to < filters.date_from);
	const query = useQuery({
		queryKey: ["records", kind, filters, page, size],
		enabled: !invalidDates,
		queryFn: async ({ signal }) =>
			(
				await readRecordWindow(
					(serverPage) => records.list(kind, { ...filters, page: serverPage }, signal),
					page,
					size,
				)
			).page,
	});
	function change(name, value) {
		setParams((previous) => {
			const next = new URLSearchParams(previous);
			if (value) next.set(name, value);
			else next.delete(name);
			if (name !== "page") next.delete("page");
			return next;
		});
	}
	async function download() {
		setExportError("");
		setExporting(true);
		try {
			await exportRows(kind, filters, config.columns);
		} catch (error) {
			setExportError(error.message);
		} finally {
			setExporting(false);
		}
	}
	const result = query.data;
	return (
		<section className="space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<PageHeading
					title={config.title}
					description={resourceDescriptions[kind].list}
				/>
				<div className="flex gap-2">
					<Button
						onClick={download}
						disabled={exporting || !result?.total}
					>
						<Download />
						{exporting ? "Exporting…" : "Export CSV"}
					</Button>
				</div>
			</div>
			<div className="flex flex-wrap items-end gap-3">
				<SearchField
					value={filters.search ?? ""}
					resetVersion={searchResetVersion}
					limit={config.searchLimit ?? 100}
					onSearch={(value) => change("search", value)}
				/>
				{config.filters.map(([name, options]) => (
					<Filter
						key={name}
						name={name}
						options={options}
						value={filters[name] ?? ""}
						onChange={(value) => change(name, value)}
					/>
				))}
				<Button
					variant="ghost"
					onClick={() => {
						setParams(size === 15 ? {} : { size: String(size) });
						setSearchResetVersion((version) => version + 1);
						setExportError("");
					}}
				>
					Clear filters
				</Button>
			</div>
			{Array.from(params).some(([key]) => key !== "page" && Object.hasOwn(filters, key)) && (
				<div
					aria-label="Active filters"
					className="flex flex-wrap gap-2"
				>
					{Object.entries(filters)
						.filter(([name]) => params.has(name))
						.map(([name, value]) => (
							<Button
								key={name}
								variant="secondary"
								size="sm"
								onClick={() => change(name, "")}
								aria-label={"Remove " + columnLabel(name) + " filter"}
							>
								{columnLabel(name)} · {value} <span aria-hidden="true">×</span>
							</Button>
						))}
				</div>
			)}
			{exportError && (
				<p
					role="alert"
					className="text-destructive"
				>
					{exportError}
				</p>
			)}
			{invalidDates ? (
				<p role="alert">End date must be on or after the start date.</p>
			) : query.isPending ? (
				<Skeleton className="h-56 w-full" />
			) : query.isError ? (
				<div
					role="alert"
					className="space-y-3 rounded-xl border p-4"
				>
					<p>{query.error.message}</p>
					<Button
						variant="outline"
						onClick={() => query.refetch()}
					>
						Retry
					</Button>
				</div>
			) : (
				<div className="bg-card space-y-3 rounded-2xl border p-3">
					{result.data.length ? (
						<RecordsTable
							key={params.toString()}
							kind={kind}
							rows={result.data}
						/>
					) : (
						<p className="text-muted-foreground p-4 text-sm">No records match the current filters.</p>
					)}
					<RecordPagination
						records={result}
						size={size}
						onPage={(value) => change("page", value)}
						onSize={(value) => change("size", value)}
					/>
				</div>
			)}
		</section>
	);
}
