import { i18n } from "../../lib/i18n/i18n.js";
import { useState, useRef } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { CustomerButton as Button } from "../../components/customer/customer-button.jsx";
import { request, postWithCsrf } from "../../services/api/client.js";
import { StripePayment, Receipt } from "./stripe-payment.jsx";
import styles from "./account.module.css";

import { BookingReview } from "./booking-review.jsx";
const root = "/api/customer/bookings";
function usePage(path) {
	return useQuery({
		queryKey: ["customer-bookings", path],
		queryFn: ({ signal }) => request(path, { signal }),
		retry: false,
		gcTime: 0,
		refetchOnWindowFocus: false,
	});
}
function Summary({ record, t }) {
	const date = (value) =>
		new Date(value).toLocaleString(i18n.language, {
			timeZone: "Asia/Amman",
			dateStyle: "medium",
			timeStyle: "short",
		});
	return (
		<>
			<h2>
				{record.provider?.display_name} · #{record.id}
			</h2>
			<p>
				{t(record.status === "expired" ? "expiredBooking" : record.status)} ·{" "}
				<bdi>
					{record.total_amount} {record.currency}
				</bdi>
			</p>
			<p>
				{date(record.starts_at)} – {date(record.ends_at)} (Asia/Amman)
			</p>
			{record.status === "pending" && record.payment_due_at && (
				<p>
					{t("due")} · {date(record.payment_due_at)} (Asia/Amman)
				</p>
			)}
		</>
	);
}
function Records({ path, kind, t, record, reload }) {
	const [page, setPage] = useState(1);
	const query = usePage(path + "?page=" + page);
	const data = query.data;
	const [busy, setBusy] = useState(false),
		[failed, setFailed] = useState(false);
	const key = useRef(null);
	async function write(url, body, form, method = "POST") {
		setBusy(true);
		setFailed(false);
		try {
			if (method === "PATCH") {
				await request("/sanctum/csrf-cookie");
				await request(url, { method });
			} else await postWithCsrf(url, body, true);
			form?.reset();
			if (form) key.current = null;
			await query.refetch();
			reload?.();
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className={styles.list}>
			{kind === "messages" && ["pending", "confirmed"].includes(record.status) && (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						const form = e.currentTarget;
						const body = form.elements.body.value.trim();
						const file = form.elements.attachment.files[0];
						if (!body && !file) return;
						const data = new FormData();
						if (body) data.set("body", body);
						if (file) data.set("attachment", file);
						data.set("client_message_id", (key.current ??= crypto.randomUUID()));
						write(path, data, form);
					}}
				>
					<label>
						{t("message")}
						<textarea
							name="body"
							maxLength={4000}
							disabled={busy}
							onChange={() => (key.current = null)}
						/>
					</label>
					<label>
						{t("file")}
						<input
							type="file"
							name="attachment"
							accept=".pdf,.jpeg,.jpg,.png"
							disabled={busy}
							onChange={() => (key.current = null)}
						/>
					</label>
					<Button
						type="submit"
						loading={busy}
					>
						{t("send")}
					</Button>
				</form>
			)}
			{failed && <p role="alert">{t("failure")}</p>}
			{query.isPending && <p role="status">{t("loading")}</p>}
			{query.isError ? <p role="alert">{t("failure")}</p> : data?.data.length === 0 && <p>{t("empty")}</p>}
			{!query.isError &&
				data?.data.map((row) => (
					<article key={row.id}>
						{kind === "bookings" && (
							<>
								<Summary
									record={row}
									t={t}
								/>
								<Button to={"/account/bookings/" + row.id}>{t("submit")}</Button>
							</>
						)}
						{kind === "items" && (
							<>
								<h2>{row.title_snapshot}</h2>
								<p>
									{row.quantity} × {row.unit_price} · {row.line_total_amount} {record.currency}
								</p>
							</>
						)}
						{kind === "payments" && (
							<>
								<p>
									{t(row.transaction_type)} · {row.amount} {row.currency} ·{" "}
									{t(row.status, { defaultValue: row.status })}
								</p>
								{row.method === "stripe" && (
									<Receipt
										path={path + "/" + row.id + "/stripe"}
										t={t}
									/>
								)}
							</>
						)}
						{kind === "messages" && (
							<>
								<strong>{t(row.direction)}</strong>
								<time>{new Date(row.created_at).toLocaleString(i18n.language)}</time>
								<p>{row.body}</p>
								{row.direction === "incoming" && !row.read_at && (
									<Button
										disabled={busy}
										onClick={() => write(path + "/" + row.id + "/read", undefined, null, "PATCH")}
									>
										{t("markRead")}
									</Button>
								)}
								{row.attachment && (
									<Button
										href={path + "/" + row.id + "/attachment"}
										download
									>
										{row.attachment.name}
									</Button>
								)}
							</>
						)}
						{kind === "deliveries" && (
							<>
								<h2>{row.title}</h2>
								{row.file && (
									<Button
										href={path + "/" + row.id + "/file"}
										download
									>
										{row.file.name}
									</Button>
								)}
								{row.external_url?.startsWith("https://") && (
									<Button
										href={row.external_url}
										rel="noreferrer"
										target="_blank"
									>
										{t("download")}
									</Button>
								)}
								{row.review_state ? (
									<p>{row.review_state}</p>
								) : (
									record.status === "confirmed" &&
									row.delivery_type === "final" &&
									["approved", "revision_requested"].map((decision) => (
										<Button
											key={decision}
											disabled={busy}
											onClick={() => {
												if (window.confirm(t("confirm")))
													write(path + "/" + row.id + "/review", { decision });
											}}
										>
											{t(decision)}
										</Button>
									))
								)}
							</>
						)}
					</article>
				))}
			<div className={styles.actions}>
				{page > 1 && <Button onClick={() => setPage(page - 1)}>{t("previous")}</Button>}
				<Button
					loading={query.isFetching}
					onClick={() => query.refetch()}
				>
					{t("refresh")}
				</Button>
				{page < (data?.meta ?? data)?.last_page && (
					<Button onClick={() => setPage(page + 1)}>{t("next")}</Button>
				)}
			</div>
		</div>
	);
}
function Detail({ path, t }) {
	const query = usePage(path);
	const [tab, setTab] = useState("payments"),
		[busy, setBusy] = useState(false),
		[error, setError] = useState(false);
	const row = query.data?.data;
	async function act(action) {
		if (!window.confirm(t("confirm"))) return;
		setBusy(true);
		setError(false);
		try {
			await postWithCsrf(path + "/" + action, {}, true);
		} catch {
			setError(true);
		} finally {
			await query.refetch();
			setBusy(false);
		}
	}
	if (query.isPending) return <p>{t("loading")}</p>;
	if (query.isError || !row) return <p role="alert">{t("failure")}</p>;
	const pending = row.status === "pending",
		confirmed = row.status === "confirmed",
		cancel = row.cancellation_request?.state === "pending";
	const actions = pending
		? ["withdraw"]
		: confirmed && !cancel
			? [Date.parse(row.starts_at) > Date.now() ? "cancellation-request" : "complete"]
			: [];
	return (
		<div className={styles.list}>
			<Summary
				record={row}
				t={t}
			/>
			{pending && <p>{t("notice")}</p>}
			{pending && Date.parse(row.payment_due_at) > Date.now() && (
				<StripePayment
					path={path}
					t={t}
					deadline={row.payment_due_at}
				/>
			)}
			{row.status === "completed" && (
				<BookingReview
					path={path + "/review"}
					t={t}
				/>
			)}
			{cancel && <p>{t("requested")}</p>}
			<div className={styles.actions}>
				<Button
					loading={query.isFetching}
					onClick={() => query.refetch()}
				>
					{t("refresh")}
				</Button>
				{actions.map((action) => (
					<Button
						key={action}
						disabled={busy}
						onClick={() => act(action)}
					>
						{t(action)}
					</Button>
				))}
			</div>
			{error && <p role="alert">{t("failure")}</p>}
			<div className={styles.actions}>
				{[
					"items",
					"payments",
					"messages",
					...(["confirmed", "completed", "cancelled"].includes(row.status) ? ["deliveries"] : []),
				].map((k) => (
					<Button
						key={k}
						aria-pressed={tab === k}
						variant={tab === k ? "primary" : "secondary"}
						onClick={() => setTab(k)}
					>
						{t(k)}
					</Button>
				))}
			</div>
			<Records
				key={tab}
				kind={tab}
				path={path + "/" + tab}
				record={row}
				t={t}
				reload={query.refetch}
			/>
		</div>
	);
}
export function Component() {
	const { booking } = useParams();
	const { t } = useTranslation(undefined, { keyPrefix: "customerRoute" });
	return (
		<section className={styles.shell}>
			<Button to={booking ? "/account/bookings" : "/account"}>{t(booking ? "bookings" : "account")}</Button>
			<h1>{t("bookings")}</h1>
			{!booking ? (
				<Records
					path={root}
					kind="bookings"
					t={t}
				/>
			) : /^[1-9]\d*$/.test(booking) ? (
				<Detail
					key={booking}
					path={root + "/" + booking}
					t={t}
				/>
			) : (
				<p role="alert">{t("failure")}</p>
			)}
		</section>
	);
}
