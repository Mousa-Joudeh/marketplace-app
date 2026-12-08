import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { providerUpload, providerWrite } from "../../shared/provider-workspace.api.js";
import { providerBookings } from "../api/provider-bookings.api.js";
vi.mock("../../../../services/api/client.js", async (original) => ({ ...(await original()), request: vi.fn() }));
vi.mock("../../shared/provider-workspace.api.js", async (original) => ({
	...(await original()),
	providerUpload: vi.fn(),
	providerWrite: vi.fn(),
}));
afterEach(() => {
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

it("uses owned booking paths and an empty acceptance body", () => {
	providerBookings.detail(12);
	providerBookings.accept(12);
	providerBookings.reject(12, "Schedule unavailable");
	expect(request).toHaveBeenCalledWith("/api/provider/bookings/12", { signal: undefined });
	expect(providerWrite).toHaveBeenNthCalledWith(1, "/api/provider/bookings/12/accept", "POST");
	expect(providerWrite).toHaveBeenNthCalledWith(2, "/api/provider/bookings/12/reject", "POST", {
		reason: "Schedule unavailable",
	});
	expect(() => providerBookings.detail("../12")).toThrow();
});
it("sends the same UUID, bytes and reply when retrying a multipart message", async () => {
	const staged = {
		client_message_id: "6e4497f7-3317-46a7-881c-d49faaf44eb0",
		attachment: new Blob(["fixture"]),
		reply_to_message_id: 8,
	};
	providerUpload.mockRejectedValueOnce(new Error("Lost response")).mockResolvedValueOnce({ data: { id: 19 } });
	await expect(providerBookings.sendMessage(12, staged)).rejects.toThrow("Lost response");
	await expect(providerBookings.sendMessage(12, staged)).resolves.toEqual({ data: { id: 19 } });
	expect(providerUpload.mock.calls[0]).toEqual(providerUpload.mock.calls[1]);
	expect(providerUpload.mock.calls[1][1]).toBe(staged);
	providerBookings.markRead(12, 8);
	expect(providerWrite).toHaveBeenCalledWith(
		"/api/provider/bookings/12/messages/8/read",
		"PATCH",
		undefined,
		undefined,
	);
});
it("uses one delivery source and preserves predecessor association", () => {
	const body = {
		title: "Final",
		delivery_type: "final",
		previous_delivery_id: 9,
		external_url: "https://example.test/file",
	};
	providerBookings.createDelivery(12, body);
	expect(providerWrite).toHaveBeenCalledWith("/api/provider/bookings/12/deliveries", "POST", body, undefined);
	providerBookings.delivery(12, 9);
	expect(request).toHaveBeenCalledWith("/api/provider/bookings/12/deliveries/9", { signal: undefined });
});
it("rejects foreign paths and downloads private files as octet-stream", async () => {
	const fetch = vi
		.fn()
		.mockResolvedValue(new Response("file", { headers: { "Content-Type": "application/octet-stream" } }));
	vi.stubGlobal("fetch", fetch);
	const item = { id: 9, file: { download_path: "/api/provider/bookings/13/deliveries/9/file" } };
	expect(() => providerBookings.downloadFile(12, item, "delivery")).toThrow("Invalid download path");
	item.file.download_path = "/api/provider/bookings/12/deliveries/9/file";
	expect(await (await providerBookings.downloadFile(12, item, "delivery")).text()).toBe("file");
	expect(fetch).toHaveBeenCalledOnce();
});
it("preserves list filters in CSV but omits paging and rejects HTML", async () => {
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(new Response("file", { headers: { "Content-Type": "text/csv; charset=UTF-8" } }))
		.mockResolvedValueOnce(new Response("<html>", { headers: { "Content-Type": "text/html" } }));
	vi.stubGlobal("fetch", fetch);
	const filters = {
		from: "2026-12-01",
		until: "2026-12-06",
		status: "pending",
		search: "BK%",
		sort: "starts_at",
		page: 2,
		per_page: 25,
	};
	await providerBookings.export(filters);
	expect(fetch.mock.calls[0][0]).toBe(
		"/api/provider/bookings/export?from=2026-12-01&until=2026-12-06&search=BK%25&status=pending&sort=starts_at&format=csv",
	);
	await expect(providerBookings.export(filters)).rejects.toThrow("unexpected format");
});
