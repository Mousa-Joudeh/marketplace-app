import { ApiError, request } from "../../../../services/api/client.js";
import { providerPath, providerUpload, providerWrite } from "../../shared/provider-workspace.api.js";
import { bookingFileTypes, validBookingId, validBookingRange } from "../utils/provider-booking-model.js";

const root = "/api/provider/bookings";
const idPath = (id) => {
	if (!validBookingId(id)) throw new Error("Invalid booking identifier.");
	return String(id);
};
const booking = (id) => root + "/" + idPath(id);
const thread = (id) => booking(id) + "/messages";
const deliveries = (id) => booking(id) + "/deliveries";
const delivery = (id, version) => deliveries(id) + "/" + idPath(version);
const read = (path, filters, signal) => request(providerPath(path, filters ?? {}), { signal });

async function download(path, contentTypes, signal) {
	const response = await fetch(path, {
		signal,
		credentials: "same-origin",
		redirect: "error",
		cache: "no-store",
		headers: { Accept: "application/json, */*" },
	});
	if (!response.ok) throw new ApiError(response.status, "Download failed.");
	const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
	if (!contentTypes.includes(mime)) throw new Error("The download has an unexpected format.");
	return response.blob();
}
export function saveBookingDownload(blob, filename) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = String(filename)
		.replace(/[<>:"/\\|?*]/g, "_")
		.replace(/\p{Cc}/gu, "_")
		.slice(0, 255);
	document.body.append(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const providerBookings = {
	list: (filters, signal) => read(root, filters, signal),
	detail: (id, signal) => read(booking(id), null, signal),
	accept: (id) => providerWrite(booking(id) + "/accept", "POST"),
	reject: (id, reason) => providerWrite(booking(id) + "/reject", "POST", reason ? { reason } : {}),
	messages: (id, filters, signal) => read(thread(id), filters, signal),
	sendMessage: (id, body, signal) =>
		body.attachment
			? providerUpload(thread(id), body, { signal })
			: providerWrite(thread(id), "POST", body, signal),
	markRead: (id, message, signal) =>
		providerWrite(thread(id) + "/" + idPath(message) + "/read", "PATCH", undefined, signal),
	deliveries: (id, filters, signal) => read(deliveries(id), filters, signal),
	delivery: (id, version, signal) => read(delivery(id, version), null, signal),
	createDelivery: (id, body, signal) =>
		body.file
			? providerUpload(deliveries(id), body, { signal })
			: providerWrite(deliveries(id), "POST", body, signal),
	downloadFile(id, item, kind, signal) {
		if (!["message", "delivery"].includes(kind)) throw new Error("Invalid file kind.");
		const path =
			kind === "message" ? thread(id) + "/" + idPath(item.id) + "/attachment" : delivery(id, item.id) + "/file";
		const metadata = kind === "message" ? item.attachment : item.file;
		if (metadata?.download_path !== path) throw new Error("Invalid download path.");
		return download(path, ["application/octet-stream", ...bookingFileTypes], signal);
	},
	export(filters, signal) {
		const { from, until, search, status, sort } = filters;
		if (!validBookingRange(from, until)) throw new ApiError(422, "Choose a valid creation date range.");
		return download(
			providerPath(root + "/export", { from, until, search, status, sort, format: "csv" }),
			["text/csv"],
			signal,
		);
	},
};
