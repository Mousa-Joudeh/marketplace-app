import { useEffect, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Select } from "@base-ui/react/select";
import { ArrowDownUp, Check, ChevronDown, Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { loadCatalogOptions } from "./catalog-api.js";
import styles from "./catalog.module.css";

export function CatalogSortSelect({ value, onChange, options, label }) {
	return (
		<Select.Root
			items={options}
			value={value}
			onValueChange={onChange}
		>
			<Select.Trigger
				className={styles.selectTrigger}
				aria-label={label}
			>
				<ArrowDownUp
					aria-hidden="true"
					size={17}
					strokeWidth={1.75}
				/>
				<Select.Value />
				<Select.Icon>
					<ChevronDown
						aria-hidden="true"
						size={15}
						strokeWidth={1.8}
					/>
				</Select.Icon>
			</Select.Trigger>
			<Select.Portal>
				<Select.Positioner
					className={styles.selectPositioner}
					align="end"
					alignItemWithTrigger={false}
					sideOffset={7}
				>
					<Select.Popup className={styles.selectPopup}>
						{options.map((option) => (
							<Select.Item
								key={option.value}
								value={option.value}
								disabled={option.disabled}
								className={styles.selectItem}
							>
								<Select.ItemText>{option.label}</Select.ItemText>
								<Select.ItemIndicator className={styles.check}>
									<Check
										size={16}
										aria-hidden="true"
									/>
								</Select.ItemIndicator>
							</Select.Item>
						))}
					</Select.Popup>
				</Select.Positioner>
			</Select.Portal>
		</Select.Root>
	);
}

export function CatalogLookup({ name, label, value, language, t }) {
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState(value ? { value, label: value } : null);
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const category = name === "category";
	useEffect(() => {
		if (!open) return;
		const timer = setTimeout(() => setSearch(input.trim()), 240);
		return () => clearTimeout(timer);
	}, [input, open]);
	const matches = useQuery({
		queryKey: ["catalog-options", name, search, language],
		queryFn: ({ signal }) => loadCatalogOptions(name, search, language, signal),
		enabled: category || (open && search.length >= 2),
		staleTime: 60_000,
		refetchOnWindowFocus: false,
	});
	const items = category || input.trim().length >= 2 ? (matches.data ?? []) : [];
	const current = items.find((item) => item.value === selected?.value) ?? selected;
	return (
		<fieldset className={styles.lookup}>
			<legend>{label}</legend>
			<input
				type="hidden"
				name={name}
				value={selected?.value ?? ""}
			/>
			<Combobox.Root
				items={items}
				value={current}
				filter={null}
				autoHighlight
				isItemEqualToValue={(item, candidate) => item.value === candidate.value}
				onValueChange={(item) => {
					setSelected(item);
					setInput("");
					setSearch("");
				}}
				onInputValueChange={(text, details) => {
					if (details.reason === "input-change") setInput(text);
				}}
				open={open}
				onOpenChange={(next) => {
					setOpen(next);
					if (!next) {
						setInput("");
						setSearch("");
					}
				}}
			>
				<div className={styles.lookupSearch}>
					<Search
						size={16}
						strokeWidth={1.75}
						aria-hidden="true"
					/>
					<Combobox.Input
						aria-label={label}
						placeholder={t("customerCatalog.findField", { field: label })}
						maxLength={100}
					/>
					<Combobox.Clear
						className={styles.lookupButton}
						aria-label={t("customerCatalog.removeFilter", { filter: label })}
					>
						<X
							size={16}
							strokeWidth={1.8}
							aria-hidden="true"
						/>
					</Combobox.Clear>
					<Combobox.Trigger
						className={styles.lookupButton}
						aria-label={label}
					>
						<ChevronDown
							size={15}
							strokeWidth={1.8}
							aria-hidden="true"
						/>
					</Combobox.Trigger>
				</div>
				<Combobox.Portal>
					<Combobox.Positioner
						className={styles.selectPositioner}
						sideOffset={7}
					>
						<Combobox.Popup className={styles.selectPopup}>
							{matches.isFetching ||
							(input.trim() !== search && (category || input.trim().length >= 2)) ? (
								<p
									role="status"
									className={styles.lookupMessage}
								>
									{t("customerCatalog.loading")}
								</p>
							) : matches.isError ? (
								<p
									role="alert"
									className={styles.lookupMessage}
								>
									{t("customerCatalog.optionsError")}
								</p>
							) : (
								<Combobox.Empty className={styles.lookupMessage}>
									{!category && search.length < 2
										? t("customerCatalog.lookupHint")
										: t("customerCatalog.noOptions")}
								</Combobox.Empty>
							)}
							<Combobox.List>
								{(item) => (
									<Combobox.Item
										key={item.value}
										value={item}
										className={styles.selectItem}
									>
										{item.label}
										<Combobox.ItemIndicator className={styles.check}>
											<Check
												size={16}
												aria-hidden="true"
											/>
										</Combobox.ItemIndicator>
									</Combobox.Item>
								)}
							</Combobox.List>
						</Combobox.Popup>
					</Combobox.Positioner>
				</Combobox.Portal>
			</Combobox.Root>
		</fieldset>
	);
}
