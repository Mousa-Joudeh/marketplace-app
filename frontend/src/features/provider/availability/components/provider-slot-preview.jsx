import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerCatalog } from "../../catalog/api/provider-catalog.api.js";
import { ProviderOwnedResourcePicker } from "../../catalog/components/provider-owned-resource-picker.jsx";
import { catalogLabels } from "../../catalog/utils/provider-catalog-model.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerAvailability } from "../api/provider-availability.api.js";
import {
	ammanInput,
	availabilityResources,
	slotUnits,
	validRuleDateRange,
} from "../utils/provider-availability-model.js";

const formatSlot = (value) => ammanInput(value).replace("T", " ");

export function ProviderSlotPreview({ accountId, initialScope, onDenied }) {
	const [type, setType] = useState(initialScope.resource_type ?? "spaces");
	const [resource, setResource] = useState(initialScope.resource_id ?? "");
	const [chosenUnit, setUnit] = useState("");
	const [filters, setFilters] = useState(null);
	const base = workspaceKey(accountId);
	const item = useQuery({
		queryKey: [...base, "catalog", type, "item", String(resource)],
		queryFn: ({ signal }) => providerCatalog.item(type, resource, signal),
		enabled: Boolean(resource),
		gcTime: 0,
	});
	const slots = useQuery({
		queryKey: [...base, "availability", "slots", filters],
		queryFn: ({ signal }) => providerAvailability.slots(filters, signal),
		enabled: Boolean(filters),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, item.error, slots.error);
	if (denied) return null;
	const record = item.data?.data;
	const units = slotUnits(type, record);
	const unit = units.some(([value]) => value === chosenUnit) ? chosenUnit : units[0]?.[0];
	const configured = type === "packages" ? record?.session_duration_minutes : record?.estimated_duration_minutes;
	const durationRequired = unit === "hourly" || (unit === "fixed" && !configured);
	const today = ammanInput(new Date()).slice(0, 10);

	function preview(values) {
		if (!validRuleDateRange(values.from, values.until)) {
			throw Object.assign(new Error(), {
				status: 422,
				errors: { dates: ["Choose a valid range of up to 31 calendar days."] },
			});
		}
		if (!resource || !unit) {
			throw Object.assign(new Error(), {
				status: 422,
				errors: { resource_id: ["Select a resource that supports a booking preview."] },
			});
		}
		const next = { from: values.from, until: values.until, resource_type: type, resource_id: resource, unit };
		if (durationRequired) next.duration_minutes = Number(values.duration_minutes);
		if (JSON.stringify(next) === JSON.stringify(filters)) return slots.refetch();
		setFilters(next);
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Availability preview</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p className="text-muted-foreground text-sm">
					See advisory openings for a specific resource in Asia/Amman. Bookings are confirmed separately.
				</p>
				<IdentityForm
					label="Preview available slots"
					onSubmit={preview}
				>
					<IdentityField
						name="preview_resource_type"
						label="Resource type"
						value={type}
						options={availabilityResources.map((value) => [value, catalogLabels[value][0]])}
						onChange={(e) => {
							setType(e.target.value);
							setResource("");
							setFilters(null);
						}}
					/>
					<ProviderOwnedResourcePicker
						key={type}
						accountId={accountId}
						type={type}
						value={resource}
						onDenied={onDenied}
						onChange={(id) => {
							setResource(id);
							setFilters(null);
						}}
					/>
					{record && !units.length && (
						<p className="text-sm">This resource has no direct booking unit to preview.</p>
					)}
					{item.isError && (
						<div role="alert">
							<p>{workspaceError(item.error)}</p>
							<Button
								variant="outline"
								onClick={() => item.refetch()}
							>
								Retry resource
							</Button>
						</div>
					)}
					{unit && (
						<IdentityField
							name="preview_unit"
							label="Booking unit"
							value={unit}
							options={units}
							onChange={(e) => {
								setUnit(e.target.value);
								setFilters(null);
							}}
						/>
					)}
					<div className="grid gap-3 sm:grid-cols-2">
						<IdentityField
							name="from"
							label="Preview from"
							type="date"
							defaultValue={today}
							required
						/>
						<IdentityField
							name="until"
							label="Preview until"
							type="date"
							defaultValue={today}
							required
						/>
					</div>
					{durationRequired && (
						<IdentityField
							name="duration_minutes"
							label="Duration in minutes"
							type="number"
							min={30}
							max={1440}
							step={30}
							defaultValue={30}
							required
						/>
					)}
					{unit === "fixed" && configured && (
						<p className="text-sm">
							Configured duration: {Math.ceil(configured / 30) * 30} minutes on the booking grid.
						</p>
					)}
				</IdentityForm>
				{filters && slots.isPending && (
					<Skeleton
						className="h-24"
						aria-label="Loading available slots"
					/>
				)}
				{slots.isError && (
					<div role="alert">
						<p>
							{workspaceError(
								slots.error,
								"These slots are unavailable for the current resource composition.",
							)}
						</p>
						<Button
							variant="outline"
							onClick={() => slots.refetch()}
						>
							Retry preview
						</Button>
					</div>
				)}
				{slots.isSuccess && filters && (
					<div>
						<p className="text-sm font-medium">
							{filters.from} – {filters.until} · {slots.data.data.timezone}
						</p>
						{!slots.data.data.slots.length ? (
							<p className="text-muted-foreground text-sm">
								No available slots for this selection. Try another date, duration or resource.
							</p>
						) : (
							<ul
								className="mt-2 grid max-h-96 gap-1 overflow-auto rounded-md border p-3 text-sm"
								tabIndex={0}
								aria-label="Available slots"
							>
								{slots.data.data.slots.map((slot) => (
									<li
										key={slot.starts_at}
										className="border-b py-1 last:border-b-0"
									>
										{formatSlot(slot.starts_at)} – {formatSlot(slot.ends_at)}
										{slot.intervals && (
											<ul className="text-muted-foreground ps-4">
												{slot.intervals.map((interval) => (
													<li key={interval.starts_at}>
														{formatSlot(interval.starts_at)} –{" "}
														{formatSlot(interval.ends_at)}
													</li>
												))}
											</ul>
										)}
									</li>
								))}
							</ul>
						)}
					</div>
				)}
			</CardContent>
		</Card>
	);
}
