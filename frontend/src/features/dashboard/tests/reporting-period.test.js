import { describe, expect, it } from "vitest";
import { ammanDate, reportingPeriod, validateReportingPeriod } from "../utils/reporting-period";

describe("Executive Overview periods", () => {
	it("uses the Amman calendar across UTC midnight and historical offsets", () => {
		expect(ammanDate(new Date("2026-12-03T21:00:00Z"))).toBe("2026-12-04");
		expect(ammanDate(new Date("2021-10-29T21:59:59Z"))).toBe("2021-10-29");
		expect(ammanDate(new Date("2021-10-29T22:00:00Z"))).toBe("2021-10-30");
	});

	it("counts inclusive calendar days for presets", () => {
		expect(reportingPeriod("today", "2026-12-04")).toEqual({ date_from: "2026-12-04", date_to: "2026-12-04" });
		expect(reportingPeriod("last-7", "2026-12-04").date_from).toBe("2026-11-28");
		expect(reportingPeriod("last-30", "2026-12-04").date_from).toBe("2026-11-05");
	});

	it("enforces 90 inclusive days and rejects invalid or future dates", () => {
		expect(validateReportingPeriod({ date_from: "2026-09-06", date_to: "2026-12-04" }, "2026-12-04")).toBe("");
		expect(validateReportingPeriod({ date_from: "2026-09-05", date_to: "2026-12-04" }, "2026-12-04")).toMatch(
			/90 days/,
		);
		expect(validateReportingPeriod({ date_from: "2026-11-31", date_to: "2026-12-04" }, "2026-12-04")).toMatch(
			/valid/,
		);
		expect(validateReportingPeriod({ date_from: "2026-12-04", date_to: "2026-12-05" }, "2026-12-04")).toMatch(
			/future/,
		);
		expect(validateReportingPeriod({ date_from: "2026-12-04", date_to: "2026-12-03" }, "2026-12-04")).toMatch(
			/on or after/,
		);
	});
});
