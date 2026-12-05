import { describe, expect, it, vi } from "vitest";
import { getKpiGridLayout } from "../components/overview-kpi-grid";

vi.mock("@/app/providers/preferences", () => ({}));
vi.mock("@/components/ui/tooltip", () => ({}));
vi.mock("../api/overview.api", () => ({}));
vi.mock("../components/overview-kpi-card", () => ({}));

const ids = Array.from({ length: 8 }, (_, index) => "kpi-" + index);
const widths = [320, 450, 540, 710, 950, 1188, 1450];

describe("Overview KPI grid", () => {
	it.each(widths)("fits one through eight cards in %i pixels and preserves standard order", (width) => {
		for (let count = 1; count <= ids.length; count++) {
			const selected = ids.slice(0, count);
			const plain = getKpiGridLayout(selected, null, width);
			const capacity = Math.floor((width + 12) / 240);
			expect(plain.columns).toBe(Math.min(4, count, capacity));
			expect(plain.order).toEqual(selected);
			expect(plain.span).toBe(false);
			for (const featured of selected) {
				const layout = getKpiGridLayout(selected, featured, width);
				expect(layout.columns).toBeLessThanOrEqual(plain.columns);
				expect(new Set(layout.order)).toEqual(new Set(selected));
				expect(layout.order.filter((id) => id !== featured)).toEqual(selected.filter((id) => id !== featured));
				expect(layout.order.indexOf(featured)).toBe(layout.span ? layout.columns - 1 : 0);
			}
		}
	});

	it("fits eight standard cards in two rows of four on wide desktops", () => {
		expect(getKpiGridLayout(ids, null, 1450)).toEqual({ columns: 4, order: ids, span: false });
	});

	it("keeps Featured at the top-right of the four-column grid even when saved last", () => {
		const selected = ids.slice(0, 7);
		expect(getKpiGridLayout(selected, ids[6], 1450)).toEqual({
			columns: 4,
			order: [ids[0], ids[1], ids[2], ids[6], ids[3], ids[4], ids[5]],
			span: true,
		});
	});

	it("avoids an unbalanced span when the small selection or width cannot fill it", () => {
		expect(getKpiGridLayout(ids.slice(0, 2), ids[1], 1450).span).toBe(false);
		expect(getKpiGridLayout(ids.slice(0, 4), ids[3], 540).span).toBe(false);
		expect(getKpiGridLayout(ids.slice(0, 4), ids[3], 950).span).toBe(true);
		expect(getKpiGridLayout(ids, ids[7], 320).span).toBe(false);
	});
});
