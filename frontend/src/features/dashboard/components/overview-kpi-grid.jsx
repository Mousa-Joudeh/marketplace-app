import { useLayoutEffect, useRef, useState } from "react";
import { div as MotionDiv } from "motion/react-m";
import { usePreferences } from "@/app/providers/Preferences";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getKpiTrend } from "../api/overview.api";
import { OverviewKpiCard } from "./overview-kpi-card";

const columnWidth = 228;
const gap = 12;
const maxColumns = 4;

export function getKpiGridLayout(selected, featured, width) {
	const capacity = Math.min(maxColumns, Math.max(1, Math.floor((width + gap) / (columnWidth + gap))));
	const featuredId = selected.includes(featured) ? featured : null;
	if (!featuredId) return { columns: Math.min(capacity, Math.max(1, selected.length)), order: selected, span: false };

	const standard = selected.filter((id) => id !== featuredId);
	const featuredColumns = Math.min(capacity, Math.ceil(standard.length / 2) + 1);
	const span = standard.length >= 2 && featuredColumns >= 2 && !(standard.length === 3 && featuredColumns === 2);
	if (!span) {
		return { columns: Math.min(capacity, selected.length), order: [featuredId, ...standard], span };
	}
	const firstRow = featuredColumns - 1;
	return {
		columns: featuredColumns,
		order: [...standard.slice(0, firstRow), featuredId, ...standard.slice(firstRow)],
		span,
	};
}

export function OverviewKpiGrid({ selected, featured, definitions, report, resolveDestination }) {
	const container = useRef(null);
	const [width, setWidth] = useState(0);
	const { motionReduced } = usePreferences();
	const layout = getKpiGridLayout(selected, featured, width);

	useLayoutEffect(() => {
		const node = container.current;
		if (!node) return;
		setWidth(node.getBoundingClientRect().width);
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	return (
		<TooltipProvider>
			<MotionDiv
				ref={container}
				data-slot="overview-kpi-grid"
				initial={motionReduced ? false : { opacity: 0.8 }}
				animate={{ opacity: 1 }}
				transition={{ duration: motionReduced ? 0 : 0.16 }}
				className="grid min-w-0 auto-rows-[9.25rem] gap-3 [.compact_&]:auto-rows-[8.75rem]"
				style={{ gridTemplateColumns: "repeat(" + layout.columns + ", minmax(0, 1fr))" }}
			>
				{layout.order.map((id) => {
					const definition = definitions.get(id);
					const expanded = layout.span && id === featured;
					return (
						<OverviewKpiCard
							key={id}
							definition={definition}
							reading={report.kpis[id]}
							trend={getKpiTrend(report, definition)}
							period={report.period}
							featured={id === featured}
							expanded={expanded}
							placement={expanded ? { gridColumn: layout.columns, gridRow: "1 / span 2" } : undefined}
							resolveDestination={resolveDestination}
						/>
					);
				})}
			</MotionDiv>
		</TooltipProvider>
	);
}
