import { PageHeading } from "@/components/layout/PageHeading";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    flexRender,
    getCoreRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";
import { Link, useSearchParams } from "react-router";
import { ArrowDown, ArrowDownUp, ArrowUp, Download } from "lucide-react";
import { records } from "@/services/api/resources";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { FilterField } from "@/components/layout/FilterField";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { columnLabel, formatValue, resourceDescriptions, resources, valueAt } from "./resources";
import { RecordLink, RecordMenu, RecordSheet, useRecordSheet } from "./RecordSheet";
import { BulkReviews } from "./BulkReviews";
import {
    readPage,
    readPageSize,
    readRecordWindow,
    RecordPagination,
} from "@/components/data-display/RecordPagination";
import { downloadCsv } from "@/lib/downloadCsv";


function SearchField({ value, onSearch, limit, resetVersion }) {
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
            className="w-full sm:w-52"
        >
            <Input
                id="resource-search"
                type="search"
                value={draft}
                maxLength={limit}
                onChange={(event) => {
                    const draft = event.target.value;
                    setSearch((current) => ({ ...current, draft }));
                }}
            />
        </FilterField>
    );
}

function Filter({ name, options, value, onChange, allowAny = true }) {
    return (
        <FilterField
            id={"filter-" + name}
            label={columnLabel(name)}
            className="w-full sm:w-36"
        >
            {Array.isArray(options) ? (
                <Select
                    items={allowAny ? [{ value: "", label: "Any" }, ...options] : options}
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
                        {allowAny && <SelectItem value="">Any</SelectItem>}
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
                    min={options === "number" ? 1 : undefined}
                    placeholder={name === "parent_id" ? "root or ID" : undefined}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
            )}
        </FilterField>
    );
}

function RecordsTable({ kind, rows }) {
    const [sorting, setSorting] = useState([]);
    const [selected, setSelected] = useState({});
    const sheet = useRecordSheet();
    const columns = useMemo(() => {
        const recordColumns = resources[kind].columns.map((key, index) => ({
            id: key,
            accessorFn: (row) => valueAt(row, key),
            header: ({ column }) => {
                const direction = column.getIsSorted();
                const SortIcon =
                    direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowDownUp;
                return (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={column.getToggleSortingHandler()}
                        aria-label={
                            "Sort this page by " +
                            columnLabel(key) +
                            (direction ? ", " + direction : "")
                        }
                    >
                        {columnLabel(key)} <SortIcon aria-hidden="true" />
                    </Button>
                );
            },
            cell: ({ row, getValue, table }) => {
                const value = formatValue(getValue(), key);
                if (index === 0)
                    return (
                        <RecordLink kind={kind} id={row.original.id} name={value} onOpen={table.options.meta.openRecord} />
                    );
                if (key === "status" || key === "approval_status")
                    return <Badge variant="outline">{value}</Badge>;
                return value;
            },
        }));
        recordColumns.push({
            id: "actions",
            header: () => <span className="block text-right">Actions</span>,
            cell: ({ row, table }) => (
                <div className="flex justify-end">
                    <RecordMenu kind={kind} id={row.original.id}
                        name={formatValue(valueAt(row.original, resources[kind].columns[0]))}
                        onOpen={table.options.meta.openRecord} />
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
                            formatValue(valueAt(row.original, resources[kind].columns[0]))
                        }
                        checked={row.getIsSelected()}
                        onCheckedChange={(checked) => row.toggleSelected(checked)}
                    />
                ),
            },
            ...recordColumns,
        ];
    }, [kind]);
    const table = useReactTable({
        data: rows,
        columns,
        meta: { openRecord: sheet.open },
        state: { sorting, rowSelection: selected },
        onSortingChange: setSorting,
        onRowSelectionChange: setSelected,
        getRowId: (row) => String(row.id),
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
    });
    const selection = table.getSelectedRowModel().rows.map((row) => row.original);
    return (
        <>
            <RecordSheet record={sheet.record} onClose={sheet.close} />
            {selection.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-primary/8 px-3 py-2 text-sm">
                    <span className="font-medium text-primary">{selection.length} selected</span>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                            downloadRecords(kind + "-selected", resources[kind].columns, selection)
                        }
                    >
                        <Download />
                        Export selected
                    </Button>
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelected({})}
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
            <Table>
                <TableHeader>
                    {table.getHeaderGroups().map((group) => (
                        <TableRow key={group.id}>
                            {group.headers.map((header) => (
                                <TableHead
                                    key={header.id}
                                    aria-sort={
                                        { asc: "ascending", desc: "descending" }[
                                            header.column.getIsSorted()
                                        ] ?? "none"
                                    }
                                >
                                    {flexRender(
                                        header.column.columnDef.header,
                                        header.getContext(),
                                    )}
                                </TableHead>
                            ))}
                        </TableRow>
                    ))}
                </TableHeader>
                <TableBody>
                    {table.getRowModel().rows.map((row) => (
                        <TableRow
                            key={row.id}
                            className={
                                row.getIsSelected() ? "bg-primary/8 hover:bg-primary/12" : undefined
                            }
                        >
                            {row.getVisibleCells().map((cell) => (
                                <TableCell key={cell.id}>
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

export function ResourceList({ kind }) {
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
    if (kind === "providers") filters.status ??= "pending";
    const page = readPage(params.get("page"));
    const size = readPageSize(params.get("size"));
    const invalidDates = Boolean(
        filters.date_from && filters.date_to && filters.date_to < filters.date_from,
    );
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
                    {kind === "categories" && (
                        <Button
                            variant="outline"
                            render={<Link to="/categories/new" />}
                            nativeButton={false}
                        >
                            Create category
                        </Button>
                    )}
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
                        allowAny={kind !== "providers" || name !== "status"}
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
                <div className="space-y-3 rounded-2xl border bg-card p-3">
                    {result.data.length ? (
                        <RecordsTable
                            key={params.toString()}
                            kind={kind}
                            rows={result.data}
                        />
                    ) : (
                        <p className="p-4 text-sm text-muted-foreground">
                            No records match the current filters.
                        </p>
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
