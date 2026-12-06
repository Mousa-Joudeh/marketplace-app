import { adminPages } from "@/config/admin-navigation";
import { PageHeading } from "@/components/layout/page-heading";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { records } from "@/services/api/resources";
import { request } from "../../services/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { columnLabel, formatValue, recordTitle, resourceDescriptions, resourcePath, resources } from "./resources";
import { toastManager, useNotifications } from "@/store/notifications";

const categorySchema = z.object({
	name: z.string().trim().min(1).max(255),
	slug: z
		.string()
		.trim()
		.max(255)
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, digits, and single hyphens."),
	parent_id: z.string().refine((value) => !value || /^[1-9]\d*$/.test(value), "Enter a positive category ID."),
	description: z.string().max(10000),
	icon_key: z.string().max(120),
	sort_order: z
		.string()
		.refine(
			(value) => /^-?\d+$/.test(value) && Number(value) >= -2147483648 && Number(value) <= 2147483647,
			"Enter a signed 32-bit integer.",
		),
	is_active: z.boolean(),
});

function useWrite(kind) {
	const queryClient = useQueryClient();
	const notify = useNotifications((state) => state.add);
	return useMutation({
		mutationFn: ({ id, method, body, action }) => records.write(kind, id, method, body, action),
		onError: (error) => toastManager.add({ title: "Could not save changes", description: error.message }),
		onSuccess: () => {
			notify("Changes saved", resources[kind].title);
			return Promise.all(
				["records", "record", "dashboard", "work-queue", "global-search"].map((key) =>
					queryClient.invalidateQueries({ queryKey: [key] }),
				),
			);
		},
	});
}

function CategoryForm({ row, onSaved }) {
	const navigate = useNavigate();
	const mutation = useWrite("categories");
	const form = useForm({
		resolver: zodResolver(categorySchema),
		defaultValues: {
			name: row?.name ?? "",
			slug: row?.slug ?? "",
			parent_id: String(row?.parent_id ?? ""),
			description: row?.description ?? "",
			icon_key: row?.icon_key ?? "",
			sort_order: String(row?.sort_order ?? 0),
			is_active: row?.is_active ?? true,
		},
	});
	const { errors, isSubmitting } = form.formState;
	async function save(values) {
		try {
			const result = await mutation.mutateAsync({
				id: row?.id,
				method: row ? "PATCH" : "POST",
				body: {
					...values,
					parent_id: values.parent_id ? Number(values.parent_id) : null,
					description: values.description || null,
					icon_key: values.icon_key || null,
					sort_order: Number(values.sort_order),
				},
			});
			if (!row) navigate(adminPages.categories.path + "/" + result.data.id, { replace: true });
			else onSaved?.();
		} catch (error) {
			for (const [field, messages] of Object.entries(error.errors ?? {}))
				form.setError(field, { message: messages[0] });
			form.setError("root", { message: error.message });
		}
	}
	return (
		<Card className="max-w-2xl">
			<CardHeader>
				<h2 className="font-semibold">{row ? "Edit category" : "Category details"}</h2>
			</CardHeader>
			<CardContent>
				<form
					noValidate
					onSubmit={form.handleSubmit(save)}
					className="grid gap-(--form-gap) sm:grid-cols-2"
				>
					{["name", "slug", "parent_id", "icon_key", "sort_order", "description"].map((key) => {
						const Control = key === "description" ? Textarea : Input;
						const required = ["name", "slug"].includes(key);
						return (
							<div
								key={key}
								className={"space-y-2 " + (key === "description" ? "sm:col-span-2" : "")}
							>
								<Label htmlFor={key}>
									{columnLabel(key)}
									{required ? " *" : ""}
								</Label>
								<Control
									id={key}
									required={required}
									{...form.register(key)}
									aria-invalid={Boolean(errors[key])}
									aria-describedby={errors[key] ? key + "-error" : undefined}
								/>
								{errors[key] && (
									<p
										id={key + "-error"}
										className="text-destructive text-sm"
									>
										{errors[key].message}
									</p>
								)}
							</div>
						);
					})}
					<div className="flex items-center gap-2 sm:col-span-2">
						<Checkbox
							id="category-active"
							checked={form.watch("is_active")}
							onCheckedChange={(value) => form.setValue("is_active", value)}
						/>
						<Label htmlFor="category-active">Active</Label>
					</div>
					{errors.root && (
						<p
							role="alert"
							className="text-destructive sm:col-span-2"
						>
							{errors.root.message}
						</p>
					)}
					<div>
						<Button
							type="submit"
							disabled={isSubmitting}
						>
							{isSubmitting ? "Saving…" : "Save category"}
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	);
}

function actionsFor(kind, row) {
	if (kind === "categories") return [{ label: "Delete category", method: "DELETE" }];
	if (kind === "providers" && row.approval_status === "pending")
		return [
			{ label: "Approve provider", action: "approval", status: "approved", reason: true },
			{ label: "Reject provider", action: "approval", status: "rejected", reason: true },
		];
	if (kind === "users" && ["customer", "provider"].includes(row.role))
		return row.status === "active"
			? [{ label: "Suspend user", action: "status", status: "suspended", reason: true }]
			: [{ label: "Reactivate user", action: "status", status: "active", reason: true }];
	if (kind === "reviews" || ["spaces", "services", "packages"].includes(kind)) {
		if (row.status === "published") return [{ label: "Hide", action: "status", status: "hidden", reason: true }];
		if (["hidden", "draft"].includes(row.status))
			return [{ label: "Publish", action: "status", status: "published", reason: kind === "reviews" }];
	}
	return [];
}

export function reviewDecisionBody(status, reason, revision) {
	return { status, reason, ...(revision > 0 ? { application_revision: revision } : {}) };
}

function RecordActions({ kind, row, application, onReviewConflict }) {
	const [action, setAction] = useState(null);
	const mutation = useWrite(kind);
	const navigate = useNavigate();
	const form = useForm({
		resolver: zodResolver(z.object({ reason: z.string().trim().max(1000) })),
		defaultValues: { reason: "" },
	});
	async function submit({ reason }) {
		if (action.reason && !reason) {
			form.setError("reason", { message: "Enter a reason." });
			return;
		}
		try {
			await mutation.mutateAsync({
				id: row.id,
				method: action.method ?? "PATCH",
				action: action.action,
				body:
					action.action === "approval"
						? reviewDecisionBody(action.status, reason, action.revision)
						: action.method === "DELETE"
							? undefined
							: { status: action.status, ...(reason ? { reason } : {}) },
			});
			setAction(null);
			if (action.method === "DELETE") navigate(adminPages.categories.path, { replace: true });
		} catch (error) {
			if (action.action === "approval" && (error.status === 409 || error.errors?.application_revision)) {
				setAction(null);
				onReviewConflict();
				return;
			}
			form.setError(error.errors?.reason ? "reason" : "root", {
				message: error.errors?.reason?.[0] ?? error.message,
			});
		}
	}
	return (
		<div className="flex flex-wrap gap-2">
			{actionsFor(kind, row).map((item) => (
				<Button
					key={item.label}
					variant={item.method === "DELETE" ? "destructive" : "outline"}
					onClick={() => {
						form.reset();
						setAction({ ...item, revision: application?.application_revision });
					}}
				>
					{item.label}
				</Button>
			))}
			{action && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open && !mutation.isPending) setAction(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>{action.label}</AlertDialogTitle>
						<AlertDialogDescription>
							{recordTitle(row)}
							{action.revision > 0 ? ` · Application revision ${action.revision}` : ""}
						</AlertDialogDescription>
						<form
							onSubmit={form.handleSubmit(submit)}
							className="space-y-(--form-gap-tight)"
						>
							{action.reason && (
								<div className="space-y-2">
									<Label htmlFor="reason">Reason *</Label>
									<Textarea
										id="reason"
										required
										maxLength={1000}
										{...form.register("reason")}
									/>
									{form.formState.errors.reason && (
										<p
											role="alert"
											className="text-destructive"
										>
											{form.formState.errors.reason.message}
										</p>
									)}
								</div>
							)}
							{form.formState.errors.root && (
								<p
									role="alert"
									className="text-destructive"
								>
									{form.formState.errors.root.message}
								</p>
							)}
							<div className="flex justify-end gap-2">
								<Button
									type="button"
									variant="outline"
									disabled={mutation.isPending}
									onClick={() => setAction(null)}
								>
									Cancel
								</Button>
								<Button
									type="submit"
									disabled={mutation.isPending}
								>
									{mutation.isPending ? "Saving…" : "Confirm"}
								</Button>
							</div>
						</form>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</div>
	);
}

function ProviderReview({ row }) {
	const [conflict, setConflict] = useState(false);
	const application = useQuery({
		queryKey: ["record", "providers", String(row.id), "application"],
		queryFn: ({ signal }) => records.providerApplication(row.id, signal),
		refetchOnWindowFocus: false,
	});
	const data = application.data?.data;
	return (
		<section
			aria-label="Provider application"
			className="w-full space-y-3"
		>
			<h2 className="font-semibold">Provider application</h2>
			{conflict && (
				<p
					role="status"
					className="text-sm"
				>
					The application or its eligibility changed. Review the current details before confirming another
					decision.
				</p>
			)}
			{application.isFetching && (
				<Skeleton
					aria-label="Loading application"
					className="h-20"
				/>
			)}
			{application.isError && (
				<div
					role="alert"
					className="space-y-2"
				>
					<p>{application.error.message}</p>
					<Button
						variant="outline"
						onClick={() => application.refetch()}
					>
						Retry application
					</Button>
				</div>
			)}
			{data && !application.isFetching && !application.isError && (
				<>
					<Fields row={data} />
					{Number.isInteger(data.application_revision) && data.application_revision > 0 && (
						<div className="flex flex-wrap gap-2">
							{data.documents
								?.filter(({ type }) =>
									["identity", "business_registration", "business_authorization"].includes(type),
								)
								.map(({ type }) => (
									<a
										key={type}
										className={buttonVariants({ variant: "outline", size: "sm" })}
										href={`${resourcePath("providers")}/${encodeURIComponent(row.id)}/application/${data.application_revision}/documents/${type}`}
										target="_blank"
										rel="noopener"
									>
										Download {columnLabel(type).toLowerCase()} evidence
									</a>
								))}
						</div>
					)}
					<RecordActions
						kind="providers"
						row={{ ...row, approval_status: data.approval_status }}
						application={data}
						onReviewConflict={() => {
							setConflict(true);
							application.refetch();
						}}
					/>
				</>
			)}
		</section>
	);
}

function ProviderAccount({ id }) {
	const preview = useQuery({
		queryKey: ["record", "providers", String(id), "account-preview"],
		queryFn: ({ signal }) =>
			request(resourcePath("providers") + "/" + encodeURIComponent(id) + "?view=preview", { signal }),
	});
	const account = preview.data?.data?.related?.account;
	if (preview.isPending)
		return (
			<Skeleton
				aria-label="Loading provider account"
				className="h-9 w-44"
			/>
		);
	if (preview.isError)
		return (
			<Button
				size="sm"
				variant="outline"
				onClick={() => preview.refetch()}
			>
				Retry related account
			</Button>
		);
	if (account?.type !== "users" || !/^[1-9]\d*$/.test(account.id)) return null;
	return (
		<div className="flex flex-wrap items-center gap-3">
			<Link
				className={buttonVariants({ variant: "outline", size: "sm" })}
				to={adminPages.users.path + "/" + account.id}
			>
				Manage related account
			</Link>
			<span className="text-muted-foreground text-sm">
				{columnLabel(preview.data.data.account_status ?? "unknown")}
			</span>
		</div>
	);
}

function RecordContextActions({ kind, row }) {
	if (kind === "providers")
		return (
			<div className="flex w-full min-w-0 flex-col gap-3">
				<ProviderAccount id={row.id} />
				{row.approval_status === "pending" && <ProviderReview row={row} />}
			</div>
		);
	return (
		<RecordActions
			kind={kind}
			row={row}
		/>
	);
}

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

function CatalogImage({ src, image, listingName, index }) {
	const [failed, setFailed] = useState(false);
	return (
		<figure className="bg-card min-w-0 overflow-hidden rounded-xl border">
			<div className="bg-muted grid aspect-[4/3] place-items-center overflow-hidden">
				{failed ? (
					<p className="text-muted-foreground px-3 text-center text-sm">Image preview unavailable.</p>
				) : (
					<img
						src={src}
						loading="lazy"
						onError={() => setFailed(true)}
						alt={image.alt_text || listingName + " — photo " + (index + 1)}
						className="h-full w-full object-contain"
					/>
				)}
			</div>
			{(image.is_cover || image.caption) && (
				<figcaption className="space-y-1 px-3 py-2 text-sm">
					{image.is_cover && <p className="text-primary font-medium">Cover image</p>}
					{image.caption && <p className="text-muted-foreground break-words">{image.caption}</p>}
				</figcaption>
			)}
		</figure>
	);
}

function RecordFields({ kind, row }) {
	if (!["spaces", "services", "packages"].includes(kind)) return <Fields row={row} />;

	const { images = [], ...fields } = row;
	const imageBase = resourcePath(kind) + "/" + row.id + "/images/";
	return (
		<div className="space-y-6">
			<section className="space-y-3">
				<h2 className="font-semibold">Images</h2>
				{images.length ? (
					<div className="grid gap-3 sm:grid-cols-2">
						{images.map((image, index) => (
							<CatalogImage
								key={image.id}
								src={imageBase + image.id}
								image={image}
								listingName={recordTitle(row)}
								index={index}
							/>
						))}
					</div>
				) : (
					<p className="text-muted-foreground text-sm">No images for this listing.</p>
				)}
			</section>
			<Fields row={fields} />
		</div>
	);
}

export function CategoryCreate() {
	return (
		<section className="space-y-5">
			<Link
				className="text-sm underline"
				to={adminPages.categories.path}
			>
				Categories
			</Link>
			<PageHeading
				title="Create category"
				description="Add a category to group related marketplace listings."
			/>
			<CategoryForm />
		</section>
	);
}

export function ResourceDetail({ kind }) {
	const { id } = useParams();
	const query = useRecordDetail(kind, id);
	const row = query.data?.data;
	return (
		<section className="space-y-5">
			<Link
				className="text-sm underline"
				to={adminPages[kind].path}
			>
				{resources[kind].title}
			</Link>
			{query.isPending ? (
				<Skeleton className="h-48" />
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
					<div className="flex flex-wrap items-center justify-between gap-3">
						<PageHeading
							title={recordTitle(row)}
							description={resourceDescriptions[kind].detail}
						/>
						<RecordContextActions
							key={id}
							kind={kind}
							row={row}
						/>
					</div>
					<Card>
						<CardContent>
							<RecordFields
								kind={kind}
								row={row}
							/>
						</CardContent>
					</Card>
					{kind === "categories" && (
						<CategoryForm
							key={id}
							row={row}
						/>
					)}
				</>
			)}
		</section>
	);
}

function useRecordDetail(kind, id) {
	return useQuery({
		queryKey: ["record", kind, String(id)],
		queryFn: ({ signal }) => records.detail(kind, id, signal),
	});
}

function DeleteCategory({ id, name, onClose }) {
	const mutation = useWrite("categories");
	return (
		<div className="space-y-4">
			<p>
				Delete <strong>{name}</strong> from the marketplace catalog?
			</p>
			<p className="text-muted-foreground text-sm">
				Categories linked to other records must be unlinked before they can be deleted.
			</p>
			{mutation.isError && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{mutation.error.message}
				</p>
			)}
			<div className="flex justify-end gap-2">
				<Button
					variant="outline"
					onClick={onClose}
					disabled={mutation.isPending}
				>
					Cancel
				</Button>
				<Button
					variant="destructive"
					disabled={mutation.isPending}
					onClick={() => mutation.mutate({ id, method: "DELETE" }, { onSuccess: onClose })}
				>
					{mutation.isPending ? "Deleting…" : "Delete category"}
				</Button>
			</div>
		</div>
	);
}

function RecordSheetDetails({ kind, id, mode, onClose }) {
	const query = useRecordDetail(kind, id);
	if (query.isPending) return <Skeleton className="h-48" />;
	if (query.isError)
		return (
			<div
				role="alert"
				className="space-y-3"
			>
				<p>{query.error.message}</p>
				<Button onClick={() => query.refetch()}>Retry</Button>
			</div>
		);
	const row = query.data.data;
	if (mode === "edit")
		return (
			<CategoryForm
				row={row}
				onSaved={onClose}
			/>
		);
	return (
		<div className="space-y-5">
			{kind !== "categories" && (
				<RecordContextActions
					kind={kind}
					row={row}
				/>
			)}
			<RecordFields
				kind={kind}
				row={row}
			/>
		</div>
	);
}

export function RecordSheetContent({ kind, id, name, mode, onClose }) {
	if (mode === "delete")
		return (
			<DeleteCategory
				id={id}
				name={name}
				onClose={onClose}
			/>
		);
	return (
		<RecordSheetDetails
			kind={kind}
			id={id}
			mode={mode}
			onClose={onClose}
		/>
	);
}
