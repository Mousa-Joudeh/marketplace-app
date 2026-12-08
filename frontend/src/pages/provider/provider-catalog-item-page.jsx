import { useEffect, useState } from "react";
import { Link, useLocation, useMatches, useNavigate, useOutletContext, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { workspaceError } from "@/features/provider/shared/provider-workspace.api.js";
import { providerCatalog } from "@/features/provider/catalog/api/provider-catalog.api.js";
import {
	catalogLabels,
	compositionPayload,
	money,
	stock,
} from "@/features/provider/catalog/utils/provider-catalog-model.js";
import {
	ProviderCatalogDetails,
	ProviderCatalogForm,
} from "@/features/provider/catalog/components/provider-catalog-fields.jsx";
import {
	composeDraft,
	ProviderCatalogComposition,
} from "@/features/provider/catalog/components/provider-catalog-composition.jsx";
import { ProviderCatalogMedia } from "@/features/provider/catalog/components/provider-catalog-media.jsx";

const conflict =
	"A dependency, stock allocation or confirmed booking prevents this change. Review the refreshed listing.";
const actionError = (error) =>
	Object.assign(new Error(workspaceError(error, conflict)), {
		status: 422,
		errors: { listing: [workspaceError(error, conflict)] },
	});

function CompositionSummary({ rows, type }) {
	if (type === "equipment") return null;
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>{type === "packages" ? "Package composition" : "Associated equipment"}</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				{!rows.length && <p className="text-muted-foreground">No related items.</p>}
				<ul className="divide-y">
					{rows.map((row) => (
						<li
							key={row.type + row.id + row.is_optional}
							className="flex flex-wrap items-center gap-2 py-2"
						>
							<Link
								to={"/provider/catalog/" + row.type + "/" + row.id}
								className="underline"
							>
								{catalogLabels[row.type][0]} #{row.id}
							</Link>
							<Badge variant="outline">{row.is_optional ? "Optional" : "Included"}</Badge>
							<span>×{row.quantity}</span>
							{row.duration_minutes && <span>{row.duration_minutes} min</span>}
							{row.addon_price != null && (
								<span>
									{money(Number(row.addon_price))}{" "}
									{row.addon_pricing_unit === "per_hour" ? "per hour" : "per booking"}
								</span>
							)}
							{row.notes && <span className="text-muted-foreground">{row.notes}</span>}
						</li>
					))}
				</ul>
			</CardContent>
		</Card>
	);
}

function CatalogWorkspace({ type, mode, item, user, onDenied, scope }) {
	const [rows, setRows] = useState(() => composeDraft(item?.items ?? []));
	const [confirm, setConfirm] = useState(false);
	const [pendingRemoval, setPendingRemoval] = useState(null);
	const [reloadingComposition, setReloadingComposition] = useState(false);
	const [compositionReloadError, setCompositionReloadError] = useState(null);
	const { state } = useLocation();
	const [notice, setNotice] = useState(state?.catalogSaved ? "Listing details saved." : "");
	const client = useQueryClient();
	const navigate = useNavigate();
	const root = "/provider/catalog/" + type;
	const id = item ? String(item.id) : null;
	const detail = root + (id ? "/" + id : "");
	const [singular] = catalogLabels[type];
	const edit = mode === "edit";
	const create = mode === "new";
	const published = item?.status === "published";
	useEffect(() => {
		window.scrollTo({ top: 0, behavior: "instant" });
	}, []);

	function refresh() {
		void client.invalidateQueries({ queryKey: [...scope, "catalog"] });
		void client.invalidateQueries({ queryKey: [...scope, "profile"] });
	}

	const save = useMutation({
		mutationFn: (body) => providerCatalog.save(type, id, body),
		onSuccess: (next) => {
			client.setQueryData([...scope, "catalog", type, "item", String(next.data.id)], next);
			refresh();
			if (create) navigate(root + "/" + next.data.id, { replace: true, state: { catalogSaved: true } });
			else setNotice("Listing details saved.");
		},
		onError: (error) => {
			if (error.status === 409) refresh();
		},
	});
	const composition = useMutation({
		mutationFn: (body) => providerCatalog.compose(type, id, body),
		onSuccess: ({ data }) => {
			setRows(composeDraft(data));
			client.setQueryData([...scope, "catalog", type, "item", id], (current) =>
				current ? { ...current, data: { ...current.data, items: data } } : current,
			);
			setPendingRemoval(null);
			refresh();
			setNotice("Composition saved.");
		},
		onError: (error) => {
			if (error.status === 409) refresh();
		},
	});
	const archive = useMutation({
		mutationFn: () => providerCatalog.remove(type, id),
		onSuccess: () => {
			refresh();
			navigate(root, { replace: true });
		},
		onError: (error) => {
			if (error.status === 409) refresh();
		},
	});
	const denied = useWorkspaceAccessErrors(
		onDenied,
		save.error,
		composition.error,
		archive.error,
		compositionReloadError,
	);
	if (denied) return null;
	const compositionConflict = composition.error?.status === 409;

	async function reloadComposition() {
		setNotice("");
		setReloadingComposition(true);
		setCompositionReloadError(null);
		try {
			const { data } = await client.fetchQuery({
				queryKey: [...scope, "catalog", type, "item", id],
				queryFn: ({ signal }) => providerCatalog.item(type, id, signal),
				staleTime: 0,
				gcTime: 0,
			});
			setRows(composeDraft(data.items ?? []));
			composition.reset();
			setPendingRemoval(null);
			setNotice("Current composition loaded.");
		} catch (error) {
			setCompositionReloadError(error);
		} finally {
			setReloadingComposition(false);
		}
	}

	const reloadAction = compositionConflict && (
		<div className="grid justify-items-start gap-2">
			<p
				role="alert"
				className="text-sm"
			>
				Review the current composition before saving again. Loading it discards unsaved composition edits.
			</p>
			<Button
				type="button"
				variant="outline"
				disabled={reloadingComposition}
				onClick={reloadComposition}
			>
				{reloadingComposition ? "Loading composition…" : "Load current composition"}
			</Button>
			{compositionReloadError && <p role="alert">{workspaceError(compositionReloadError)}</p>}
		</div>
	);
	const supportsComposition = type !== "equipment";
	const compositionPanel = (
		<ProviderCatalogComposition
			type={type}
			rows={rows}
			onChange={setRows}
			accountId={user.id}
			onDenied={onDenied}
		/>
	);

	async function saveListing(body) {
		if (create && type === "packages") {
			try {
				body.items = compositionPayload(type, rows);
			} catch (error) {
				throw Object.assign(error, { status: 422, errors: { items: [error.message] } });
			}
		}
		try {
			await save.mutateAsync(body);
		} catch (error) {
			throw error.status === 409 ? actionError(error) : error;
		}
	}

	return (
		<div className="mx-auto flex max-w-screen-xl min-w-0 flex-col gap-6">
			<Link
				to={root}
				className="text-muted-foreground self-start text-sm underline"
			>
				Back to {catalogLabels[type][1].toLowerCase()}
			</Link>
			<header className="flex flex-wrap items-end justify-between gap-3">
				<PageHeading
					title={create ? "New " + singular.toLowerCase() : edit ? "Edit " + item.title : item.title}
					description={
						create
							? "Create a draft, then add listing images and availability where applicable."
							: type === "equipment"
								? "Stock, pricing and listing media."
								: "Listing details, publication status and associated resources."
					}
				/>
				{item && !edit && (
					<div className="flex flex-wrap gap-2">
						{type !== "equipment" && (
							<Link
								className={buttonVariants({ variant: "outline" })}
								to={
									"/provider/availability?" +
									new URLSearchParams({ resource_type: type, resource_id: id })
								}
							>
								Manage availability
							</Link>
						)}
						<Link
							to={detail + "/edit"}
							className={buttonVariants()}
						>
							Edit listing
						</Link>
						<Button
							variant="outline"
							onClick={() => {
								archive.reset();
								setConfirm(true);
							}}
						>
							Archive
						</Button>
					</div>
				)}
			</header>
			{item && (
				<div className="flex flex-wrap items-center gap-2">
					<Badge
						variant="outline"
						className="capitalize"
					>
						{item.status}
					</Badge>
					{type === "equipment" && (
						<span className="text-sm">
							{stock(item)} usable of {item.stock_quantity} total
						</span>
					)}
					{published && (
						<p className="text-sm">
							Changes can return this listing and affected published listings to draft.
						</p>
					)}
					{type !== "equipment" && !published && (
						<span className="text-muted-foreground text-sm">Publication is managed by Admin.</span>
					)}
				</div>
			)}
			{notice && (
				<p
					role="status"
					className="text-sm"
				>
					{notice}
				</p>
			)}
			{create || edit ? (
				<ProviderCatalogForm
					type={type}
					record={item}
					accountId={user.id}
					onDenied={onDenied}
					onSave={saveListing}
				>
					{create && type === "packages" ? compositionPanel : null}
				</ProviderCatalogForm>
			) : (
				<>
					<div className="grid items-start gap-4 xl:grid-cols-2">
						<ProviderCatalogDetails
							type={type}
							item={item}
						/>
					</div>
					<CompositionSummary
						type={type}
						rows={item.items ?? []}
					/>
				</>
			)}
			{edit && supportsComposition && (
				<IdentityForm
					label={type === "packages" ? "Save package composition" : "Save equipment associations"}
					onSubmit={async () => {
						if (compositionConflict) return;
						setNotice("");
						let payload;
						try {
							payload = compositionPayload(type, rows);
						} catch (error) {
							throw Object.assign(error, { status: 422, errors: { items: [error.message] } });
						}
						const removesSavedItem = (item.items ?? []).some(
							(previous) =>
								!rows.some(
									(row) =>
										row.type === previous.type &&
										String(row.id) === String(previous.id) &&
										row.is_optional === previous.is_optional,
								),
						);
						if (removesSavedItem) {
							composition.reset();
							setPendingRemoval(payload);
							return;
						}
						try {
							await composition.mutateAsync(payload);
						} catch (error) {
							throw error.status === 409 ? actionError(error) : error;
						}
					}}
				>
					{compositionPanel}
					{!pendingRemoval && reloadAction}
				</IdentityForm>
			)}
			{item && (
				<ProviderCatalogMedia
					accountId={user.id}
					type={type}
					id={id}
					onDenied={onDenied}
					published={published}
				/>
			)}
			{pendingRemoval && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open && !composition.isPending) setPendingRemoval(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>Replace saved composition?</AlertDialogTitle>
						<AlertDialogDescription>
							This removes one or more saved associations. Published listings may return to draft.
						</AlertDialogDescription>
						{composition.isError && <p role="alert">{workspaceError(composition.error, conflict)}</p>}
						{reloadAction}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={composition.isPending}>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								disabled={composition.isPending || compositionConflict}
								onClick={() => composition.mutate(pendingRemoval)}
							>
								Save composition
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
			{confirm && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open && !archive.isPending) setConfirm(false);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>Archive {item.title}?</AlertDialogTitle>
						<AlertDialogDescription>
							The item will be removed from your catalog. Dependent listings or confirmed reservations may
							prevent archival.
						</AlertDialogDescription>
						{archive.isError && <p role="alert">{workspaceError(archive.error, conflict)}</p>}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={archive.isPending}>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								disabled={archive.isPending}
								onClick={() => archive.mutate()}
							>
								Archive listing
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</div>
	);
}

export function Component() {
	const { catalogType: type, catalogMode: mode } = useMatches().at(-1).handle;
	const { user, onDenied } = useOutletContext();
	const { id } = useParams();
	const scope = workspaceKey(user.id);
	const valid = mode === "new" || /^\d+$/.test(id ?? "");
	const query = useQuery({
		queryKey: [...scope, "catalog", type, "item", id],
		queryFn: ({ signal }) => providerCatalog.item(type, id, signal),
		enabled: mode !== "new" && valid,
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error);
	if (denied) return null;
	if (!valid) return <p role="alert">Listing not found.</p>;
	if (mode !== "new" && query.isPending)
		return (
			<Skeleton
				className="h-72"
				aria-label="Loading listing"
			/>
		);
	if (query.isError)
		return (
			<div
				role="alert"
				className="grid justify-items-start gap-3"
			>
				<p>{workspaceError(query.error)}</p>
				<Button onClick={() => query.refetch()}>Retry listing</Button>
				<Link to={"/provider/catalog/" + type}>Back to catalog</Link>
			</div>
		);
	return (
		<CatalogWorkspace
			key={type + ":" + mode + ":" + id}
			type={type}
			mode={mode}
			item={query.data?.data}
			user={user}
			scope={scope}
			onDenied={onDenied}
		/>
	);
}
