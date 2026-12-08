import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { ammanInput, parseAmmanInput } from "../../availability/utils/provider-availability-model.js";
import { baseFields, catalogPayload, fieldGroups, money } from "../utils/provider-catalog-model.js";
import { ProviderCategoryPicker } from "./provider-category-picker.jsx";
import { ProviderOwnedResourcePicker } from "./provider-owned-resource-picker.jsx";

function CatalogField({ field, value, onChange }) {
	const { name, label, kind, maxLength, min, max, step, required, options, itemLimit } = field;
	if (kind === "boolean")
		return (
			<label className="flex items-center gap-2 text-sm">
				<input
					name={name}
					type="checkbox"
					defaultChecked={Boolean(value)}
				/>{" "}
				{label}
			</label>
		);
	if (kind === "textarea" || kind === "list")
		return (
			<div className="grid gap-2 sm:col-span-2">
				<Label htmlFor={name}>{label}</Label>
				<Textarea
					id={name}
					name={name}
					maxLength={maxLength}
					required={required}
					defaultValue={kind === "list" ? (value ?? []).join("\n") : (value ?? "")}
				/>
				{kind === "list" && (
					<p className="text-muted-foreground text-xs">
						One per line, up to 50 entries and {itemLimit} characters each.
					</p>
				)}
			</div>
		);
	return (
		<IdentityField
			name={name}
			label={label}
			options={options}
			required={required}
			maxLength={maxLength}
			type={kind === "decimal" || kind === "integer" ? "number" : kind === "datetime" ? "datetime-local" : "text"}
			min={min}
			max={max}
			step={step}
			{...(onChange
				? { value, onChange }
				: {
						defaultValue:
							kind === "datetime"
								? ammanInput(value)
								: (value ?? (name === "out_of_service_quantity" ? 0 : "")),
					})}
		/>
	);
}

function CatalogSection({ title, children }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>{title}</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="grid gap-4 sm:grid-cols-2">{children}</CardContent>
		</Card>
	);
}

export function ProviderCatalogForm({ type, record, accountId, onDenied, onSave, children }) {
	const [category, setCategory] = useState(record?.category_id ?? "");
	const [mode, setMode] = useState(record?.location_mode ?? "remote");
	const [space, setSpace] = useState(record?.space_id ?? "");

	async function submit(values) {
		let body;
		try {
			body = catalogPayload(type, record, values, category, parseAmmanInput);
		} catch (error) {
			throw Object.assign(error, { status: 422, errors: { listing: [error.message] } });
		}
		await onSave(body);
	}

	return (
		<IdentityForm
			label={record ? "Save listing details" : "Create draft"}
			onSubmit={submit}
		>
			<CatalogSection title="Listing details">
				{baseFields.map((field) => (
					<CatalogField
						key={field.name}
						field={field}
						value={record?.[field.name]}
					/>
				))}
				<div className="grid justify-items-start gap-2">
					<span className="text-sm font-medium">Category</span>
					<ProviderCategoryPicker
						accountId={accountId}
						value={category}
						onChange={setCategory}
						onDenied={onDenied}
					/>
					{record?.category_id && String(category) === String(record.category_id) && (
						<p className="text-muted-foreground text-xs">
							Choose an active category if you want to replace the saved one.
						</p>
					)}
				</div>
			</CatalogSection>
			{fieldGroups[type].map(([title, fields]) => (
				<CatalogSection
					key={title}
					title={title}
				>
					{fields.map((field) => (
						<CatalogField
							key={field.name}
							field={field}
							value={field.name === "location_mode" ? mode : record?.[field.name]}
							onChange={
								field.name === "location_mode"
									? (e) => {
											setMode(e.target.value);
											if (e.target.value !== "onsite") setSpace("");
										}
									: undefined
							}
						/>
					))}
					{title === "Delivery and price" && mode === "onsite" && (
						<div className="grid justify-items-start gap-2">
							<span className="text-sm font-medium">Linked space (optional)</span>
							<input
								type="hidden"
								name="space_id"
								value={space}
							/>
							<ProviderOwnedResourcePicker
								accountId={accountId}
								type="spaces"
								value={space}
								onChange={setSpace}
								onDenied={onDenied}
								allowClear
							/>
						</div>
					)}
				</CatalogSection>
			))}
			{children}
		</IdentityForm>
	);
}

export function ProviderCatalogDetails({ type, item }) {
	const sections = [
		["Listing details", [baseFields[1], { name: "category_id", label: "Category ID" }]],
		...fieldGroups[type],
	];
	if (item.space_id)
		sections[1] = [sections[1][0], [...sections[1][1], { name: "space_id", label: "Linked space ID" }]];
	return sections
		.map(([title, fields]) => [
			title,
			fields.filter(({ name }) => {
				const value = item[name];
				return value != null && value !== "" && (!Array.isArray(value) || value.length > 0);
			}),
		])
		.filter(([, fields]) => fields.length > 0)
		.map(([title, fields]) => (
			<Card key={title}>
				<CardHeader>
					<CardTitle>
						<h2>{title}</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<dl className="grid gap-4 sm:grid-cols-2">
						{fields.map(({ name, label, kind, options }) => {
							const value = item[name];
							const display = label.endsWith("(JOD)")
								? money(Number(value))
								: kind === "boolean"
									? value
										? "Yes"
										: "No"
									: kind === "datetime"
										? ammanInput(value).replace("T", " ")
										: Array.isArray(value)
											? value.join("\n")
											: (options?.find(([id]) => id === value)?.[1] ?? value);
							return (
								<div
									key={name}
									className={kind === "textarea" ? "sm:col-span-2" : ""}
								>
									<dt className="text-muted-foreground text-xs">{label}</dt>
									<dd className="mt-1 break-words whitespace-pre-wrap">{display}</dd>
								</div>
							);
						})}
					</dl>
				</CardContent>
			</Card>
		));
}
