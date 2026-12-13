import { expect, it } from "vitest";
import { CYCLE_MS, convergenceAt } from "../use-creative-convergence.js";

it("keeps the exact eight-second cycle continuous across the wrap", () => {
	expect(CYCLE_MS).toBe(8000);
	for (let index = 0; index < 6; index++) {
		expect(convergenceAt(CYCLE_MS, index)).toEqual(convergenceAt(0, index));
		const start = convergenceAt(0, index);
		const end = convergenceAt(7999, index);
		expect(end.x).toBeCloseTo(start.x, 4);
		expect(end.y).toBeCloseTo(start.y, 4);
		expect(Math.abs(end.z - start.z)).toBeLessThan(0.002);
	}
});

it("limits the AI pulse to its phase and holds the assembled artifacts", () => {
	expect(convergenceAt(3300, 1).pulse).toBe(1);
	expect(convergenceAt(3300, 0).pulse).toBe(0);
	expect(convergenceAt(3650, 1).pulse).toBe(0);
	expect(convergenceAt(4800, 3)).toEqual(convergenceAt(6750, 3));
	expect(convergenceAt(5000, 3, true)).not.toEqual(convergenceAt(5000, 3));
	expect(convergenceAt(2100, 2).z).not.toBe(convergenceAt(0, 2).z);
});
