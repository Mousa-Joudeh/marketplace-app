import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { ArrowDown, ArrowUp, Download, Plus } from "lucide-react";
import { PageHeading } from "@/components/layout/page-heading";
import {
	readPage,
	readPageSize,
	readRecordWindow,
	RecordPagination,
} from "@/components/data-display/record-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/features/auth/hooks/use-admin-session";
import { records } from "@/services/api/resources";
import { ManagementKpiStrip } from "./management-kpi-strip";
import {
	managementResources,
	resourceDescriptions,
	resources,
	columnLabel,
	readManagementFilters,
	readManagementPage,
	managementPeriodKeys,
	managementResetParams,
	managementTabState,
	managementWindowKey,
	readManagementSort,
	readRecordDataset,
	managementColumnLabel,
	managementSortedPage,
} from "./resources";

const exportLimit = 300;
const numberFormat = new Intl.NumberFormat();
const CategoryEditorDialog = lazy(() =>
	import("./record-detail-actions").then((module) => ({ default: module.CategoryEditorDialog })),
);

function pageQuery(account, kind, filters, page) {
	return {
		queryKey: ["records", kind, account, "page", filters, page],
		queryFn: async ({ signal }) => readManagementPage(await records.list(kind, { ...filters, page }, signal)),
		staleTime: 30_000,
	};
}

function ManagementExport({ kind, filters, rows, total, columns, downloadRecords, sort }) {
	const [exporting, setExporting] = useState(false);
	const [error, setError] = useState("");
	const request = useRef(null);
	useEffect(() => () => request.current?.abort(), []);

	async function exportFiltered() {
		const controller = new AbortController();
		request.current = controller;
		setExporting(true);
		setError("");
		try {
			const exported = new Map();
			for (let page = 1; page <= exportLimit / 15; page++) {
				const result = await records.list(kind, { ...filters, page }, controller.signal);
				if (controller.signal.aborted) return;
				if (result.total > exportLimit) throw new Error("Refine the filters to export up to 300 records.");
				for (const row of result.data) exported.set(String(row.id), row);
				if (page >= result.last_page) break;
			}
			const recordsToExport = [...exported.values()];
			const data = sort
				? managementSortedPage(recordsToExport, sort.id, sort.desc, 1, exportLimit).data
				: recordsToExport.slice(0, exportLimit);
			downloadRecords(kind + "-filtered", columns, data);
		} catch (failure) {
			if (!controller.signal.aborted) setError(failure.message);
		} finally {
			if (!controller.signal.aborted) setExporting(false);
		}
	}

	return (
		<div className="flex flex-wrap items-center gap-2">
			<Button
				variant="outline"
				size="sm"
				disabled={!rows.length}
				onClick={() => downloadRecords(kind + "-displayed", columns, rows)}
			>
				<Download aria-hidden="true" /> Export displayed CSV
			</Button>
			<Button
				variant="outline"
				size="sm"
				disabled={!total || total > exportLimit || exporting}
				onClick={exportFiltered}
			>
				{exporting ? "Exporting…" : "Export filtered CSV (up to 300)"}
			</Button>
			{total > exportLimit && (
				<span className="text-muted-foreground text-xs">Refine filters to export matching records.</span>
			)}
			{error && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{error}
				</p>
			)}
		</div>
	);
}

export function ManagementResourceList({ kind, SearchField, Filter, RecordsTable, downloadRecords }) {
	const { data: admin } = useSession();
	return admin?.id != null ? (
		<ManagementRecords
			key={kind + ":" + admin.id}
			account={admin.id}
			{...{ kind, SearchField, Filter, RecordsTable, downloadRecords }}
		/>
	) : (
		<Skeleton className="h-56" />
	);
}

function ManagementRecords({ account, kind, SearchField, Filter, RecordsTable, downloadRecords }) {
	const config = managementResources[kind];
	const tabField = config.tabField ?? "status";
	const filterParam = config.tabField ?? "status_filter";
	const client = useQueryClient();
	const [params, setParams] = useSearchParams();
	const [searchReset, setSearchReset] = useState(0);
	const createTrigger = useRef(null);
	const { filters, status } = readManagementFilters(kind, params);
	const { filters: applied, noMatches } = managementTabState(status, status, filters, tabField);
	const page = readPage(params.get("page"));
	const size = readPageSize(params.get("size"));
	const { defaultSort, sorting: sort } = readManagementSort(kind, params);
	const { id: sortColumn, desc: sortDescending } = sort;
	const customSort = sortColumn !== defaultSort.id || sortDescending !== defaultSort.desc;
	const sorting = [sort];
	const tabs = config.tabs.map((tab) => ({ ...tab, ...managementTabState(tab.value, status, filters, tabField) }));
	const snapshotMetrics = config.metrics.filter(({ id, average }) => !id && !average);
	const snapshotFilters = snapshotMetrics.map(({ status }) => (status ? { [tabField]: status } : {}));
	const ratings = config.metrics.some(({ average }) => average)
		? ["1", "2", "3", "4", "5"].map((rating) => ({ rating }))
		: [];
	const countFilters = new Map(
		[...tabs.filter((tab) => !tab.noMatches).map((tab) => tab.filters), ...snapshotFilters, ...ratings].map(
			(input) => [JSON.stringify(input), input],
		),
	);
	const counts = useQueries({
		queries: [...countFilters.values()].map((input) => pageQuery(account, kind, input, 1)),
	});
	const countsByFilter = new Map([...countFilters.keys()].map((key, index) => [key, counts[index]]));
	const tabCounts = tabs.map((tab) =>
		tab.noMatches ? { data: { total: 0 } } : countsByFilter.get(JSON.stringify(tab.filters)),
	);
	const snapshots = snapshotFilters.map((input) => countsByFilter.get(JSON.stringify(input)));
	const resultWindow = useQuery({
		queryKey: ["records", kind, account, "window", applied, page, size],
		enabled: !noMatches && !customSort,
		queryFn: async ({ signal }) =>
			(
				await readRecordWindow(
					(serverPage) => {
						signal.throwIfAborted();
						return client.fetchQuery(pageQuery(account, kind, applied, serverPage));
					},
					page,
					size,
				)
			).page,
	});
	const sortedDataset = useQuery({
		queryKey: ["records", kind, account, "sort-dataset", applied],
		enabled: customSort && !noMatches,
		queryFn: ({ signal }) =>
			readRecordDataset((page) => {
				signal.throwIfAborted();
				return client.fetchQuery(pageQuery(account, kind, applied, page));
			}),
	});
	const sortedWindow = useMemo(
		() => sortedDataset.data && managementSortedPage(sortedDataset.data, sortColumn, sortDescending, page, size),
		[sortedDataset.data, sortColumn, sortDescending, page, size],
	);
	const resultQuery = customSort ? sortedDataset : resultWindow;
	const listFailed = !noMatches && resultQuery.isError;
	const failedCounts = tabCounts.filter((count) => count.isError);
	const result = noMatches ? null : customSort ? sortedWindow : resultWindow.data;
	const last = result?.last_page;
	useEffect(() => {
		if (last == null || page <= last || resultQuery.isFetching) return;
		const next = new URLSearchParams(params);
		if (last === 1) next.delete("page");
		else next.set("page", String(last));
		setParams(next, { replace: true });
	}, [last, page, params, resultQuery.isFetching, setParams]);

	function change(name, value) {
		const next = new URLSearchParams(params);
		const keys =
			name === "marketplace_metric"
				? managementPeriodKeys
				: name === "created_from"
					? [name, "created_before"]
					: name === "pending_scope"
						? [name, "pending_as_of"]
						: [name];
		for (const key of keys) {
			if (value) next.set(key, String(value));
			else next.delete(key);
		}
		if (name !== "page") next.delete("page");
		setParams(next);
	}

	function resetFilters(nextStatus) {
		setSearchReset((version) => version + 1);
		setParams(managementResetParams(nextStatus, size, config.tabField ? "tab" : "status"));
	}

	function changeTab(value) {
		if (value !== status) resetFilters(value);
	}

	function setCreateOpen(open) {
		const next = new URLSearchParams(params);
		if (open) next.set("create", "1");
		else next.delete("create");
		setParams(next, { replace: !open, preventScrollReset: true });
	}

	function changeSort(update) {
		const [nextSort] = typeof update === "function" ? update(sorting) : update;
		const next = new URLSearchParams(params);
		next.delete("page");
		next.set("sort", nextSort.id);
		next.set("direction", nextSort.desc ? "desc" : "asc");
		setParams(next);
	}

	const statusLabel = config.tabField
		? "Transaction type"
		: kind === "users"
			? "Account status"
			: kind === "reviews"
				? "Visibility"
				: "Status";
	const statusOptions = config.tabField
		? config.tabs.slice(1).map(({ value }) => ({ value, label: columnLabel(value) }))
		: config.tabs.slice(1);
	const requestedStatusFilter = params.get(filterParam);
	const statusFilter = statusOptions.some(({ value }) => value === requestedStatusFilter)
		? requestedStatusFilter
		: "";
	const filterFields = [[filterParam, statusOptions, statusLabel], ...config.filters];
	const chips = Object.entries(filters).filter(
		([name]) => ![...managementPeriodKeys.slice(1), "created_before", "pending_as_of"].includes(name),
	);
	const populationKey = managementWindowKey(status, applied, page, size) + ":" + sortColumn + ":" + sortDescending;
	const exportResult = !listFailed && result && page <= result.last_page ? result : null;
	const DirectionIcon = sortDescending ? ArrowDown : ArrowUp;
	return (
		<section className="min-w-0 space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<PageHeading
					title={resources[kind].title}
					description={resourceDescriptions[kind].list}
				/>
				<div className="flex flex-wrap items-center gap-2">
					<ManagementExport
						key={populationKey}
						kind={kind}
						filters={applied}
						rows={exportResult?.data ?? []}
						total={exportResult?.total ?? 0}
						columns={config.exportColumns}
						downloadRecords={downloadRecords}
						sort={customSort ? sorting[0] : undefined}
					/>
					{kind === "categories" && (
						<>
							<Button
								ref={createTrigger}
								onClick={() => setCreateOpen(true)}
								aria-haspopup="dialog"
							>
								<Plus aria-hidden="true" /> Create category
							</Button>
							<Suspense fallback={null}>
								<CategoryEditorDialog
									open={params.get("create") === "1"}
									onClose={() => setCreateOpen(false)}
									trigger={createTrigger}
								/>
							</Suspense>
						</>
					)}
				</div>
			</div>
			<ManagementKpiStrip
				account={account}
				kind={kind}
				metrics={config.metrics}
				snapshots={snapshots}
				ratings={ratings.map((input) => countsByFilter.get(JSON.stringify(input)))}
			/>
			<Tabs
				value={status || "all"}
				onValueChange={(value) => changeTab(value === "all" ? "" : value)}
			>
				<div className="overflow-x-auto border-b">
					<TabsList
						variant="line"
						aria-label={resources[kind].title + (config.tabField ? " by transaction type" : " by status")}
					>
						{tabs.map(({ value, label, showIndicator }, index) => {
							const count = tabCounts[index];
							return (
								<TabsTrigger
									key={value || "all"}
									value={value || "all"}
									className="after:bg-primary group-data-horizontal/tabs:after:bottom-[-3px]"
								>
									{label}
									{showIndicator && (
										<>
											<span
												className="size-2 rounded-full bg-orange-600"
												aria-hidden="true"
											/>
											<span className="sr-only">Additional filters active</span>
										</>
									)}
									<Badge
										variant="secondary"
										className="tabular-nums"
										aria-label={
											count.data
												? undefined
												: count.isPending
													? "Loading count"
													: "Count unavailable"
										}
									>
										{count.data ? numberFormat.format(count.data.total) : "—"}
									</Badge>
								</TabsTrigger>
							);
						})}
					</TabsList>
				</div>
				<TabsContent
					value={status || "all"}
					className="bg-card min-w-0 rounded-xl border"
				>
					<div className="flex flex-wrap items-end gap-2 border-b p-3">
						<SearchField
							value={filters.search ?? ""}
							onSearch={(value) => change("search", value)}
							limit={resources[kind].searchLimit ?? 100}
							resetVersion={searchReset}
							placeholder={config.searchHint}
						/>
						{filterFields.map(([name, options, label]) => (
							<Filter
								key={name}
								name={name}
								label={label}
								options={options}
								value={name === filterParam ? statusFilter : (params.get(name) ?? "")}
								onChange={(value) => change(name, value)}
							/>
						))}
						<div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
							<Filter
								name="sort"
								options={config.columns.map((value) => ({
									value,
									label: "Sort: " + managementColumnLabel(kind, value),
								}))}
								value={sortColumn}
								required
								onChange={(id) => changeSort([{ id, desc: id === "created_at" }])}
							/>
							<Button
								variant="outline"
								size="icon"
								aria-label={"Change to " + (sortDescending ? "ascending" : "descending") + " order"}
								onClick={() => changeSort([{ id: sortColumn, desc: !sortDescending }])}
							>
								<DirectionIcon aria-hidden="true" />
							</Button>
						</div>
					</div>
					{chips.length > 0 && (
						<div
							aria-label="Active filters"
							className="flex flex-wrap items-center gap-2 border-b p-3"
						>
							{chips.map(([name, value]) => (
								<Button
									key={name}
									variant="secondary"
									size="sm"
									aria-label={
										"Remove " + (name === tabField ? statusLabel : columnLabel(name)) + " filter"
									}
									onClick={() => change(name === tabField ? filterParam : name, "")}
								>
									{name === tabField ? statusLabel : columnLabel(name)} ·{" "}
									<span className="max-w-40 truncate">{value.replaceAll("_", " ")}</span>{" "}
									<span aria-hidden="true">×</span>
								</Button>
							))}
							<Button
								variant="ghost"
								size="sm"
								onClick={() => resetFilters(status)}
							>
								Clear filters
							</Button>
						</div>
					)}
					{!listFailed && failedCounts.length > 0 && (
						<div
							role="alert"
							className="flex flex-wrap items-center gap-2 border-b p-3 text-sm"
						>
							Some status counts are unavailable.
							<Button
								variant="outline"
								size="sm"
								onClick={() => failedCounts.forEach((count) => count.refetch())}
							>
								Retry counts
							</Button>
						</div>
					)}
					<div
						className="space-y-3 p-3"
						aria-busy={resultQuery.isFetching}
					>
						{noMatches ? (
							<p className="text-muted-foreground p-4 text-sm">No records match the current filters.</p>
						) : listFailed ? (
							<div
								role="alert"
								className="space-y-2"
							>
								<h2 className="font-semibold">Could not load {resources[kind].title.toLowerCase()}</h2>
								<p className="text-muted-foreground">{resultQuery.error.message}</p>
								<Button
									variant="outline"
									disabled={resultQuery.isFetching}
									onClick={() => {
										failedCounts.forEach((count) => count.refetch({ cancelRefetch: false }));
										resultQuery.refetch({ cancelRefetch: false });
									}}
								>
									{resultQuery.isFetching ? "Retrying…" : "Retry records"}
								</Button>
							</div>
						) : !result || page > result.last_page ? (
							<Skeleton className="h-56" />
						) : (
							<>
								{result.data.length ? (
									<RecordsTable
										key={"table:" + populationKey}
										kind={kind}
										rows={result.data}
										controlledSorting={sorting}
										onControlledSortingChange={changeSort}
									/>
								) : (
									<p className="text-muted-foreground p-4 text-sm">
										{chips.length || status
											? "No records match the current filters."
											: "No records yet."}
									</p>
								)}
								<RecordPagination
									compact
									records={result}
									size={size}
									onPage={(value) => change("page", value)}
									onSize={(value) => change("size", value)}
								/>
							</>
						)}
					</div>
				</TabsContent>
			</Tabs>
		</section>
	);
}
