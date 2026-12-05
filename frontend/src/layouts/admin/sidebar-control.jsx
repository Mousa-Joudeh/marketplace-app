import { useEffect, useRef, useState } from "react";
import { PanelLeftIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { sidebarModes } from "@/app/providers/Preferences";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const holdDuration = 500;

export function SidebarControl({ mode, onToggle, onSave, controlRef }) {
	const [open, setOpen] = useState(false);
	const press = useRef({ timer: null, startX: 0, startY: 0, suppressClick: false });
	const selectedOption = useRef(null);

	useEffect(() => {
		const activePress = press.current;
		return () => clearTimeout(activePress.timer);
	}, []);

	function stopTimer() {
		clearTimeout(press.current.timer);
		press.current.timer = null;
	}

	function startPress(event) {
		if (!event.isPrimary || event.button !== 0 || open) return;
		const activePress = press.current;
		stopTimer();
		activePress.startX = event.clientX;
		activePress.startY = event.clientY;
		activePress.suppressClick = false;
		activePress.timer = setTimeout(() => {
			activePress.timer = null;
			activePress.suppressClick = true;
			setOpen(true);
		}, holdDuration);
	}

	function cancelPress() {
		if (press.current.timer !== null) press.current.suppressClick = true;
		stopTimer();
	}

	function trackPointer(event) {
		const { timer, startX, startY } = press.current;
		if (timer !== null && Math.hypot(event.clientX - startX, event.clientY - startY) > 10) {
			cancelPress();
		}
	}

	return (
		<DropdownMenu
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) setOpen(false);
			}}
		>
			<DropdownMenuTrigger
				ref={controlRef}
				render={
					<Button
						variant="ghost"
						size="icon"
						className="hidden shrink-0 touch-manipulation md:inline-flex"
					/>
				}
				aria-label="Sidebar control"
				aria-description={`${sidebarModes[mode]}. Toggle for this session. Press Arrow Down to choose a default.`}
				onPointerDown={startPress}
				onPointerMove={trackPointer}
				onPointerUp={stopTimer}
				onPointerCancel={cancelPress}
				onPointerLeave={cancelPress}
				onMouseDown={(event) => event.preventBaseUIHandler()}
				onContextMenu={(event) => {
					if (press.current.timer !== null || press.current.suppressClick) event.preventDefault();
				}}
				onClick={(event) => {
					event.preventBaseUIHandler();
					const suppress = press.current.suppressClick && event.detail > 0;
					press.current.suppressClick = false;
					if (!open && !suppress) onToggle(mode === "expanded" ? "icons" : "expanded");
				}}
				onKeyDown={(event) => {
					if (event.key !== "ArrowDown" || open) return;
					event.preventDefault();
					event.preventBaseUIHandler();
					stopTimer();
					setOpen(true);
				}}
			>
				<HugeiconsIcon
					icon={PanelLeftIcon}
					aria-hidden="true"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				aria-label="Sidebar control"
				initialFocus={() => selectedOption.current ?? true}
				finalFocus={controlRef}
				className="min-w-40"
			>
				<DropdownMenuGroup>
					<DropdownMenuLabel>Sidebar control</DropdownMenuLabel>
					<DropdownMenuRadioGroup value={mode}>
						{Object.entries(sidebarModes).map(([value, label]) => (
							<DropdownMenuRadioItem
								key={value}
								ref={value === mode ? selectedOption : undefined}
								value={value}
								closeOnClick
								onClick={() => {
									setOpen(false);
									onSave(value);
								}}
							>
								{label}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
