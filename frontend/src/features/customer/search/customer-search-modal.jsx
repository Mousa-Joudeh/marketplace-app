import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { useTranslation } from "react-i18next";
import { categories, searchMarketplace, searchResultPath, searchTerm } from "./marketplace-search.js";
import styles from "./customer-search.module.css";

function useResults(query, category, language) {
	const key = JSON.stringify([query, category, language]);
	const [result, setResult] = useState(null);
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		if (!query) return;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const data = await searchMarketplace(query, category, language, controller.signal);
				if (!controller.signal.aborted) {
					setResult((previous) => ({
						key,
						attempt,
						failed: data.failed,
						groups: { ...(previous?.key === key ? previous.groups : {}), ...data.groups },
					}));
				}
			} catch {
				if (!controller.signal.aborted) setResult({ key, attempt, groups: {}, failed: [category] });
			}
		}, 275);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [query, category, language, key, attempt]);
	return {
		groups: result?.key === key ? result.groups : {},
		failed: result?.key === key ? result.failed : [],
		loading: Boolean(query && (result?.key !== key || result.attempt !== attempt)),
		retry: () => setAttempt((value) => value + 1),
	};
}

function SearchResults({ groups, id, active }) {
	const { t } = useTranslation();
	let position = 0;
	return categories.slice(1).map((category) => {
		const rows = groups[category];
		if (!rows?.length) return null;
		const label = t("customerSearch.categories." + category);
		return (
			<div
				key={category}
				role="group"
				aria-label={label}
			>
				<p className={styles.groupTitle}>{label}</p>
				{rows.map((row) => {
					const index = position++;
					return (
						<div
							key={row.id}
							id={id + "-" + index}
							role="option"
							aria-selected={active === index}
							className={styles.result}
						>
							<ResultImage
								image={row.image}
								title={row.title}
							/>
							<span>
								<strong>{row.title}</strong>
								{row.subtitle && <small>{row.subtitle}</small>}
							</span>
						</div>
					);
				})}
			</div>
		);
	});
}

function ResultImage({ image, title }) {
	const [failed, setFailed] = useState(false);
	return (
		<span
			className={styles.thumbnail}
			aria-hidden="true"
		>
			{image && !failed ? (
				<img
					alt=""
					src={image}
					onError={() => setFailed(true)}
				/>
			) : (
				Array.from(title || "?")
					.slice(0, 2)
					.join("")
					.toUpperCase()
			)}
		</span>
	);
}

function RecentSearches({ rows, onSelect, onChange }) {
	const { t } = useTranslation();
	if (!rows.length) return <p className={styles.state}>{t("customerSearch.hint")}</p>;
	return (
		<section aria-label={t("customerSearch.recent")}>
			<div className={styles.recentHeader}>
				<span>{t("customerSearch.recent")}</span>
				<button
					type="button"
					onClick={() => onChange([])}
				>
					{t("customerSearch.clear")}
				</button>
			</div>
			{rows.map((row, index) => (
				<div
					className={styles.recent}
					key={row.category + ":" + row.query}
				>
					<button
						type="button"
						onClick={() => onSelect(row)}
					>
						{row.query}
						<small>{t("customerSearch.categories." + row.category)}</small>
					</button>
					<button
						type="button"
						aria-label={t("customerSearch.remove", { query: row.query })}
						onClick={() => onChange(rows.filter((_, i) => i !== index))}
					>
						×
					</button>
				</div>
			))}
		</section>
	);
}

function SearchPanel({ initialQuery, initialCategory, onSubmit, history, onHistoryChange, input }) {
	const { t, i18n } = useTranslation();
	const [draft, setDraft] = useState(initialQuery);
	const [category, setCategory] = useState(initialCategory);
	const [active, setActive] = useState(-1);
	const id = useId();
	useEffect(() => {
		input.current?.focus({ preventScroll: true });
	}, [input]);
	const query = searchTerm(draft);
	const results = useResults(query, category, i18n.resolvedLanguage);
	const rows = categories.slice(1).flatMap((type) => (results.groups[type] || []).map((row) => ({ ...row, type })));
	const selected = active >= 0 && active < rows.length ? id + "-" + active : undefined;

	function pick(row) {
		setDraft(row.query);
		setCategory(row.category);
		setActive(-1);
		onSubmit(row.query, row.category);
	}

	function openResult(row) {
		const path = searchResultPath(row.type, row.id);
		if (path) onSubmit(query, category, path);
	}

	function handleKeys(event) {
		if (event.key === "Enter" && selected) {
			event.preventDefault();
			openResult(rows[active]);
			return;
		}
		if (!rows.length || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
		event.preventDefault();
		const step = event.key === "ArrowDown" ? 1 : -1;
		const next = active < 0 ? (step === 1 ? 0 : rows.length - 1) : (active + step + rows.length) % rows.length;
		setActive(next);
		document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" });
	}

	return (
		<>
			<form
				className={styles.form}
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit(query, category);
				}}
			>
				<svg
					aria-hidden="true"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.8"
				>
					<circle
						cx="11"
						cy="11"
						r="7"
					/>
					<path d="m16 16 4 4" />
				</svg>
				<input
					ref={input}
					role="combobox"
					aria-label={t("customerSearch.title")}
					aria-autocomplete="list"
					aria-expanded={Boolean(rows.length)}
					aria-controls={query ? id : undefined}
					aria-activedescendant={selected}
					autoComplete="off"
					maxLength={100}
					placeholder={t("customerSearch.placeholder")}
					value={draft}
					onKeyDown={handleKeys}
					onChange={(event) => {
						setDraft(event.target.value);
						setActive(-1);
					}}
				/>
				<CustomerButton
					variant="primary"
					type="submit"
					disabled={!query}
				>
					{t("customerExplore.viewResults")}
				</CustomerButton>
			</form>
			<div
				className={styles.filters}
				role="group"
				aria-label={t("customerSearch.filter")}
			>
				{categories.map((type) => (
					<button
						type="button"
						key={type}
						aria-pressed={type === category}
						onClick={() => {
							setCategory(type);
							setActive(-1);
						}}
					>
						{t("customerSearch.categories." + type)}
					</button>
				))}
			</div>
			<div className={styles.body}>
				{!query && (
					<RecentSearches
						rows={history}
						onSelect={pick}
						onChange={(next) => {
							onHistoryChange(next);
							input.current?.focus();
						}}
					/>
				)}
				{query && (
					<div
						role="listbox"
						id={id}
						aria-label={t("customerSearch.results")}
						onClick={(event) => {
							const option = event.target.closest('[role="option"]');
							if (!option) return;
							const index = Number(option.id.slice(id.length + 1));
							if (rows[index]) openResult(rows[index]);
						}}
					>
						<SearchResults
							groups={results.groups}
							id={id}
							active={active}
						/>
					</div>
				)}
				{results.loading && (
					<div
						role="status"
						aria-label={t("customerSearch.loading")}
						className={styles.skeleton}
					>
						<i />
						<i />
						<i />
					</div>
				)}
				{!results.loading && results.failed.length > 0 && (
					<div
						role="status"
						className={styles.state}
					>
						{t("customerSearch.error", {
							groups: results.failed.map((type) => t("customerSearch.categories." + type)).join(", "),
						})}
						<button
							type="button"
							onClick={results.retry}
						>
							{t("customerSearch.retry")}
						</button>
					</div>
				)}
				{query && !results.loading && !rows.length && !results.failed.length && (
					<p
						role="status"
						className={styles.state}
					>
						{t("customerSearch.empty")}
					</p>
				)}
			</div>
		</>
	);
}

export function CustomerSearchModal({ open, locationKey, initialQuery, initialCategory, trigger, onClose, ...panel }) {
	const { t } = useTranslation();
	const input = useRef(null);
	return (
		<Dialog.Root
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
		>
			<Dialog.Portal>
				<Dialog.Backdrop className={styles.backdrop} />
				<Dialog.Popup
					className={styles.modal}
					initialFocus={input}
					finalFocus={() => {
						if (trigger.current?.isConnected && trigger.current.getClientRects().length)
							return trigger.current;
						return (
							[...document.querySelectorAll("[data-customer-search-trigger]")].find(
								(element) => element.getClientRects().length,
							) ?? true
						);
					}}
				>
					<div className={styles.header}>
						<Dialog.Title>{t("customerSearch.title")}</Dialog.Title>
						<Dialog.Close aria-label={t("customerSearch.close")}>×</Dialog.Close>
					</div>
					{open && (
						<SearchPanel
							key={locationKey}
							initialQuery={initialQuery}
							initialCategory={initialCategory}
							input={input}
							{...panel}
						/>
					)}
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
