import { SlidersHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AppearancePreferenceControls } from "./appearance-preference-controls";

export function AppearancePreferencesSheet({ open, onOpenChange }) {
	return (
		<Sheet
			open={open}
			onOpenChange={onOpenChange}
		>
			<SheetTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						aria-label="Appearance preferences"
					/>
				}
			>
				<HugeiconsIcon
					icon={SlidersHorizontalIcon}
					aria-hidden="true"
				/>
			</SheetTrigger>
			<SheetContent
				side="right"
				className="bg-background gap-0 overflow-hidden data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]"
			>
				<SheetHeader className="shrink-0 border-b px-5 py-4 pe-16 sm:px-6 sm:pe-16">
					<SheetTitle className="text-lg font-semibold">Appearance Preferences</SheetTitle>
					<SheetDescription>Appearance, accessibility &amp; layout.</SheetDescription>
				</SheetHeader>
				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
					<AppearancePreferenceControls />
				</div>
			</SheetContent>
		</Sheet>
	);
}
