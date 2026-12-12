import { afterEach, expect, it, vi } from "vitest";
import { addHistory, historyKey, readHistory, writeHistory } from "../search-history.js";

afterEach(() => vi.unstubAllGlobals());

it("bounds history, hides account identifiers and separates guest and customer data", async () => {
	const storage = new Map();
	vi.stubGlobal("localStorage", {
		getItem: (key) => storage.get(key),
		setItem: (key, value) => storage.set(key, value),
		removeItem: (key) => storage.delete(key),
	});
	const guest = await historyKey(null);
	const customer = await historyKey({ id: 10001234, role: "customer" });
	const other = await historyKey({ id: 10001235, role: "customer" });
	expect(customer).not.toContain("10001234");
	const rows = Array.from({ length: 10 }, (_, i) => ({ query: "studio " + i, category: "all" }));
	writeHistory(customer, addHistory(rows, { query: "studio 3", category: "all" }));
	expect(readHistory(customer)).toHaveLength(8);
	expect(readHistory(customer)[0].query).toBe("studio 3");
	expect(readHistory(guest)).toEqual([]);
	expect(readHistory(other)).toEqual([]);
	writeHistory(customer, []);
	expect(readHistory(customer)).toEqual([]);
});
