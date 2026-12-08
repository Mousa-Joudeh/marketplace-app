import { useState } from "react";
import { domMax, LazyMotion } from "motion/react";
import { div as MotionDiv } from "motion/react-m";
import { SlidersHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { OrderingList } from "@/features/dashboard/components/dashboard-customization";

function LayoutForm({ initial, registry, onSave, onClose }) {
	const [draft, setDraft] = useState(initial);
	function apply(value) {
		onSave(value);
		onClose();
	}

	return (
		<form
			className="flex min-h-0 flex-1 flex-col"
			onSubmit={(event) => {
				event.preventDefault();
				apply(draft);
			}}
		>
			<MotionDiv
				layoutScroll
				className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5 sm:p-6"
			>
				<OrderingList
					title="KPIs"
					options={registry.kpis}
					selected={draft.kpi_ids}
					limit={{ min: 0, max: registry.limits.kpis }}
					onChange={(ids) => setDraft((current) => ({ ...current, kpi_ids: ids }))}
				/>
				<OrderingList
					title="Chart widgets"
					options={registry.charts}
					selected={draft.chart_ids}
					limit={{ min: 0, max: registry.limits.charts }}
					onChange={(ids) => setDraft((current) => ({ ...current, chart_ids: ids }))}
				/>
			</MotionDiv>
			<div className="bg-background flex shrink-0 flex-wrap justify-between gap-2 border-t px-5 py-4 sm:px-6">
				<Button
					type="button"
					variant="outline"
					onClick={() => apply(null)}
				>
					Reset defaults
				</Button>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="ghost"
						onClick={onClose}
					>
						Cancel
					</Button>
					<Button type="submit">Save layout</Button>
				</div>
			</div>
		</form>
	);
}

export function ProviderOverviewCustomization({ open, onOpenChange, preferences, registry, onSave }) {
	return (
		<Sheet
			open={open}
			onOpenChange={onOpenChange}
		>
			<SheetTrigger render={<Button />}>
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
				{open && (
					<LazyMotion features={domMax}>
						<LayoutForm
							initial={preferences}
							registry={registry}
							onSave={onSave}
							onClose={() => onOpenChange(false)}
						/>
					</LazyMotion>
				)}
			</SheetContent>
		</Sheet>
	);
}
