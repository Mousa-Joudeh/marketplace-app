import { useState } from "react";
import {
	Add01Icon,
	ArrowDown01Icon,
	DragDropVerticalIcon,
	RemoveCircleIcon,
	SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button, buttonVariants } from "@/components/ui/button";
import { domMax, LazyMotion, useDragControls } from "motion/react";
import { div as MotionDiv, Reorder } from "motion/react-m";
import { usePreferences } from "@/app/providers/preferences";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import { overviewSelection } from "../api/overview.api";

const groups = [
	["kpi_ids", "KPIs"],
	["chart_widget_ids", "Chart widgets"],
	["quick_action_ids", "Quick Actions"],
];

function OrderRow({ id, label, index, length, locked, canRemove, reduced, onMove, onRemove }) {
	const controls = useDragControls();
	return (
		<Reorder.Item
			value={id}
			dragControls={controls}
			dragListener={false}
			transition={reduced ? { duration: 0 } : undefined}
			className="bg-background relative grid min-h-11 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b px-1 first:rounded-tl-lg first:rounded-tr-lg last:rounded-br-lg last:rounded-bl-lg last:border-b-0"
		>
			<Button
				type="button"
				size="icon"
				variant="ghost"
				disabled={locked || length < 2}
				className="text-muted-foreground cursor-grab touch-none active:cursor-grabbing"
				aria-label={"Reorder " + label}
				aria-keyshortcuts="ArrowUp ArrowDown"
				onPointerDown={(event) => {
					if (event.button === 0) controls.start(event);
				}}
				onKeyDown={(event) => {
					const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
					if (!offset) return;
					event.preventDefault();
					const handle = event.currentTarget;
					onMove(index, offset);
					requestAnimationFrame(() => handle.focus());
				}}
			>
				<HugeiconsIcon
					icon={DragDropVerticalIcon}
					aria-hidden="true"
				/>
			</Button>
			<span className="min-w-0 py-2 break-words">{label}</span>
			<Button
				type="button"
				size="icon"
				variant="ghost"
				disabled={locked || !canRemove}
				aria-label={"Remove " + label}
				onClick={() => onRemove(id)}
			>
				<HugeiconsIcon
					icon={RemoveCircleIcon}
					className="text-destructive"
					aria-hidden="true"
				/>
			</Button>
		</Reorder.Item>
	);
}

export function OrderingList({ title, options, selected, limit, disabled, onChange, children }) {
	const labels = new Map(options.map(({ id, label }) => [id, label]));
	const remaining = options.filter(({ id }) => !selected.includes(id));
	const [announcement, setAnnouncement] = useState("");
	const { motionReduced } = usePreferences();

	function move(index, offset) {
		const target = index + offset;
		if (disabled || target < 0 || target >= selected.length) return;
		const next = [...selected];
		const [id] = next.splice(index, 1);
		next.splice(target, 0, id);
		onChange(next);
		setAnnouncement(labels.get(id) + " moved to position " + (target + 1) + " of " + next.length + ".");
	}

	return (
		<fieldset
			disabled={disabled}
			className="bg-card flex min-w-0 flex-col gap-4 rounded-xl border p-4"
		>
			<legend className="sr-only">{title}</legend>
			<div className="flex items-center justify-between gap-3">
				<h3 className="text-sm font-semibold">{title}</h3>
				<span className="text-muted-foreground shrink-0 text-xs tabular-nums">
					{selected.length} / {limit.max}
				</span>
			</div>
			{children}
			{selected.length > 0 ? (
				<Reorder.Group
					as="ul"
					axis="y"
					values={selected}
					onReorder={(ids) => {
						if (!disabled) onChange(ids);
					}}
					aria-label={title + " in display order"}
					className="rounded-lg border"
				>
					{selected.map((id, index) => (
						<OrderRow
							key={id}
							id={id}
							label={labels.get(id) ?? id}
							index={index}
							length={selected.length}
							locked={disabled}
							canRemove={selected.length > limit.min}
							reduced={motionReduced}
							onMove={move}
							onRemove={(removed) => onChange(selected.filter((value) => value !== removed))}
						/>
					))}
				</Reorder.Group>
			) : (
				<p className="text-muted-foreground text-sm">Nothing selected.</p>
			)}
			<p
				role="status"
				className="sr-only"
			>
				{announcement}
			</p>
			{remaining.length > 0 && (
				<details className="group/add">
					<summary
						className={buttonVariants({
							variant: "outline",
							size: "sm",
							className:
								"w-full cursor-pointer list-none justify-start [&::-webkit-details-marker]:hidden",
						})}
					>
						<HugeiconsIcon
							icon={Add01Icon}
							aria-hidden="true"
						/>
						Add {title === "KPIs" ? "KPIs" : title.toLowerCase()}
						<HugeiconsIcon
							icon={ArrowDown01Icon}
							className="ml-auto group-open/add:rotate-180"
							aria-hidden="true"
						/>
					</summary>
					{selected.length >= limit.max ? (
						<p className="text-muted-foreground pt-3 text-sm">Remove an item to add another.</p>
					) : (
						<ul className="mt-2 grid gap-1">
							{remaining.map(({ id, label }) => (
								<li key={id}>
									<Button
										type="button"
										variant="ghost"
										className="h-auto min-h-9 w-full justify-start text-left whitespace-normal"
										disabled={disabled}
										onClick={() => onChange([...selected, id])}
									>
										<HugeiconsIcon
											icon={Add01Icon}
											aria-hidden="true"
										/>
										{label}
									</Button>
								</li>
							))}
						</ul>
					)}
				</details>
			)}
		</fieldset>
	);
}

function CustomizationForm({ initial, registry, onSave, onReload, onClose }) {
	const [source, setSource] = useState(initial);
	const [draft, setDraft] = useState(initial.preferences);
	const [busy, setBusy] = useState(false);
	const [conflict, setConflict] = useState(false);
	const [error, setError] = useState("");
	const eligible = registry.kpis.filter((kpi) => kpi.featured_eligible && draft.kpi_ids.includes(kpi.id));
	const visibleKpis = overviewSelection(draft, registry.kpis).kpi_ids;
	const hiddenKpiId = draft.kpi_ids.find((id) => !visibleKpis.includes(id));
	const hiddenKpi = registry.kpis.find(({ id }) => id === hiddenKpiId);

	function update(field, ids) {
		setDraft((layout) => ({
			...layout,
			[field]: ids,
			featured_kpi_id:
				field === "kpi_ids" && !ids.includes(layout.featured_kpi_id) ? null : layout.featured_kpi_id,
		}));
	}

	async function save(reset = false) {
		if (busy || conflict) return;
		setBusy(true);
		setError("");
		try {
			await onSave(
				reset ? { revision: source.revision, reset_to_default: true } : { ...draft, revision: source.revision },
			);
			onClose();
		} catch (failure) {
			if (failure.status === 409) setConflict(true);
			else setError(failure.message);
		} finally {
			setBusy(false);
		}
	}

	async function reload() {
		setBusy(true);
		setError("");
		try {
			const result = await onReload({ throwOnError: true });
			setSource(result.data);
			setDraft(result.data.preferences);
			setConflict(false);
		} catch (failure) {
			setError(failure.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<form
			className="flex min-h-0 flex-1 flex-col"
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<MotionDiv
				layoutScroll
				className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5 sm:p-6"
			>
				{groups.map(([field, title]) => (
					<OrderingList
						key={field}
						title={title}
						selected={draft[field]}
						options={source.options[field]}
						limit={source.limits[field]}
						disabled={busy || conflict}
						onChange={(ids) => update(field, ids)}
					>
						{field === "kpi_ids" && (
							<div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
								<Label htmlFor="overview-featured-kpi">Featured KPI</Label>
								<Select
									items={[
										{ value: "", label: "None" },
										...eligible.map(({ id, label }) => ({ value: id, label })),
									]}
									value={draft.featured_kpi_id ?? ""}
									disabled={busy || conflict}
									onValueChange={(value) =>
										setDraft((layout) => ({ ...layout, featured_kpi_id: value || null }))
									}
								>
									<SelectTrigger
										id="overview-featured-kpi"
										className="max-w-full min-w-36"
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectGroup>
											<SelectItem value="">None</SelectItem>
											{eligible.map(({ id, label }) => (
												<SelectItem
													key={id}
													value={id}
												>
													{label}
												</SelectItem>
											))}
										</SelectGroup>
									</SelectContent>
								</Select>
								{hiddenKpi && (
									<p
										role="status"
										className="text-muted-foreground basis-full text-xs"
									>
										{hiddenKpi.label} stays saved and is hidden while Featured is selected. Reorder
										your KPIs to change which one is hidden.
									</p>
								)}
							</div>
						)}
					</OrderingList>
				))}
			</MotionDiv>
			<div className="bg-background flex shrink-0 flex-col gap-3 border-t px-5 py-4 sm:px-6">
				{conflict && (
					<div
						role="alert"
						className="flex flex-col gap-2"
					>
						<p>
							Another session updated these preferences. Load the latest layout to continue. Your unsaved
							edits will be cleared.
						</p>
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={reload}
						>
							Load latest layout
						</Button>
					</div>
				)}
				{error && (
					<p
						role="alert"
						className="text-destructive"
					>
						{error}
					</p>
				)}
				<div className="flex flex-wrap justify-between gap-2">
					<Button
						type="button"
						variant="outline"
						disabled={busy || conflict}
						onClick={() => save(true)}
					>
						Reset defaults
					</Button>
					<Button
						type="submit"
						disabled={busy || conflict}
					>
						{busy ? "Working…" : "Save layout"}
					</Button>
				</div>
			</div>
		</form>
	);
}

export function DashboardCustomization({ open, onOpenChange, configuration, registry, onSave, onReload }) {
	return (
		<Sheet
			open={open}
			onOpenChange={onOpenChange}
		>
			<SheetTrigger render={<Button disabled={!configuration || !registry} />}>
				<HugeiconsIcon
					icon={SlidersHorizontalIcon}
					aria-hidden="true"
				/>
				Customize
			</SheetTrigger>
			<SheetContent className="bg-background gap-0 overflow-hidden data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]">
				<SheetHeader className="shrink-0 border-b px-5 py-4 pe-16 sm:px-6 sm:pe-16">
					<SheetTitle className="text-lg font-semibold">Customize Overview</SheetTitle>
					<SheetDescription>Choose and order your dashboard items.</SheetDescription>
				</SheetHeader>
				{open && configuration && registry && (
					<LazyMotion features={domMax}>
						<CustomizationForm
							initial={configuration}
							registry={registry}
							onSave={onSave}
							onReload={onReload}
							onClose={() => onOpenChange(false)}
						/>
					</LazyMotion>
				)}
			</SheetContent>
		</Sheet>
	);
}
