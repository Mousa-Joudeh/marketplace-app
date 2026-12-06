import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/layout/page-heading", () => ({}));
vi.mock("@/components/data-display/record-pagination", () => ({ readPage: (value) => Number(value) || 1 }));
vi.mock("@/components/ui/badge", () => ({}));
vi.mock("@/components/ui/button", () => ({}));
vi.mock("@/components/ui/card", () => ({}));
vi.mock("@/components/ui/checkbox", () => ({}));
vi.mock("@/components/ui/input-group", () => ({}));
vi.mock("@/components/ui/pagination", () => ({}));
vi.mock("@/components/ui/select", () => ({}));
vi.mock("@/components/ui/skeleton", () => ({}));
vi.mock("@/components/ui/table", () => ({}));
vi.mock("@/components/ui/tabs", () => ({}));
vi.mock("@/features/resources/record-sheet", () => ({}));
vi.mock("@/lib/download-csv", () => ({}));
vi.mock("@/services/admin", () => ({}));

import { bookingDuration, readQueueParams } from "../operations";

describe("Work Queue", () => {
	it("defaults to the past-start queue and bounds URL state", () => {
		const params = new URLSearchParams({ page: "10001", size: "15", sort: "unknown", search: "x".repeat(105) });
		expect(readQueueParams(params)).toMatchObject({
			type: "past_start_pending_bookings",
			page: 10000,
			size: 10,
			sort: "default",
			search: "x".repeat(100),
		});
	});

	it("honors explicit Overview links and their reference time", () => {
		const params = new URLSearchParams({ type: "pending_providers", as_of: "2026-12-05T12:00:00Z" });
		expect(readQueueParams(params)).toMatchObject({ type: "pending_providers", asOf: "2026-12-05T12:00:00Z" });
	});

	it("measures duration from the server reference time on either side of the booking start", () => {
		const anchor = "2026-12-05T12:00:00Z";
		expect(bookingDuration("2026-12-05T10:50:00Z", anchor)).toBe("1 hr 10 min");
		expect(bookingDuration("2026-12-05T12:00:30Z", anchor)).toBe("< 1 min");
	});
});
