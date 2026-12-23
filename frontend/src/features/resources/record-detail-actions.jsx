import { adminPages } from "@/config/admin-navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useBeforeUnload, useBlocker, useNavigate } from "react-router";
import { z } from "zod";
import { records } from "@/services/api/resources";
import { request } from "../../services/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../../components/ui/dialog";
import { columnLabel, formatValue, recordTitle, resourcePath, resources } from "./resources";
import { toastManager, useNotifications } from "@/store/notifications";

const categorySchema = z.object({
	name: z.string().trim().min(1).max(255),
	slug: z
		.string()
		.trim()
		.max(255)
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, digits, and single hyphens."),
	parent_id: z.string().refine((value) => !value || /^[1-9]\d{0,18}$/.test(value), "Enter a positive category ID."),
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

export function CategoryEditorDialog({ row, open, onClose, trigger }) {
	const formId = useId();
	const allowNavigation = useRef(false);
	const submission = useRef(false);
	const cancelDiscard = useRef(null);
	const [discard, setDiscard] = useState(false);
	useEffect(() => {
		if (open) allowNavigation.current = false;
	}, [open]);
	const navigate = useNavigate();
	const mutation = useWrite("categories");
	const [confirmDeactivation, setConfirmDeactivation] = useState(false);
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
	const { errors, isSubmitting, isDirty } = form.formState;
	const pending = isSubmitting || mutation.isPending;
	function closeEditor() {
		allowNavigation.current = true;
		form.reset();
		onClose();
	}

	function requestClose() {
		const decision = categoryDismissal(pending || submission.current, isDirty);
		if (decision === "confirm") setDiscard(true);
		else if (decision === "close") closeEditor();
	}

	async function save(values) {
		await runDialogSubmission(submission, async () => {
			try {
				const parentId = Number(values.parent_id);
				const result = await mutation.mutateAsync({
					id: row?.id,
					method: row ? "PATCH" : "POST",
					body: {
						...values,
						parent_id: !values.parent_id
							? null
							: Number.isSafeInteger(parentId)
								? parentId
								: values.parent_id,
						description: values.description || null,
						icon_key: values.icon_key || null,
						sort_order: Number(values.sort_order),
					},
				});
				allowNavigation.current = true;
				if (!row) navigate(adminPages.categories.path + "/" + result.data.id, { replace: true });
				else closeEditor();
			} catch (error) {
				for (const [field, messages] of Object.entries(error.errors ?? {}))
					form.setError(field, { message: messages[0] });
				form.setError("root", { message: error.message });
			}
		});
	}
	const fields = (
		<form
			id={formId}
			noValidate
			onSubmit={form.handleSubmit((values) => {
				if (row?.is_active && !values.is_active) setConfirmDeactivation(true);
				else return save(values);
			})}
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
						<Label htmlFor={formId + "-" + key}>
							{columnLabel(key)}
							{required ? " *" : ""}
						</Label>
						<Control
							id={formId + "-" + key}
							required={required}
							{...form.register(key)}
							aria-invalid={Boolean(errors[key])}
							aria-describedby={errors[key] ? formId + "-" + key + "-error" : undefined}
						/>
						{errors[key] && (
							<p
								id={formId + "-" + key + "-error"}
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
					id={formId + "-active"}
					checked={form.watch("is_active")}
					onCheckedChange={(value) => form.setValue("is_active", value, { shouldDirty: true })}
				/>
				<Label htmlFor={formId + "-active"}>Active</Label>
			</div>
			{errors.root && (
				<p
					role="alert"
					className="text-destructive sm:col-span-2"
				>
					{errors.root.message}
				</p>
			)}
		</form>
	);
	const title = row ? "Edit category" : "Create category";
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) requestClose();
			}}
		>
			<DialogContent
				className="max-h-[calc(100dvh-2rem)] [scrollbar-width:none] overflow-y-auto overscroll-contain sm:max-w-xl [&::-webkit-scrollbar]:hidden"
				finalFocus={() => {
					const target = trigger?.current ?? trigger;
					return target?.isConnected ? target : undefined;
				}}
				showCloseButton={!pending}
			>
				<DialogHeader className="pr-8">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>
						{row
							? "Update the details for " + row.name + "."
							: "Add a category to group related marketplace listings."}
					</DialogDescription>
				</DialogHeader>
				{fields}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={pending}
						onClick={requestClose}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						form={formId}
						disabled={pending}
					>
						{pending ? "Saving…" : "Save category"}
					</Button>
				</DialogFooter>
			</DialogContent>
			{open && (isDirty || pending) && (
				<CategoryNavigationGuard
					dirty={isDirty}
					pending={pending}
					allow={allowNavigation}
					resetForm={form.reset}
				/>
			)}
			<DiscardCategoryDialog
				open={discard}
				onKeep={() => setDiscard(false)}
				onDiscard={() => {
					setDiscard(false);
					closeEditor();
				}}
				cancelRef={cancelDiscard}
			/>
			<Dialog
				open={confirmDeactivation}
				onOpenChange={(next) => {
					if (!pending && !submission.current) setConfirmDeactivation(next);
				}}
			>
				<DialogContent showCloseButton={!pending}>
					<DialogHeader>
						<DialogTitle>Deactivate category?</DialogTitle>
						<DialogDescription>
							Linked records must be reassigned before this category can be deactivated.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={pending}
							onClick={() => setConfirmDeactivation(false)}
						>
							Cancel
						</Button>
						<Button
							variant="destructive"
							disabled={pending}
							onClick={form.handleSubmit(async (values) => {
								await save(values);
								setConfirmDeactivation(false);
							})}
						>
							{pending ? "Saving…" : "Deactivate category"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Dialog>
	);
}

export function categoryDismissal(pending, dirty) {
	return pending ? "wait" : dirty ? "confirm" : "close";
}

export async function runDialogSubmission(lock, submit) {
	if (lock.current) return;
	lock.current = true;
	try {
		return await submit();
	} finally {
		lock.current = false;
	}
}

function DiscardCategoryDialog({ open, onKeep, onDiscard, cancelRef }) {
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) onKeep();
			}}
		>
			<DialogContent
				initialFocus={cancelRef}
				showCloseButton={false}
			>
				<DialogHeader>
					<DialogTitle>Discard unsaved changes?</DialogTitle>
					<DialogDescription>Your category changes will be lost.</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button
						ref={cancelRef}
						variant="outline"
						onClick={onKeep}
					>
						Keep editing
					</Button>
					<Button
						variant="destructive"
						onClick={onDiscard}
					>
						Discard changes
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function CategoryNavigationGuard({ dirty, pending, allow, resetForm }) {
	const stay = useRef(null);
	const blocker = useBlocker(() => !allow.current && (dirty || pending));
	useBeforeUnload((event) => {
		if (allow.current) return;
		event.preventDefault();
		event.returnValue = "";
	});
	useEffect(() => {
		if (pending && blocker.state === "blocked") blocker.reset();
	}, [blocker, pending]);
	return (
		<DiscardCategoryDialog
			open={blocker.state === "blocked" && !pending}
			cancelRef={stay}
			onKeep={() => blocker.reset?.()}
			onDiscard={() => {
				const proceed = blocker.proceed;
				proceed?.();
				resetForm();
			}}
		/>
	);
}

export function actionsFor(kind, row) {
	if (kind === "bookings" && row.status === "confirmed" && row.cancellation_request?.state === "pending") {
		const requestId = row.cancellation_request.id ?? row.cancellation_request.requested_at;
		if (!requestId) return [];
		return [
			{ label: "Approve cancellation", decision: "approve", variant: "destructive" },
			{ label: "Reject cancellation", decision: "reject" },
		].map((item) => ({ ...item, action: "cancellation", reason: true, requestId }));
	}
	if (kind === "providers" && row.approval_status === "pending")
		return [
			{ label: "Approve provider", action: "approval", status: "approved", reason: true, variant: "default" },
			{ label: "Reject provider", action: "approval", status: "rejected", reason: true, variant: "destructive" },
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
	const client = useQueryClient();
	const submission = useRef(false);
	const trigger = useRef(null);
	const form = useForm({
		resolver: zodResolver(z.object({ reason: z.string().trim().max(1000) })),
		defaultValues: { reason: "" },
	});
	async function submit({ reason }) {
		if (action.reason && !reason) {
			form.setError("reason", { message: "Enter a reason." });
			return;
		}
		await runDialogSubmission(submission, async () => {
			try {
				await mutation.mutateAsync({
					id: row.id,
					method: action.action === "cancellation" ? "POST" : "PATCH",
					action: action.action,
					body:
						action.action === "cancellation"
							? { reason, decision: action.decision, request_id: action.requestId }
							: action.action === "approval"
								? reviewDecisionBody(action.status, reason, action.revision)
								: { status: action.status, ...(reason ? { reason } : {}) },
				});
				setAction(null);
			} catch (error) {
				if (action.action === "approval" && (error.status === 409 || error.errors?.application_revision)) {
					setAction(null);
					onReviewConflict();
					return;
				}
				if (action.action === "cancellation" && error.status === 409) {
					setAction(null);
					await client.invalidateQueries({ queryKey: ["record", "bookings"] });
					return;
				}
				if (kind === "reviews" && error.status === 409) {
					await Promise.all(
						["records", "record"].map((key) => client.invalidateQueries({ queryKey: [key, "reviews"] })),
					);
				}
				form.setError(error.errors?.reason ? "reason" : "root", {
					message: error.errors?.reason?.[0] ?? error.message,
				});
			}
		});
	}
	return (
		<div className="flex flex-wrap gap-2">
			{actionsFor(kind, row).map((item) => (
				<Button
					key={item.label}
					variant={item.variant ?? "outline"}
					onClick={(event) => {
						trigger.current = event.currentTarget;
						form.reset();
						setAction({ ...item, revision: application?.application_revision });
					}}
				>
					{item.label}
				</Button>
			))}
			{action && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open && !mutation.isPending && !submission.current) setAction(null);
					}}
				>
					<DialogContent finalFocus={() => (trigger.current?.isConnected ? trigger.current : undefined)}>
						<DialogTitle>{action.label}</DialogTitle>
						<DialogDescription>
							{recordTitle(row)}
							{action.decision === "approve"
								? " · This cancels the booking and queues a full refund for an eligible payment."
								: ""}
							{action.revision > 0 ? ` · Application revision ${action.revision}` : ""}
						</DialogDescription>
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
									onClick={() => {
										if (!submission.current) setAction(null);
									}}
								>
									Cancel
								</Button>
								<Button
									type="submit"
									variant={action.variant ?? "default"}
									disabled={mutation.isPending}
								>
									{mutation.isPending ? "Saving…" : "Confirm"}
								</Button>
							</div>
						</form>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}

function ProviderReviewCard({ row, adminId }) {
	const [conflict, setConflict] = useState(false);
	const pending = row.approval_status === "pending";
	const application = useQuery({
		queryKey: ["record", "providers", String(row.id), adminId, "application"],
		queryFn: ({ signal }) => records.providerApplication(row.id, signal),
		refetchOnWindowFocus: false,
		enabled: pending,
	});
	const data = application.data?.data;
	return (
		<Card
			size="sm"
			className="min-w-0"
		>
			<CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b">
				<CardTitle
					role="heading"
					aria-level={2}
				>
					Provider access and review
				</CardTitle>
				{pending && data && !application.isFetching && !application.isError && (
					<RecordActions
						kind="providers"
						row={{ ...row, approval_status: data.approval_status }}
						application={data}
						onReviewConflict={() => {
							setConflict(true);
							application.refetch();
						}}
					/>
				)}
			</CardHeader>
			<CardContent className="grid gap-4">
				{pending && (
					<section
						aria-label="Provider application"
						className="grid min-w-0 gap-4"
					>
						{conflict && (
							<p
								role="status"
								className="text-sm"
							>
								The application or its eligibility changed. Review the current details before confirming
								another decision.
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
								{data.missing_fields?.length > 0 && (
									<div className="bg-muted rounded-lg px-3 py-2 text-sm">
										<p className="font-medium">Missing information</p>
										<p className="text-muted-foreground wrap-anywhere">
											{data.missing_fields.map(columnLabel).join(", ")}
										</p>
									</div>
								)}
								<dl className="grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
									{[
										"provider_type",
										"legal_name",
										"business_legal_name",
										"business_registration_number",
										"business_authority_basis",
										"email_verified",
										"application_revision",
										"submitted_at",
										"reviewed_at",
										"decision_reason",
										"required_documents",
									]
										.filter((field) => {
											const value = data[field];
											if (field === "application_revision") return value > 0;
											return Array.isArray(value)
												? value.length > 0
												: value != null && value !== "";
										})
										.map((field) => (
											<div
												key={field}
												className="min-w-0"
											>
												<dt className="text-muted-foreground">
													{field === "email_verified"
														? "Email verification"
														: columnLabel(field)}
												</dt>
												<dd className="wrap-anywhere">
													{field === "email_verified"
														? data[field]
															? "Verified"
															: "Unverified"
														: Array.isArray(data[field])
															? data[field].map(columnLabel).join(", ") || "None"
															: formatValue(data[field], field)}
												</dd>
											</div>
										))}
								</dl>
								{data.documents?.length > 0 && (
									<div className="grid gap-2">
										<h3 className="text-sm font-medium">Submitted documents</h3>
										{data.documents
											?.filter(({ type }) =>
												[
													"identity",
													"business_registration",
													"business_authorization",
												].includes(type),
											)
											.map(({ type, uploaded_at, mime_type }) => (
												<div
													key={type}
													className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"
												>
													<div className="min-w-0">
														<p className="font-medium">{columnLabel(type)}</p>
														<p className="text-muted-foreground text-xs wrap-anywhere">
															{[
																mime_type,
																uploaded_at && formatValue(uploaded_at, "uploaded_at"),
															]
																.filter(Boolean)
																.join(" · ")}
														</p>
													</div>
													{Number.isInteger(data.application_revision) &&
														data.application_revision > 0 && (
															<a
																className={buttonVariants({
																	variant: "outline",
																	size: "sm",
																})}
																href={`${resourcePath("providers")}/${encodeURIComponent(row.id)}/application/${data.application_revision}/documents/${type}`}
																target="_blank"
																rel="noopener"
															>
																Download {columnLabel(type).toLowerCase()} evidence
															</a>
														)}
												</div>
											))}
									</div>
								)}
							</>
						)}
					</section>
				)}
				<div className={pending ? "border-t pt-3" : undefined}>
					<ProviderAccount
						id={row.id}
						adminId={adminId}
					/>
				</div>
			</CardContent>
		</Card>
	);
}

function ProviderAccount({ id, adminId }) {
	const preview = useQuery({
		queryKey: ["record", "providers", String(id), adminId, "account-preview"],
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
		<div className="flex flex-wrap items-center justify-between gap-2">
			<p className="text-sm font-medium">
				Related account{" "}
				<span className="text-muted-foreground font-normal">
					· {columnLabel(preview.data.data.account_status ?? "unknown")}
				</span>
			</p>
			<Link
				className={buttonVariants({ variant: "outline", size: "sm" })}
				to={adminPages.users.path + "/" + account.id}
			>
				Manage related account
			</Link>
		</div>
	);
}

export function RecordContextActions({ kind, row, adminId }) {
	if (kind === "providers")
		return (
			<ProviderReviewCard
				row={row}
				adminId={adminId}
			/>
		);
	return (
		<RecordActions
			key={kind + ":" + row.id}
			kind={kind}
			row={row}
		/>
	);
}

export function DeleteCategoryDialog({ id, name, open, trigger, onClose, onDeleted = onClose }) {
	const mutation = useWrite("categories");
	const submission = useRef(false);
	const cancel = useRef(null);
	return (
		<AlertDialog
			open={open}
			onOpenChange={(next) => {
				if (!next && !mutation.isPending && !submission.current) onClose();
			}}
		>
			<AlertDialogContent
				initialFocus={cancel}
				finalFocus={() => (trigger?.isConnected ? trigger : false)}
			>
				<AlertDialogTitle>Delete category?</AlertDialogTitle>
				<AlertDialogDescription>
					Delete <strong>{name}</strong> from the marketplace catalog. Categories linked to other records must
					be unlinked before they can be deleted.
				</AlertDialogDescription>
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
						ref={cancel}
						variant="outline"
						onClick={() => {
							if (!submission.current) onClose();
						}}
						disabled={mutation.isPending}
					>
						Cancel
					</Button>
					<Button
						variant="destructive"
						disabled={mutation.isPending}
						onClick={() =>
							runDialogSubmission(submission, async () => {
								try {
									await mutation.mutateAsync({ id, method: "DELETE" });
								} catch {
									return;
								}
								onDeleted();
							})
						}
					>
						{mutation.isPending ? "Deleting…" : "Delete category"}
					</Button>
				</div>
			</AlertDialogContent>
		</AlertDialog>
	);
}
