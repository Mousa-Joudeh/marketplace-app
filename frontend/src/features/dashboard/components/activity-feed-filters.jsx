import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const categories = [
	["accounts", "Accounts"],
	["providers", "Providers"],
	["catalog", "Catalog"],
	["reviews", "Reviews"],
];
const sortOrder = [
	["newest", "Newest first"],
	["oldest", "Oldest first"],
];
const maxWindowMs = 90 * 86_400_000;
const maxId = "18446744073709551615";

function validId(value) {
	return /^[1-9][0-9]{0,19}$/u.test(value) && (value.length < maxId.length || value <= maxId);
}

function utcTime(value) {
	if (!value) return null;
	const date = new Date(value + "Z");
	return Number.isFinite(date.getTime()) ? date : null;
}

function FilterSelect({ name, label, value, options, onChange, allLabel }) {
	const id = useId();
	const items = [...(allLabel ? [["all", allLabel]] : []), ...options].map(([value, label]) => ({ value, label }));
	return (
		<div className="min-w-0 space-y-1">
			<Label htmlFor={id}>{label}</Label>
			<Select
				items={items}
				value={value}
				onValueChange={(next) => onChange(name, next)}
			>
				<SelectTrigger
					id={id}
					size="sm"
					className="w-full"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent alignItemWithTrigger={false}>
					{items.map(({ value, label }) => (
						<SelectItem
							key={value}
							value={value}
						>
							{label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}

function FilterInput({ label, ...props }) {
	const id = useId();
	return (
		<div className="min-w-0 space-y-1">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				className="h-9 min-w-0"
				{...props}
			/>
		</div>
	);
}

const defaults = { category: "all", type: "all", subject_type: "all", sort: "newest" };

export function ActivityFeedFilters({ eventTypes, subjectTypes, onApply, applied }) {
	const [choices, setChoices] = useState(() =>
		Object.fromEntries(Object.entries(defaults).map(([name, value]) => [name, applied[name] ?? value])),
	);
	const [inputsKey, setInputsKey] = useState(0);
	const [error, setError] = useState("");
	const change = (name, value) => setChoices((previous) => ({ ...previous, [name]: value }));

	function apply(event) {
		event.preventDefault();
		const inputs = new FormData(event.currentTarget);
		const search = inputs.get("search").trim();
		const subjectId = inputs.get("subject_id").trim();
		const fromValue = inputs.get("from");
		const beforeValue = inputs.get("before");
		const after = utcTime(fromValue);
		const end = utcTime(beforeValue);
		const beforeTime = end?.getTime() ?? Date.now();
		const duration = after ? beforeTime - after.getTime() : null;

		if ([search, subjectId].some((value) => value && !validId(value))) {
			setError("Enter a valid positive event or record ID.");
			return;
		}
		if (Boolean(subjectId) !== (choices.subject_type !== "all")) {
			setError("Choose a record type and enter its ID together.");
			return;
		}
		if (
			(fromValue && !after) ||
			(beforeValue && !end) ||
			beforeTime > Date.now() ||
			(duration !== null && (duration <= 0 || duration > maxWindowMs))
		) {
			setError("Use a past UTC time range no longer than 90 days.");
			return;
		}

		setError("");
		const filters = Object.fromEntries(Object.entries(choices).filter(([, value]) => value !== "all"));
		const utc = (date) => date.toISOString().replace(/\.\d{3}Z$/u, "Z");
		onApply({
			...filters,
			...(search ? { search } : {}),
			...(subjectId ? { subject_id: subjectId } : {}),
			...(after ? { from: utc(after) } : {}),
			...(end ? { before: utc(end) } : {}),
		});
	}

	return (
		<details className="rounded-lg border">
			<summary className="cursor-pointer px-3 py-2 font-medium">
				{Object.keys(applied).length ? "Filters applied" : "Filters"}
			</summary>
			<form
				key={inputsKey}
				className="space-y-3 border-t p-3"
				onSubmit={apply}
				onReset={(event) => {
					event.preventDefault();
					setChoices(defaults);
					setInputsKey((key) => key + 1);
					setError("");
					onApply({});
				}}
			>
				<div className="grid gap-3 sm:grid-cols-2">
					<FilterSelect
						name="category"
						label="Category"
						value={choices.category}
						options={categories}
						allLabel="All categories"
						onChange={change}
					/>
					<FilterSelect
						name="type"
						label="Event type"
						value={choices.type}
						options={eventTypes}
						allLabel="All events"
						onChange={change}
					/>
					<FilterSelect
						name="subject_type"
						label="Record type"
						value={choices.subject_type}
						options={subjectTypes}
						allLabel="All record types"
						onChange={change}
					/>
					<FilterInput
						name="subject_id"
						label="Record ID"
						inputMode="numeric"
						maxLength={20}
						defaultValue={applied.subject_id}
					/>
					<FilterInput
						name="search"
						label="Event ID"
						inputMode="numeric"
						maxLength={20}
						defaultValue={applied.search}
					/>
					<FilterSelect
						name="sort"
						label="Sort order"
						value={choices.sort}
						options={sortOrder}
						onChange={change}
					/>
					<FilterInput
						name="from"
						label="From (UTC)"
						type="datetime-local"
						defaultValue={applied.from?.slice(0, 16)}
					/>
					<FilterInput
						name="before"
						label="Before (UTC)"
						type="datetime-local"
						defaultValue={applied.before?.slice(0, 16)}
					/>
				</div>
				{error && (
					<p
						role="alert"
						className="text-destructive text-xs"
					>
						{error}
					</p>
				)}
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="submit"
						size="sm"
					>
						Apply filters
					</Button>
					<Button
						type="reset"
						variant="ghost"
						size="sm"
					>
						Reset
					</Button>
				</div>
			</form>
		</details>
	);
}
