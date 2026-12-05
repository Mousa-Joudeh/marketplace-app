import { lazy, Suspense, useRef, useState } from "react";
import { Ellipsis, ExternalLink, Eye, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceDescriptions } from "./resources";

const RecordSheetContent = lazy(() =>
	import("./resource-detail").then((module) => ({ default: module.RecordSheetContent })),
);

export function useRecordSheet() {
	const [record, setRecord] = useState(null);
	function open(kind, id, name, mode, trigger) {
		setRecord({ kind, id, name, mode, trigger, open: true });
	}
	function close() {
		setRecord((current) => current && { ...current, open: false });
	}
	return { record, open, close };
}

export function RecordLink({ kind, id, name, onOpen }) {
	return (
		<Button
			variant="link"
			size="sm"
			className="text-foreground h-auto px-0 text-left whitespace-normal"
			onClick={(event) => onOpen(kind, id, name, "view", event.currentTarget)}
		>
			{name}
		</Button>
	);
}

export function RecordMenu({ kind, id, name, onOpen, detailsTo, triggerVariant = "outline" }) {
	const trigger = useRef(null);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						ref={trigger}
						variant={triggerVariant}
						size="icon-sm"
						aria-label={"Actions for " + name}
					/>
				}
			>
				<Ellipsis aria-hidden="true" />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				className="min-w-36"
			>
				<DropdownMenuItem onClick={() => onOpen(kind, id, name, "view", trigger.current)}>
					<Eye aria-hidden="true" /> View
				</DropdownMenuItem>
				{detailsTo && (
					<DropdownMenuItem render={<Link to={detailsTo} />}>
						<ExternalLink aria-hidden="true" /> Open full details
					</DropdownMenuItem>
				)}
				{kind === "categories" && (
					<>
						<DropdownMenuItem onClick={() => onOpen(kind, id, name, "edit", trigger.current)}>
							<Pencil aria-hidden="true" /> Edit
						</DropdownMenuItem>
						<DropdownMenuItem
							variant="destructive"
							onClick={() => onOpen(kind, id, name, "delete", trigger.current)}
						>
							<Trash2 aria-hidden="true" /> Delete
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function RecordSheet({ record, onClose }) {
	if (!record) return null;
	const { kind, id, name, mode, open, trigger } = record;
	const title = mode === "edit" ? "Edit category" : mode === "delete" ? "Delete category" : name;
	const description = mode === "view" ? resourceDescriptions[kind].detail : name;
	return (
		<Sheet
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) onClose();
			}}
		>
			<SheetContent
				finalFocus={() => (trigger?.isConnected ? trigger : false)}
				className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
			>
				<SheetHeader className="shrink-0 border-b pr-14">
					<SheetTitle>{title}</SheetTitle>
					<SheetDescription>{description}</SheetDescription>
				</SheetHeader>
				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
					<Suspense fallback={<Skeleton className="h-48" />}>
						<RecordSheetContent
							key={kind + ":" + id + ":" + mode}
							kind={kind}
							id={id}
							name={name}
							mode={mode}
							onClose={onClose}
						/>
					</Suspense>
				</div>
			</SheetContent>
		</Sheet>
	);
}
