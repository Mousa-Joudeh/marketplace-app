import { useCallback, useEffect, useId, useRef, useState } from "react";
import { div as MotionDiv } from "motion/react-m";
import { ArrowDown01Icon, ArrowUp01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePreferences } from "@/app/providers/preferences";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCommandSelection } from "../hooks/use-command-selection";

const mac = /^mac/i.test(navigator.userAgentData?.platform ?? navigator.platform);
const shortcut = mac ? "Meta+K" : "Control+K";
export const paletteFilters = { all: "All", actions: "Actions", pages: "Pages", records: "Records" };
const keycap = "inline-grid min-w-5 place-items-center rounded-sm border px-1 py-0.5 text-[11px] leading-none";

function CommandRow({ id, item, icon, active, onSelect, onExecute }) {
	const status = item.status?.replaceAll("_", " ").replace(/^./, (first) => first.toLocaleUpperCase());
	return (
		<div
			id={id}
			role="option"
			aria-selected={active}
			data-active={active ? "" : undefined}
			className="group text-foreground data-active:bg-accent flex min-h-11 cursor-default items-center gap-3 rounded-md px-3 py-2 text-sm"
			onPointerMove={() => {
				if (!active) onSelect(item);
			}}
			onMouseDown={(event) => event.preventDefault()}
			onClick={() => onExecute(item)}
		>
			<HugeiconsIcon
				icon={icon}
				size={17}
				aria-hidden="true"
				className="text-muted-foreground shrink-0"
			/>
			<div className="min-w-0 flex-1">
				<div className="truncate font-medium">{item.label}</div>
				{status && <div className="text-muted-foreground truncate text-xs">{status}</div>}
			</div>
			<span
				aria-hidden="true"
				className="text-muted-foreground invisible shrink-0 group-data-active:visible"
			>
				↵
			</span>
		</div>
	);
}

export function usePaletteState() {
	const [open, setOpen] = useState(false);
	const [input, setInput] = useState("");
	const [filter, setFilter] = useState("all");

	const changeOpen = useCallback((nextOpen) => {
		setOpen(nextOpen);
		if (!nextOpen) {
			setInput("");
			setFilter("all");
		}
	}, []);

	return { open, input, setInput, filter, setFilter, changeOpen };
}

export function CommandPaletteView({
	state,
	groups,
	remote,
	showRecordHint,
	recordHint,
	onExecute,
	onOpenChangeComplete,
	triggerLabel,
	title,
	description,
	footer,
	partialError,
	captureShortcut = false,
}) {
	const trigger = useRef(null);
	const field = useRef(null);
	const listId = useId();
	const { motionReduced } = usePreferences();
	const { open, input, setInput, filter, setFilter, changeOpen: setOpen } = state;
	const term = input.trim();
	const items = groups.flatMap((group) => group.items);
	const optionId = (index) => listId + "-item-" + index;
	const { activeIndex, onKeyDown, select } = useCommandSelection(items, filter + ":" + term, optionId, execute);

	useEffect(() => {
		function openFromShortcut(event) {
			const modifier = captureShortcut
				? (event.ctrlKey && !event.metaKey) || (mac && event.metaKey && !event.ctrlKey)
				: mac
					? event.metaKey && !event.ctrlKey
					: event.ctrlKey && !event.metaKey;
			if (
				event.defaultPrevented ||
				!modifier ||
				event.shiftKey ||
				event.altKey ||
				event.key.toLowerCase() !== "k" ||
				(captureShortcut && event.isComposing)
			)
				return;
			event.preventDefault();
			if (!captureShortcut || !event.repeat) setOpen(true);
		}

		window.addEventListener("keydown", openFromShortcut, captureShortcut);
		return () => window.removeEventListener("keydown", openFromShortcut, captureShortcut);
	}, [captureShortcut, setOpen]);

	function changeOpen(nextOpen) {
		setOpen(nextOpen);
		if (!nextOpen) select(null);
	}

	function execute(item) {
		onExecute(item, () => changeOpen(false));
	}

	const showNoResults = !items.length && !remote.pending && !remote.error && !showRecordHint;

	return (
		<Dialog
			open={open}
			onOpenChange={changeOpen}
			onOpenChangeComplete={onOpenChangeComplete}
		>
			<DialogTrigger
				ref={trigger}
				render={
					<Button
						variant="outline"
						size="sm"
						className="size-9 justify-center gap-2 font-normal shadow-none lg:w-52 lg:justify-start xl:w-72"
					/>
				}
				aria-label={triggerLabel}
				aria-keyshortcuts={captureShortcut && mac ? "Meta+K Control+K" : shortcut}
			>
				<HugeiconsIcon
					icon={Search01Icon}
					aria-hidden="true"
					className="text-muted-foreground"
				/>
				<span className="text-muted-foreground hidden flex-1 truncate text-start lg:block">
					{triggerLabel}…
				</span>
				<span
					aria-hidden="true"
					className="text-muted-foreground hidden items-center gap-0.5 lg:flex"
				>
					<kbd className={keycap}>{mac ? "⌘" : "Ctrl"}</kbd>
					<kbd className={keycap}>K</kbd>
				</span>
			</DialogTrigger>
			<DialogContent
				initialFocus={field}
				finalFocus={trigger}
				showCloseButton={false}
				className="top-[10dvh] flex max-h-[75dvh] min-h-0 w-[calc(100%-1rem)] translate-y-0 flex-col gap-0 overflow-hidden rounded-lg border p-0 sm:max-w-[680px]"
			>
				<DialogTitle className="sr-only">{title}</DialogTitle>
				<DialogDescription className="sr-only">{description}</DialogDescription>
				<div className="shrink-0 border-b">
					<div className="flex items-center gap-2 px-4 py-2">
						<HugeiconsIcon
							icon={Search01Icon}
							size={18}
							aria-hidden="true"
							className="text-muted-foreground shrink-0"
						/>
						<Input
							ref={field}
							role="combobox"
							type="search"
							value={input}
							aria-label="Search anything or type a command"
							aria-autocomplete="list"
							aria-expanded={open}
							aria-controls={listId}
							aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
							placeholder="Search anything or type a command..."
							className="focus-visible:outline-ring min-w-0 flex-1 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-1 dark:bg-transparent"
							onKeyDown={onKeyDown}
							onChange={(event) => setInput(event.target.value)}
						/>
						<DialogClose
							render={
								<Button
									variant="outline"
									size="xs"
									className="text-muted-foreground h-6 px-1.5 font-normal shadow-none"
								/>
							}
							aria-label="Close command palette"
						>
							Esc
						</DialogClose>
					</div>
					<div
						role="group"
						aria-label="Search filters"
						className="flex gap-1 px-4 pb-2"
					>
						{Object.entries(paletteFilters).map(([key, label]) => (
							<Button
								key={key}
								variant="ghost"
								size="xs"
								aria-pressed={filter === key}
								className="text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
								onClick={() => {
									setFilter(key);
									field.current?.focus();
								}}
							>
								{label}
							</Button>
						))}
					</div>
				</div>
				<MotionDiv
					initial={motionReduced ? false : { opacity: 0.8 }}
					animate={{ opacity: 1 }}
					transition={{ duration: motionReduced ? 0 : 0.14 }}
					className="min-h-28 flex-1 overflow-y-auto overscroll-contain px-2 py-2"
				>
					<div
						id={listId}
						role="listbox"
						aria-label="Command results"
					>
						{groups.map((group) => (
							<div
								key={group.type}
								role="group"
								aria-label={group.label}
								className="pb-2"
							>
								<p
									aria-hidden="true"
									className="text-muted-foreground px-3 py-2 text-xs font-semibold tracking-wide uppercase"
								>
									{group.label}
								</p>
								{group.items.map((item) => {
									const index = items.indexOf(item);
									return (
										<CommandRow
											key={item.id}
											id={optionId(index)}
											item={item}
											icon={item.icon}
											active={activeIndex === index}
											onSelect={select}
											onExecute={execute}
										/>
									);
								})}
								{group.hasMore && (
									<p className="text-muted-foreground px-3 py-1 text-xs">
										Refine your query to narrow these matches.
									</p>
								)}
							</div>
						))}
					</div>
					{remote.pending && (
						<p
							role="status"
							className="text-muted-foreground px-3 py-3 text-sm"
						>
							Searching records…
						</p>
					)}
					{remote.error && (
						<div
							role="alert"
							className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
						>
							<span>{items.length ? partialError : remote.error.message}</span>
							<Button
								variant="outline"
								size="sm"
								onClick={() => remote.retry()}
							>
								Retry
							</Button>
						</div>
					)}
					{showNoResults && (
						<p
							role="status"
							className="text-muted-foreground px-3 py-3 text-sm"
						>
							No matching results.
						</p>
					)}
					{showRecordHint && (term || filter === "records") && (
						<p className="text-muted-foreground px-3 py-2 text-sm">{recordHint}</p>
					)}
				</MotionDiv>
				<div className="text-muted-foreground flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs">
					<div className="flex items-center gap-2">
						<span className="flex items-center gap-1">
							<kbd
								className={keycap}
								aria-label="Arrow Up"
							>
								<HugeiconsIcon
									icon={ArrowUp01Icon}
									size={12}
									aria-hidden="true"
								/>
							</kbd>
							<kbd
								className={keycap}
								aria-label="Arrow Down"
							>
								<HugeiconsIcon
									icon={ArrowDown01Icon}
									size={12}
									aria-hidden="true"
								/>
							</kbd>
							navigate
						</span>
						<span className="flex items-center gap-1">
							<kbd
								className={keycap}
								aria-label="Enter"
							>
								↵
							</kbd>{" "}
							open
						</span>
					</div>
					{footer}
				</div>
			</DialogContent>
		</Dialog>
	);
}
