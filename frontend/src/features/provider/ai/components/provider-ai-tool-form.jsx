import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ammanDate } from "@/features/dashboard/utils/reporting-period.js";
import { availabilityResources, slotUnits } from "../../availability/utils/provider-availability-model.js";
import { providerCatalog } from "../../catalog/api/provider-catalog.api.js";
import { ProviderOwnedResourcePicker } from "../../catalog/components/provider-owned-resource-picker.jsx";
import { catalogLabels } from "../../catalog/utils/provider-catalog-model.js";
import { useWorkspaceAccessErrors, workspaceKey } from "../../overview/hooks/use-provider-overview.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { aiPayload, componentTypes } from "../utils/provider-ai-tools.js";
import { ProviderAiBookingPicker } from "./provider-ai-booking-picker.jsx";

function ResourceType({ value, options, onChange, optional }) {
	return (
		<label className="grid gap-1 text-sm">
			{optional ? "Marketing source" : "Resource type"}
			<select
				className="bg-background rounded-md border p-2"
				value={value}
				onChange={(event) => onChange(event.target.value)}
			>
				{optional && <option value="">Business profile</option>}
				{options.map((type) => (
					<option
						key={type}
						value={type}
					>
						{catalogLabels[type][0]}
					</option>
				))}
			</select>
		</label>
	);
}

function ComponentPicker({ accountId, onDenied, components, change }) {
	const [type, setType] = useState("spaces");
	const [chosen, setChosen] = useState(null);
	const duplicate = components.some((item) => item.type === type && item.id === chosen?.id);
	return (
		<div className="grid gap-2">
			<p className="text-sm font-medium">Package components ({components.length}/8)</p>
			{components.length > 0 && (
				<ul className="divide-y">
					{components.map(({ type, id, title }) => (
						<li
							key={type + ":" + id}
							className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm"
						>
							<span className="break-words">
								{catalogLabels[type][0]} · {title}
							</span>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								aria-label={"Remove " + title}
								onClick={() =>
									change(components.filter((item) => item.type !== type || item.id !== id))
								}
							>
								Remove
							</Button>
						</li>
					))}
				</ul>
			)}
			{components.length < 8 && (
				<div className="flex flex-wrap items-end gap-2">
					<ResourceType
						value={type}
						options={componentTypes}
						onChange={(next) => {
							setType(next);
							setChosen(null);
						}}
					/>
					<ProviderOwnedResourcePicker
						key={type}
						accountId={accountId}
						type={type}
						value={chosen?.id ?? ""}
						onChange={(_, item) => setChosen(item)}
						onDenied={onDenied}
					/>
					<Button
						type="button"
						variant="outline"
						disabled={!chosen || duplicate}
						onClick={() => {
							change([...components, { type, id: chosen.id, title: chosen.title }]);
							setChosen(null);
						}}
					>
						Add component
					</Button>
				</div>
			)}
		</div>
	);
}

export function ProviderAiToolForm({ tool, accountId, onDenied, disabled, pending, onRun }) {
	const [resourceType, setResourceType] = useState(tool.scope === "marketing" ? "" : "spaces");
	const [resourceId, setResourceId] = useState("");
	const [requestedUnit, setUnit] = useState("");
	const [components, setComponents] = useState([]);
	const [booking, setBooking] = useState(null);
	const [error, setError] = useState("");
	const scheduling = tool.scope === "slots";
	const resource = useQuery({
		queryKey: [...workspaceKey(accountId), "catalog", resourceType, "item", String(resourceId)],
		queryFn: ({ signal }) => providerCatalog.item(resourceType, resourceId, signal),
		enabled: scheduling && Boolean(resourceId),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, resource.error);
	if (denied) return null;

	const record = resource.data?.data;
	const units = scheduling ? slotUnits(resourceType, record) : [];
	const unit = units.some(([value]) => value === requestedUnit) ? requestedUnit : (units[0]?.[0] ?? "");
	const configured =
		resourceType === "packages" ? record?.session_duration_minutes : record?.estimated_duration_minutes;
	const durationRequired = unit === "hourly" || (unit === "fixed" && !configured);
	const today = ammanDate();

	function submit(event) {
		event.preventDefault();
		if (disabled || pending) return;
		const values = Object.fromEntries(new FormData(event.currentTarget));
		let payload;
		try {
			payload = aiPayload(tool, values, {
				resourceType,
				resourceId,
				components,
				bookingId: booking?.id,
				unit,
				durationRequired,
			});
		} catch (failure) {
			setError(failure.message);
			return;
		}
		setError("");
		void onRun(tool.id, payload);
	}

	return (
		<form
			onSubmit={submit}
			className="grid gap-3"
		>
			<fieldset
				disabled={pending}
				className="grid min-w-0 gap-3"
			>
				<legend className="sr-only">{tool.label} inputs</legend>
				{["listing", "marketing", "slots"].includes(tool.scope) && (
					<div className="flex flex-wrap items-end gap-2">
						<ResourceType
							value={resourceType}
							options={availabilityResources}
							optional={tool.scope === "marketing"}
							onChange={(next) => {
								setResourceType(next);
								setResourceId("");
								setUnit("");
							}}
						/>
						{resourceType && (
							<ProviderOwnedResourcePicker
								key={resourceType}
								accountId={accountId}
								type={resourceType}
								value={resourceId}
								onChange={(id) => {
									setResourceId(id);
									setUnit("");
								}}
								onDenied={onDenied}
							/>
						)}
					</div>
				)}
				{tool.scope === "components" && (
					<ComponentPicker
						accountId={accountId}
						onDenied={onDenied}
						components={components}
						change={setComponents}
					/>
				)}
				{tool.scope === "booking" && (
					<ProviderAiBookingPicker
						accountId={accountId}
						booking={booking}
						onChange={setBooking}
						onDenied={onDenied}
					/>
				)}
				{scheduling && resourceId && resource.isPending && (
					<p
						role="status"
						className="text-sm"
					>
						Loading booking units…
					</p>
				)}
				{scheduling && record && !units.length && (
					<p className="text-muted-foreground text-sm">Choose a listing with a direct booking unit.</p>
				)}
				{scheduling && resource.isError && (
					<div
						role="alert"
						className="grid gap-2 text-sm"
					>
						<p>{workspaceError(resource.error)}</p>
						<Button
							type="button"
							size="sm"
							variant="outline"
							className="justify-self-start"
							onClick={() => resource.refetch()}
						>
							Retry listing
						</Button>
					</div>
				)}
				{unit && (
					<label className="grid gap-1 text-sm">
						Booking unit
						<select
							className="bg-background rounded-md border p-2"
							value={unit}
							onChange={(event) => setUnit(event.target.value)}
						>
							{units.map(([value, label]) => (
								<option
									key={value}
									value={value}
								>
									{label}
								</option>
							))}
						</select>
					</label>
				)}
				{durationRequired && (
					<label className="grid gap-1 text-sm">
						Duration in minutes
						<Input
							key={resourceType + ":" + resourceId + ":" + unit}
							type="number"
							name="duration_minutes"
							required
							min={30}
							max={1440}
							step={30}
						/>
					</label>
				)}
				{["period", "slots"].includes(tool.scope) && (
					<div className="grid gap-3 sm:grid-cols-2">
						{[
							["from", "Start date"],
							["until", "End date"],
						].map(([name, label]) => (
							<label
								key={name}
								className="grid min-w-0 gap-1 text-sm"
							>
								{label} {scheduling ? "" : "(optional)"}
								<Input
									type="date"
									name={name}
									required={scheduling}
									min={scheduling ? today : undefined}
								/>
							</label>
						))}
						<p className="text-muted-foreground text-xs sm:col-span-2">
							{scheduling
								? "Choose up to seven days in Asia/Amman. Availability can change."
								: "Leave both dates empty to use the tool’s default period."}
						</p>
					</div>
				)}
				<label className="grid gap-1 text-sm">
					{tool.id === "business-data-question" ? "Question" : "Brief"}{" "}
					{tool.requiresText ? "" : "(optional)"}
					<Textarea
						name="text"
						required={tool.requiresText}
						maxLength={tool.textLimit}
						rows={4}
					/>
				</label>
				<p className="text-muted-foreground text-xs">
					Use placeholders for names. Omit contact details and other identifying information.
				</p>
			</fieldset>
			{error && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{error}
				</p>
			)}
			<Button
				type="submit"
				className="justify-self-start"
				disabled={disabled || pending || (scheduling && !unit)}
			>
				{pending ? "Generating…" : "Generate advice"}
			</Button>
		</form>
	);
}
