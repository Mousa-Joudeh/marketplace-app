import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IdentityField } from "@/layouts/provider/provider-auth-layout";
import { ProviderOwnedResourcePicker } from "./provider-owned-resource-picker.jsx";
import { catalogLabels } from "../utils/provider-catalog-model.js";

const packageTypes = ["spaces", "services", "equipment"];
export function composeDraft(rows) {
	return rows.map((row) => ({ ...row, key: crypto.randomUUID() }));
}

function CompositionRow({ row, index, count, type, accountId, onDenied, onChange, onMove, onRemove }) {
	const prefix = useId();
	return (
		<li className="grid gap-3 rounded-lg border p-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="text-sm font-medium">
					{row.is_optional ? "Optional" : "Included"} · {catalogLabels[row.type][0]}
				</span>
				<div className="flex flex-wrap gap-1">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={index === 0}
						onClick={() => onMove(-1)}
						aria-label={"Move item " + (index + 1) + " up"}
					>
						Up
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={index === count - 1}
						onClick={() => onMove(1)}
						aria-label={"Move item " + (index + 1) + " down"}
					>
						Down
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={onRemove}
						aria-label={"Remove item " + (index + 1)}
					>
						Remove
					</Button>
				</div>
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				<ProviderOwnedResourcePicker
					key={row.type}
					accountId={accountId}
					type={row.type}
					value={row.id}
					onDenied={onDenied}
					onChange={(id) => onChange({ id })}
				/>
				<IdentityField
					name={prefix + "-optional"}
					label="Role in offer"
					value={row.is_optional ? "optional" : "included"}
					onChange={(e) => onChange({ is_optional: e.target.value === "optional" })}
					options={[
						["included", "Included"],
						["optional", "Optional"],
					]}
				/>
				{row.type === "equipment" && (
					<IdentityField
						name={prefix + "-quantity"}
						label="Quantity"
						type="number"
						min={1}
						max={100000}
						value={row.quantity}
						required
						onChange={(e) => onChange({ quantity: e.target.value })}
					/>
				)}
				{type === "packages" && (
					<IdentityField
						name={prefix + "-duration"}
						label="Component duration in minutes"
						type="number"
						min={1}
						max={1440}
						value={row.duration_minutes ?? ""}
						onChange={(e) => onChange({ duration_minutes: e.target.value })}
					/>
				)}
				{row.is_optional && (
					<>
						<IdentityField
							name={prefix + "-price"}
							label="Optional add-on price (JOD)"
							type="number"
							min={0.001}
							max={999999999.999}
							step={0.001}
							value={row.addon_price ?? ""}
							onChange={(e) => onChange({ addon_price: e.target.value })}
						/>
						<IdentityField
							name={prefix + "-unit"}
							label="Optional price unit"
							value={row.addon_pricing_unit ?? ""}
							onChange={(e) => onChange({ addon_pricing_unit: e.target.value })}
							options={[
								["", "No paid add-on"],
								["per_booking", "Per booking"],
								["per_hour", "Per hour"],
							]}
						/>
					</>
				)}
				<IdentityField
					name={prefix + "-notes"}
					label="Notes"
					value={row.notes ?? ""}
					maxLength={1000}
					onChange={(e) => onChange({ notes: e.target.value })}
				/>
			</div>
		</li>
	);
}

export function ProviderCatalogComposition({ type, rows, onChange, accountId, onDenied }) {
	const types = type === "packages" ? packageTypes : ["equipment"];
	function add(resourceType) {
		onChange([...rows, { key: crypto.randomUUID(), type: resourceType, id: "", quantity: 1, is_optional: false }]);
	}
	function move(index, offset) {
		const next = rows.slice();
		const [row] = next.splice(index, 1);
		next.splice(index + offset, 0, row);
		onChange(next);
	}
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>{type === "packages" ? "Package composition" : "Equipment associations"}</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p className="text-muted-foreground text-sm">
					{type === "packages"
						? "Combine up to 50 owned resources. Include at least one item."
						: "Link owned equipment as included inventory or optional add-ons."}
				</p>
				{rows.length === 0 && <p className="text-muted-foreground text-sm">No items selected.</p>}
				<ol className="grid gap-3">
					{rows.map((row, index) => (
						<CompositionRow
							key={row.key}
							row={row}
							index={index}
							count={rows.length}
							type={type}
							accountId={accountId}
							onDenied={onDenied}
							onChange={(fields) =>
								onChange(rows.map((item, i) => (i === index ? { ...item, ...fields } : item)))
							}
							onMove={(offset) => move(index, offset)}
							onRemove={() => onChange(rows.filter((_, i) => i !== index))}
						/>
					))}
				</ol>
				<div className="flex flex-wrap gap-2">
					{types.map((resource) => (
						<Button
							key={resource}
							type="button"
							variant="outline"
							disabled={rows.length >= 50}
							onClick={() => add(resource)}
						>
							Add {catalogLabels[resource][0].toLowerCase()}
						</Button>
					))}
				</div>
			</CardContent>
		</Card>
	);
}
