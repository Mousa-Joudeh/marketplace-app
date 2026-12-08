import { lazy, Suspense, useCallback, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { adminPages } from "@/config/admin-navigation";
import { PageHeading } from "@/components/layout/page-heading";
import { records } from "@/services/api/resources";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryEditorDialog, DeleteCategoryDialog, RecordContextActions } from "./record-detail-actions";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { getRecordSections } from "./record-detail-fields";
import { columnLabel, formatValue, recordTitle, resourceDescriptions, resources } from "./resources";

export { reviewDecisionBody } from "./record-detail-actions";

const RecordDetailContent = lazy(() => import("./record-detail-content"));

function Value({ value, field }) {
	if (Array.isArray(value))
		return value.length ? (
			<ul className="space-y-3">
				{value.map((item, index) => (
					<li
						key={item?.id ?? index}
						className="rounded-lg border p-3"
					>
						<Value value={item} />
					</li>
				))}
			</ul>
		) : (
			"—"
		);
	if (value && typeof value === "object") return <Fields row={value} />;
	return formatValue(value, field);
}

function Fields({ row }) {
	return (
		<dl className="grid min-w-0 gap-4 sm:grid-cols-2">
			{Object.entries(row).map(([key, value]) => (
				<div
					key={key}
					className={Array.isArray(value) ? "sm:col-span-2" : "min-w-0"}
				>
					<dt className="text-muted-foreground mb-1 text-sm">{columnLabel(key)}</dt>
					<dd className="text-sm break-words whitespace-pre-wrap">
						<Value
							value={value}
							field={key}
						/>
					</dd>
				</div>
			))}
		</dl>
	);
}

export function CategoryCreate() {
	return (
		<Navigate
			to={adminPages.categories.path + "?create=1"}
			replace
		/>
	);
}

function useRecordDetail(kind, id) {
	const client = useQueryClient();
	const scoped = Boolean(getRecordSections(kind));
	const subscribe = useCallback(
		(listener) => (scoped ? client.getQueryCache().subscribe(listener) : () => {}),
		[client, scoped],
	);
	const adminId = useSyncExternalStore(
		subscribe,
		() => (scoped ? client.getQueryData(["admin-session"])?.id : undefined),
		() => undefined,
	);
	const query = useQuery({
		queryKey: scoped ? ["record", kind, String(id), adminId] : ["record", kind, String(id)],
		enabled: !scoped || adminId != null,
		queryFn: ({ signal }) => records.detail(kind, id, signal),
	});
	return { query, adminId };
}

function RecordLoadState({ query }) {
	if (query.isPending)
		return (
			<Skeleton
				aria-label="Loading record"
				className="h-48"
			/>
		);
	const missing = query.error?.status === 404 || (!query.isError && !query.data?.data);
	return (
		<div
			role="alert"
			className="grid justify-items-start gap-2 rounded-xl border p-4"
		>
			<h2 className="font-semibold">{missing ? "Record unavailable" : "Could not load record"}</h2>
			<p className="text-muted-foreground text-sm">{query.error?.message ?? "The server returned no record."}</p>
			<Button
				variant="outline"
				onClick={() => query.refetch()}
			>
				Retry
			</Button>
		</div>
	);
}

export function CategoryEditDialog({ id, name, open, trigger, onClose }) {
	const { query } = useRecordDetail("categories", id);
	const row = query.data?.data;
	if (!query.isPending && !query.isError && row) {
		return (
			<CategoryEditorDialog
				key={id}
				{...{ row, open, trigger, onClose }}
			/>
		);
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
		>
			<DialogContent finalFocus={() => (trigger?.isConnected ? trigger : undefined)}>
				<DialogHeader>
					<DialogTitle>Edit category</DialogTitle>
					<DialogDescription>{name}</DialogDescription>
				</DialogHeader>
				<RecordLoadState query={query} />
			</DialogContent>
		</Dialog>
	);
}

function CategoryActions({ row, afterDelete }) {
	const [action, setAction] = useState(null);
	function open(mode, trigger) {
		setAction({ mode, trigger, open: true });
	}
	function close() {
		setAction((current) => ({ ...current, open: false }));
	}
	return (
		<div className="flex flex-wrap gap-2">
			<Button
				variant="outline"
				onClick={(event) => open("edit", event.currentTarget)}
			>
				<Pencil aria-hidden="true" /> Edit category
			</Button>
			<Button
				variant="destructive"
				onClick={(event) => open("delete", event.currentTarget)}
			>
				<Trash2 aria-hidden="true" /> Delete category
			</Button>
			{action?.mode === "edit" && (
				<CategoryEditorDialog
					row={row}
					open={action.open}
					trigger={action.trigger}
					onClose={close}
				/>
			)}
			{action?.mode === "delete" && (
				<DeleteCategoryDialog
					id={row.id}
					name={row.name}
					open={action.open}
					trigger={action.trigger}
					onClose={close}
					onDeleted={afterDelete}
				/>
			)}
		</div>
	);
}

export function ResourceDetail({ kind }) {
	const { id } = useParams();
	const location = useLocation();
	const { query, adminId } = useRecordDetail(kind, id);
	const navigate = useNavigate();
	const listPath = adminPages[kind].path;
	const listSearch = location.state?.recordListSearch;
	const listDestination = { pathname: listPath, search: typeof listSearch === "string" ? listSearch : "" };
	const row = query.data?.data;
	return (
		<section className="grid min-w-0 gap-5">
			<Link
				className="text-muted-foreground inline-flex w-fit items-center gap-2 text-sm hover:underline"
				to={listDestination}
			>
				<ArrowLeft
					className="size-4"
					aria-hidden="true"
				/>{" "}
				Back to {resources[kind].title}
			</Link>
			{query.isPending || query.isError || !row ? (
				<RecordLoadState query={query} />
			) : (
				<>
					{getRecordSections(kind) ? (
						<Suspense fallback={<Skeleton className="h-48" />}>
							<RecordDetailContent
								kind={kind}
								row={row}
								providerPanel={
									kind === "providers" && (
										<RecordContextActions
											kind={kind}
											row={row}
											adminId={adminId}
										/>
									)
								}
								actions={
									kind === "categories" ? (
										<CategoryActions
											key={id}
											row={row}
											afterDelete={() => navigate(listDestination, { replace: true })}
										/>
									) : (
										kind !== "providers" && (
											<RecordContextActions
												kind={kind}
												row={row}
												adminId={adminId}
											/>
										)
									)
								}
							/>
						</Suspense>
					) : (
						<>
							<PageHeading
								title={recordTitle(row)}
								description={resourceDescriptions[kind].detail}
							/>
							<RecordContextActions
								kind={kind}
								row={row}
								adminId={adminId}
							/>
							<Card>
								<CardContent>
									<Fields row={row} />
								</CardContent>
							</Card>
						</>
					)}
				</>
			)}
		</section>
	);
}

export function RecordSheetContent({ kind, id, onClose }) {
	const { query, adminId } = useRecordDetail(kind, id);
	const row = query.data?.data;
	if (query.isPending || query.isError || !row) return <RecordLoadState query={query} />;
	const actions =
		kind === "categories" ? (
			<CategoryActions
				key={id}
				row={row}
				afterDelete={onClose}
			/>
		) : (
			<RecordContextActions
				kind={kind}
				row={row}
				adminId={adminId}
			/>
		);
	if (!getRecordSections(kind))
		return (
			<div className="grid gap-4">
				{actions}
				<Fields row={row} />
			</div>
		);
	return (
		<Suspense fallback={<Skeleton className="h-48" />}>
			<RecordDetailContent
				kind={kind}
				row={row}
				compact
				actions={kind !== "providers" && actions}
				providerPanel={kind === "providers" && actions}
			/>
		</Suspense>
	);
}
