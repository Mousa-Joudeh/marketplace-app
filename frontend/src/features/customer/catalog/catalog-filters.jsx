import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "@base-ui/react/dialog";
import { RotateCcw, SlidersHorizontal, Star, X } from "lucide-react";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { CatalogLookup } from "./catalog-select.jsx";
import { catalogChoices, catalogDefinitions } from "./catalog-types.js";
import styles from "./catalog.module.css";

const lookupFields = ["category", "included_space", "included_service"];
function labelKey(kind, field) {
	if (kind === "packages" && field === "category") return "customerCatalog.fields.goal";
	if (kind !== "spaces" && field === "city") return "customerCatalog.fields.providerCity";
	return "customerCatalog.fields." + field;
}

function ChoiceFilter({ field, initial, label, t, language, onChange }) {
	const [selected, setSelected] = useState(initial ?? "");
	const id = useId();
	const available = catalogChoices[field];
	const choices = ["", ...available, ...(initial && !available.includes(initial) ? [initial] : [])];
	const rating = field === "min_rating";
	const number = new Intl.NumberFormat(language);
	return (
		<fieldset className={styles.choiceFilter}>
			<legend id={id}>
				{rating && (
					<Star
						size={15}
						aria-hidden="true"
					/>
				)}{" "}
				{label}
			</legend>
			<input
				type="hidden"
				name={field}
				value={selected}
			/>
			<div
				className={styles.choices}
				role="group"
				aria-labelledby={id}
			>
				{choices.map((choice) => (
					<button
						type="button"
						key={choice}
						aria-pressed={choice === selected}
						onClick={(event) => {
							setSelected(choice);
							onChange?.(choice, event.currentTarget.form);
						}}
					>
						{!choice
							? t("customerCatalog.any")
							: rating
								? number.format(choice) + "+"
								: t("customerCatalog.options." + choice)}
					</button>
				))}
			</div>
		</fieldset>
	);
}

function PriceRange({ disabled, value, t }) {
	return (
		<fieldset
			className={styles.priceGroup}
			disabled={disabled}
		>
			<legend>{t("customerCatalog.priceRange")}</legend>
			<div className={styles.priceInputs}>
				{["min_price", "max_price"].map((field) => (
					<label key={field}>
						<span>{t("customerCatalog." + (field === "min_price" ? "minimum" : "maximum"))}</span>
						<span className={styles.priceField}>
							<input
								name={field}
								type="number"
								min="0"
								max="999999999.999"
								step=".001"
								inputMode="decimal"
								aria-label={t("customerCatalog.fields." + field)}
								defaultValue={value[field]}
							/>
							<span aria-hidden="true">{t("customerCatalog.currency")}</span>
						</span>
					</label>
				))}
			</div>
			{disabled && <small>{t("customerCatalog.choosePriceUnit")}</small>}
		</fieldset>
	);
}

function Amenities({ available, selected, label, t }) {
	const [text, setText] = useState((selected ?? []).join(", "));
	const values = text
		.split(/[,،]/)
		.map((item) => item.trim())
		.filter(Boolean);
	const options = [...new Set([...(selected ?? []), ...available])].slice(0, 8);
	return (
		<fieldset className={styles.amenities}>
			<legend>{label}</legend>
			{options.length > 0 && (
				<div className={styles.amenityOptions}>
					{options.map((option) => (
						<label key={option}>
							<input
								type="checkbox"
								checked={values.includes(option)}
								onChange={(event) => {
									const next = event.target.checked
										? [...values, option]
										: values.filter((value) => value !== option);
									setText(next.join(", "));
								}}
							/>
							<span>{option}</span>
						</label>
					))}
				</div>
			)}
			<input
				type="text"
				name="amenities"
				aria-label={label}
				placeholder={t("customerCatalog.amenitySeparator")}
				maxLength={1209}
				value={text}
				onChange={(event) => setText(event.target.value)}
			/>
		</fieldset>
	);
}

function FilterForm({ kind, value, onApply, onClear, language, amenityOptions, t }) {
	const definition = catalogDefinitions[kind];
	const [unit, setUnit] = useState(value[definition.unit] ?? "");
	const [invalid, setInvalid] = useState(false);
	function apply(event) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const next = Object.fromEntries(
			definition.filters.map((field) => [field, String(form.get(field) ?? "").trim()]),
		);
		if (next.min_price && next.max_price && +next.min_price > +next.max_price) {
			setInvalid(true);
			return;
		}
		if ("amenities" in next)
			next.amenities = next.amenities
				.split(/[,،]/)
				.map((item) => item.trim())
				.filter(Boolean);
		setInvalid(false);
		onApply(next);
	}
	function changeUnit(next, form) {
		if (next === unit) return;
		form.elements.namedItem("min_price").value = "";
		form.elements.namedItem("max_price").value = "";
		setUnit(next);
	}
	return (
		<form
			onSubmit={apply}
			className={styles.filterForm}
		>
			{definition.filters.map((field) => {
				const label = t(labelKey(kind, field));
				if (lookupFields.includes(field))
					return (
						<CatalogLookup
							key={field}
							name={field}
							label={label}
							value={value[field]}
							language={language}
							t={t}
						/>
					);
				if (catalogChoices[field])
					return (
						<ChoiceFilter
							key={field}
							field={field}
							initial={value[field]}
							label={label}
							t={t}
							language={language}
							onChange={field === definition.unit ? changeUnit : undefined}
						/>
					);
				if (field === "min_price")
					return (
						<PriceRange
							key={field}
							value={value}
							t={t}
							disabled={!!definition.unit && !unit}
						/>
					);
				if (field === "max_price") return null;
				if (field === "amenities")
					return (
						<Amenities
							key={field}
							available={amenityOptions}
							selected={value[field]}
							label={label}
							t={t}
						/>
					);
				const numeric = field === "min_capacity";
				return (
					<label
						key={field}
						className={styles.field}
					>
						{label}
						<input
							name={field}
							type={numeric ? "number" : "text"}
							min={numeric ? 1 : undefined}
							max={numeric ? 100000 : undefined}
							step={numeric ? 1 : undefined}
							maxLength={100}
							defaultValue={value[field]}
						/>
					</label>
				);
			})}
			{invalid && <p role="alert">{t("customerCatalog.priceError")}</p>}
			<div className={styles.filterActions}>
				<CustomerButton
					variant="primary"
					type="submit"
				>
					{t("customerCatalog.apply")}
				</CustomerButton>
				<button
					type="button"
					onClick={onClear}
				>
					<RotateCcw
						size={15}
						aria-hidden="true"
					/>
					{t("customerCatalog.clearAll")}
				</button>
			</div>
		</form>
	);
}

export function CatalogFilters({ mobile = false, uiKey, ...props }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [revision, setRevision] = useState(0);
	const formKey = uiKey + ":" + revision;
	function clear() {
		props.onClear();
		setRevision((current) => current + 1);
		setOpen(false);
	}
	if (!mobile)
		return (
			<aside
				className={styles.sidebar}
				aria-label={t("customerCatalog.filters")}
			>
				<h2>
					<SlidersHorizontal
						size={19}
						strokeWidth={1.75}
						aria-hidden="true"
					/>
					{t("customerCatalog.filters")}
				</h2>
				<FilterForm
					key={formKey}
					{...props}
					t={t}
					onClear={clear}
				/>
			</aside>
		);

	return (
		<Dialog.Root
			open={open}
			onOpenChange={setOpen}
		>
			<Dialog.Trigger className={styles.filterTrigger}>
				<SlidersHorizontal
					size={18}
					strokeWidth={1.75}
					aria-hidden="true"
				/>
				{t("customerCatalog.filters")}
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Backdrop className={styles.backdrop} />
				<Dialog.Popup className={styles.drawer}>
					<header>
						<Dialog.Title>
							<SlidersHorizontal
								size={19}
								strokeWidth={1.75}
								aria-hidden="true"
							/>
							{t("customerCatalog.filters")}
						</Dialog.Title>
						<Dialog.Close aria-label={t("customerCatalog.close")}>
							<X
								size={21}
								strokeWidth={1.75}
								aria-hidden="true"
							/>
						</Dialog.Close>
					</header>
					<FilterForm
						key={formKey}
						{...props}
						t={t}
						onApply={(value) => {
							props.onApply(value);
							setOpen(false);
						}}
						onClear={clear}
					/>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

export function CatalogFilterChips({ kind, value, listings, onRemove, t }) {
	const fields = ["search", ...catalogDefinitions[kind].filters].filter((field) => value[field]);
	if (!fields.length) return null;
	return (
		<ul
			className={styles.chips}
			aria-label={t("customerCatalog.activeFilters")}
		>
			{fields.map((field) => {
				let text = value[field];
				if (field === "category")
					text = listings.find((item) => item.category?.slug === text)?.category?.name ?? text;
				if (Array.isArray(text)) text = text.join(" · ");
				if (catalogChoices[field] && field !== "min_rating") text = t("customerCatalog.options." + text);
				if (field === "min_rating") text += "+";
				const label = t(labelKey(kind, field)) + " · " + text;
				return (
					<li key={field}>
						<button
							type="button"
							onClick={() => onRemove(field)}
							aria-label={t("customerCatalog.removeFilter", { filter: label })}
						>
							{label}
							<X
								size={14}
								strokeWidth={1.8}
								aria-hidden="true"
							/>
						</button>
					</li>
				);
			})}
		</ul>
	);
}
