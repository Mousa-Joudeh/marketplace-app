import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { ProviderOwnedResourcePicker } from "../../catalog/components/provider-owned-resource-picker.jsx";
import { catalogLabels } from "../../catalog/utils/provider-catalog-model.js";
import {
	ammanInput,
	availabilityResources,
	ruleBody,
	ruleKinds,
	weekDays,
} from "../utils/provider-availability-model.js";

export function ProviderAvailabilityRuleForm({ accountId, rule, initialScope, onClose, onSave, onDenied }) {
	const [kind, setKind] = useState(rule?.kind ?? "weekly_open");
	const [type, setType] = useState(rule?.resource_type ?? initialScope.resource_type ?? "");
	const [resource, setResource] = useState(rule?.resource_id ?? initialScope.resource_id ?? "");
	const existing = rule?.id != null;

	async function submit(values) {
		let body;
		try {
			if (type && !resource) throw new Error("Choose an owned resource.");
			body = ruleBody(values, type ? { resource_type: type, resource_id: resource } : {}, existing);
		} catch (error) {
			throw Object.assign(error, { status: 422, errors: { rule: [error.message] } });
		}
		await onSave(rule?.id, body);
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-auto">
				<DialogHeader>
					<DialogTitle>{existing ? "Edit availability rule" : "Add availability rule"}</DialogTitle>
					<DialogDescription>Schedule rules use Asia/Amman time.</DialogDescription>
				</DialogHeader>
				<IdentityForm
					label={existing ? "Save rule" : "Add rule"}
					onSubmit={submit}
				>
					{existing ? (
						<p className="text-sm">
							Scope: {type ? catalogLabels[type][0] + " #" + resource : "Provider default"}
						</p>
					) : (
						<>
							<IdentityField
								name="rule_scope"
								label="Rule scope"
								value={type}
								options={[
									["", "Provider default"],
									...availabilityResources.map((value) => [value, catalogLabels[value][0]]),
								]}
								onChange={(e) => {
									setType(e.target.value);
									setResource("");
								}}
							/>
							{type && (
								<ProviderOwnedResourcePicker
									key={type}
									accountId={accountId}
									type={type}
									value={resource}
									onChange={setResource}
									onDenied={onDenied}
								/>
							)}
						</>
					)}
					<IdentityField
						name="kind"
						label="Rule type"
						value={kind}
						onChange={(e) => setKind(e.target.value)}
						options={ruleKinds}
					/>
					{kind === "weekly_open" ? (
						<>
							<IdentityField
								name="day_of_week"
								label="Weekday"
								defaultValue={rule?.day_of_week ?? 1}
								options={weekDays.map((day, index) => [String(index + 1), day])}
							/>
							<div className="grid gap-3 sm:grid-cols-2">
								<IdentityField
									name="start_time"
									label="Start time"
									type="time"
									defaultValue={rule?.start_time ?? "09:00"}
									required
								/>
								<IdentityField
									name="end_time"
									label="End time (HH:mm or 24:00)"
									defaultValue={rule?.end_time ?? "17:00"}
									maxLength={5}
									required
								/>
								<IdentityField
									name="effective_from"
									label="Effective from"
									type="date"
									defaultValue={rule?.effective_from ?? ""}
								/>
								<IdentityField
									name="effective_until"
									label="Effective until"
									type="date"
									defaultValue={rule?.effective_until ?? ""}
								/>
							</div>
						</>
					) : (
						<div className="grid gap-3 sm:grid-cols-2">
							<IdentityField
								name="starts_at"
								label="Starts at"
								type="datetime-local"
								defaultValue={ammanInput(rule?.starts_at)}
								required
							/>
							<IdentityField
								name="ends_at"
								label="Ends at"
								type="datetime-local"
								defaultValue={ammanInput(rule?.ends_at)}
								required
							/>
						</div>
					)}
					<IdentityField
						name="reason"
						label="Reason (optional)"
						maxLength={1000}
						defaultValue={rule?.reason ?? ""}
					/>
				</IdentityForm>
			</DialogContent>
		</Dialog>
	);
}
