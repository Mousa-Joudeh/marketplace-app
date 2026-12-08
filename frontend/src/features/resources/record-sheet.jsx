import { lazy, Suspense, useRef, useState } from "react";
import { Ellipsis, ExternalLink, Eye, Maximize2, Pencil, Trash2, X } from "lucide-react";
import { Link, useLocation } from "react-router";
import { adminPages } from "@/config/admin-navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceDescriptions, resources } from "./resources";
import { getRecordSections } from "./record-detail-fields";

const RecordSheetContent = lazy(() =>
	import("./resource-detail").then((module) => ({ default: module.RecordSheetContent })),
);
const DeleteCategoryDialog = lazy(() =>
	import("./record-detail-actions").then((module) => ({ default: module.DeleteCategoryDialog })),
);
const CategoryEditDialog = lazy(() =>
	import("./resource-detail").then((module) => ({ default: module.CategoryEditDialog })),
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

export function RecordMenu({ kind, id, name, onOpen, detailsTo, triggerVariant = "ghost" }) {
	const trigger = useRef(null);
	const location = useLocation();
	const listState = location.pathname === adminPages[kind]?.path ? { recordListSearch: location.search } : undefined;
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
				className="min-w-44 [&_[role=menuitem]]:whitespace-nowrap"
			>
				<DropdownMenuItem onClick={() => onOpen(kind, id, name, "view", trigger.current)}>
					<Eye aria-hidden="true" /> View
				</DropdownMenuItem>
				{detailsTo && (
					<DropdownMenuItem
						render={
							<Link
								to={detailsTo}
								state={listState}
							/>
						}
					>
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
	const mode = record?.mode;
	return (
		<>
			<RecordPreviewSheet
				record={mode === "view" ? record : null}
				onClose={onClose}
			/>
			{mode === "edit" && (
				<Suspense fallback={null}>
					<CategoryEditDialog
						key={record.id}
						{...record}
						onClose={onClose}
					/>
				</Suspense>
			)}
			{mode === "delete" && (
				<Suspense fallback={null}>
					<DeleteCategoryDialog
						key={record.id}
						{...record}
						onClose={onClose}
					/>
				</Suspense>
			)}
		</>
	);
}

function RecordPreviewSheet({ record, onClose }) {
	const location = useLocation();
	const { kind, id, name, open = false, trigger } = record ?? {};
	const redesigned = Boolean(getRecordSections(kind));
	const detailsPath = redesigned ? adminPages[kind].path + "/" + encodeURIComponent(id) : null;
	const listState = location.pathname === adminPages[kind]?.path ? { recordListSearch: location.search } : undefined;
	return (
		<Sheet
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) onClose();
			}}
		>
			<SheetContent
				finalFocus={() => (trigger?.isConnected ? trigger : false)}
				showCloseButton={!redesigned}
				className={
					redesigned
						? "gap-0 data-[side=right]:w-full sm:rounded-2xl sm:border data-[side=right]:sm:inset-y-2 data-[side=right]:sm:right-2 data-[side=right]:sm:h-auto data-[side=right]:sm:max-w-xl"
						: "gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
				}
			>
				<SheetHeader className="relative shrink-0 border-b pr-24">
					<SheetTitle>{resources[kind]?.singularTitle ?? name}</SheetTitle>
					<SheetDescription>{resourceDescriptions[kind]?.detail}</SheetDescription>
					{redesigned && (
						<div className="absolute top-4 right-4 flex items-center gap-1">
							{detailsPath && (
								<Tooltip>
									<TooltipTrigger
										render={
											<Link
												to={detailsPath}
												state={listState}
												className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
												aria-label="Open full details"
											/>
										}
									>
										<Maximize2 aria-hidden="true" />
									</TooltipTrigger>
									<TooltipContent>Open full details</TooltipContent>
								</Tooltip>
							)}
							<Tooltip>
								<TooltipTrigger
									render={
										<SheetClose
											render={
												<Button
													variant="ghost"
													size="icon-sm"
													aria-label="Close"
												/>
											}
										/>
									}
								>
									<X aria-hidden="true" />
								</TooltipTrigger>
								<TooltipContent>Close</TooltipContent>
							</Tooltip>
						</div>
					)}
				</SheetHeader>
				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
					<Suspense fallback={<Skeleton className="h-48" />}>
						{record && (
							<RecordSheetContent
								key={kind + ":" + id}
								kind={kind}
								id={id}
								onClose={onClose}
							/>
						)}
					</Suspense>
				</div>
			</SheetContent>
		</Sheet>
	);
}
