import { useState } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RecordPagination } from "@/components/data-display/record-pagination";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerPagination, workspaceError } from "@/features/provider/shared/provider-workspace.api.js";
import { ProviderOwnedResourcePicker } from "@/features/provider/catalog/components/provider-owned-resource-picker.jsx";
import { catalogLabels } from "@/features/provider/catalog/utils/provider-catalog-model.js";
import { providerAvailability } from "@/features/provider/availability/api/provider-availability.api.js";
import { ProviderAvailabilityRuleForm } from "@/features/provider/availability/components/provider-availability-rule-form.jsx";
import { ProviderSlotPreview } from "@/features/provider/availability/components/provider-slot-preview.jsx";
import {
	ammanInput,
	availabilityResources,
	availabilityScope,
	ruleKinds,
	validRuleDateRange,
	weekDays,
} from "@/features/provider/availability/utils/provider-availability-model.js";

const conflict = "A confirmed reservation depends on this availability. The rule and preview have been refreshed.";
const formatRuleTime = (value) => ammanInput(value).replace("T", " ");
const ruleLabels = Object.fromEntries(ruleKinds);

function ScheduleWeek({ rows }) {
	const weekly = rows.filter(({ kind }) => kind === "weekly_open");
	if (!weekly.length) return null;
	return (
		<section
			aria-label="Weekly rules on this page"
			className="grid gap-2"
		>
			<h2 className="font-semibold">Weekly rules on this page</h2>
			<div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
				{weekDays.map((day, index) => (
					<div
						key={day}
						className="bg-card min-w-0 rounded-lg border p-2 text-xs"
					>
						<h3 className="font-medium">{day}</h3>
						<ul className="text-muted-foreground mt-1 grid gap-1">
							{weekly
								.filter((row) => row.day_of_week === index + 1)
								.map((row) => (
									<li key={row.id}>
										{row.start_time}–{row.end_time}
									</li>
								))}
						</ul>
					</div>
				))}
			</div>
		</section>
	);
}

export function Component() {
	const { user, onDenied } = useOutletContext();
	const client = useQueryClient();
	const [params, setParams] = useSearchParams();
	const scope = availabilityScope(params);
	const [kind, setKind] = useState("");
	const [window, setWindow] = useState({});
	const [page, setPage] = useState(1);
	const [size, setSize] = useState(15);
	const [editor, setEditor] = useState(null);
	const [remove, setRemove] = useState(null);
	const [notice, setNotice] = useState("");
	const base = [...workspaceKey(user.id), "availability"];
	const filters = { ...scope, ...window, kind, page, per_page: size };
	const list = useQuery({
		queryKey: [...base, "rules", filters],
		queryFn: ({ signal }) => providerAvailability.rules(filters, signal),
		gcTime: 0,
	});
	const refresh = () => client.invalidateQueries({ queryKey: base });
	const save = useMutation({
		mutationFn: ({ id, body }) => providerAvailability.save(id, body),
		onSuccess: async () => {
			setEditor(null);
			setNotice("Availability rule saved.");
			await refresh();
		},
		onError: (error) => {
			if (error.status === 409) void refresh();
		},
	});
	const deletion = useMutation({
		mutationFn: providerAvailability.remove,
		onSuccess: async () => {
			if (page > 1 && list.data?.data.length === 1) setPage(page - 1);
			setRemove(null);
			setNotice("Availability rule removed.");
			await refresh();
		},
		onError: (error) => {
			if (error.status === 409) void refresh();
		},
	});
	const denied = useWorkspaceAccessErrors(onDenied, list.error, save.error, deletion.error);
	if (denied) return null;
	const rows = list.data?.data ?? [];
	const scopeType = params.get("resource_type") ?? "";
	return (
		<div className="mx-auto flex max-w-screen-2xl min-w-0 flex-col gap-6">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<PageHeading
					title="Availability"
					description="Manage recurring hours, one-off openings and blocked time in Asia/Amman."
				/>
				<Button
					onClick={() => {
						setNotice("");
						setEditor({});
					}}
				>
					Add availability rule
				</Button>
			</header>
			<div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				<section
					aria-label="Availability rules"
					className="grid min-w-0 gap-4"
				>
					<Card>
						<CardHeader>
							<CardTitle>
								<h2>Filter rules</h2>
							</CardTitle>
						</CardHeader>
						<CardContent>
							<div className="flex flex-wrap items-end gap-3">
								<IdentityField
									name="availability-scope"
									label="Scope"
									value={availabilityResources.includes(scopeType) ? scopeType : ""}
									options={[
										["", "All scopes"],
										...availabilityResources.map((value) => [value, catalogLabels[value][0]]),
									]}
									onChange={(e) => {
										setParams(e.target.value ? { resource_type: e.target.value } : {});
										setPage(1);
									}}
								/>
								{availabilityResources.includes(scopeType) && (
									<ProviderOwnedResourcePicker
										key={scopeType}
										accountId={user.id}
										type={scopeType}
										value={scope.resource_id}
										onDenied={onDenied}
										onChange={(id) => {
											setParams({ resource_type: scopeType, resource_id: id });
											setPage(1);
										}}
									/>
								)}
								<IdentityField
									name="availability-kind"
									label="Rule type"
									value={kind}
									options={[["", "All rule types"], ...ruleKinds]}
									onChange={(e) => {
										setKind(e.target.value);
										setPage(1);
									}}
								/>
							</div>
							{scopeType && !scope.resource_id && (
								<p className="text-muted-foreground text-sm">
									Choose a resource to narrow the rules. Showing all scopes for now.
								</p>
							)}
							<IdentityForm
								key={window.from ?? "all"}
								label="Apply date range"
								onSubmit={({ filter_from, filter_until }) => {
									if (filter_from || filter_until) {
										if (!validRuleDateRange(filter_from, filter_until))
											throw Object.assign(new Error(), {
												status: 422,
												errors: { dates: ["Choose a valid date range of up to 31 days."] },
											});
										setWindow({ from: filter_from, until: filter_until });
									} else setWindow({});
									setPage(1);
								}}
							>
								<div className="grid gap-3 sm:grid-cols-2">
									<IdentityField
										name="filter_from"
										label="Rules from"
										type="date"
										defaultValue={window.from}
									/>
									<IdentityField
										name="filter_until"
										label="Rules until"
										type="date"
										defaultValue={window.until}
									/>
								</div>
							</IdentityForm>
							{window.from && (
								<Button
									variant="ghost"
									onClick={() => {
										setWindow({});
										setPage(1);
									}}
								>
									Clear date range
								</Button>
							)}
						</CardContent>
					</Card>
					{notice && (
						<p
							role="status"
							className="text-sm"
						>
							{notice}
						</p>
					)}
					{list.isPending && (
						<Skeleton
							className="h-64"
							aria-label="Loading availability rules"
						/>
					)}
					{list.isError && (
						<div role="alert">
							<p>{workspaceError(list.error)}</p>
							<Button onClick={() => list.refetch()}>Retry rules</Button>
						</div>
					)}
					{list.isSuccess && (
						<>
							<ScheduleWeek rows={rows} />
							{!rows.length && (
								<Card>
									<CardContent>
										<p>No active rules match this view. Add a rule or change the filters.</p>
									</CardContent>
								</Card>
							)}
							{rows.map((rule) => (
								<Card
									key={rule.id}
									size="sm"
								>
									<CardContent>
										<div className="flex flex-wrap items-center justify-between gap-2">
											<h2 className="font-medium">{ruleLabels[rule.kind]}</h2>
											<Badge variant="outline">
												{rule.resource_type
													? catalogLabels[rule.resource_type][0] + " #" + rule.resource_id
													: "Provider default"}
											</Badge>
										</div>
										<p>
											{rule.kind === "weekly_open"
												? weekDays[rule.day_of_week - 1] +
													" · " +
													rule.start_time +
													"–" +
													rule.end_time
												: formatRuleTime(rule.starts_at) + " – " + formatRuleTime(rule.ends_at)}
										</p>
										{(rule.effective_from || rule.effective_until) && (
											<p className="text-muted-foreground text-sm">
												Effective {rule.effective_from ?? "without start date"} –{" "}
												{rule.effective_until ?? "no expiry"}
											</p>
										)}
										{rule.reason && <p className="text-muted-foreground text-sm">{rule.reason}</p>}
										<div className="flex flex-wrap gap-2">
											<Button
												size="sm"
												variant="outline"
												onClick={() => setEditor(rule)}
											>
												Edit rule
											</Button>
											<Button
												size="sm"
												variant="ghost"
												onClick={() => {
													deletion.reset();
													setRemove(rule);
												}}
											>
												Remove rule
											</Button>
										</div>
									</CardContent>
								</Card>
							))}
							{list.data.meta.total > 0 && (
								<RecordPagination
									records={providerPagination(list.data.meta)}
									size={size}
									onPage={setPage}
									onSize={(next) => {
										setSize(next);
										setPage(1);
									}}
								/>
							)}
						</>
					)}
				</section>
				<ProviderSlotPreview
					key={scope.resource_type + ":" + scope.resource_id}
					accountId={user.id}
					initialScope={scope}
					onDenied={onDenied}
				/>
			</div>
			{editor && (
				<ProviderAvailabilityRuleForm
					accountId={user.id}
					rule={editor.id ? editor : null}
					initialScope={scope}
					onDenied={onDenied}
					onClose={() => setEditor(null)}
					onSave={async (id, body) => {
						try {
							await save.mutateAsync({ id, body });
						} catch (error) {
							if (error.status === 409)
								throw Object.assign(new Error(conflict), { status: 422, errors: { rule: [conflict] } });
							throw error;
						}
					}}
				/>
			)}
			{remove && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open && !deletion.isPending) setRemove(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>Remove availability rule?</AlertDialogTitle>
						<AlertDialogDescription>
							The rule will be deactivated. Confirmed reservations can prevent this change.
						</AlertDialogDescription>
						{deletion.isError && <p role="alert">{workspaceError(deletion.error, conflict)}</p>}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deletion.isPending}>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								disabled={deletion.isPending}
								onClick={() => deletion.mutate(remove.id)}
							>
								Remove rule
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</div>
	);
}
