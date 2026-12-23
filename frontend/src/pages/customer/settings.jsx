import { i18n } from "../../lib/i18n/i18n.js";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CustomerButton as Button } from "../../components/customer/customer-button.jsx";
import { request, postWithCsrf } from "../../services/api/client.js";
import styles from "./account.module.css";

const root = "/api/customer/";
const events = {
	"booking.confirmed": "accepted",
	"booking.rejected": "rejected",
	"delivery.created": "deliveryCreated",
	"booking.withdrawn": "withdrawn",
	"booking.cancellation_requested": "requested",
	"booking.cancelled": "cancelled",
	"booking.cancellation_rejected": "declined",
	"booking.completed": "completed",
};
function useAccount(path) {
	return useQuery({
		queryKey: ["account", path],
		queryFn: ({ signal }) => request(root + path, { signal }),
		retry: false,
		gcTime: 0,
	});
}
function Password({ t }) {
	return (
		<label>
			{t("current_password")}
			<input
				required
				type="password"
				name="current_password"
				autoComplete="current-password"
			/>
		</label>
	);
}
function Change({ t, submit, children, label, confirm = false }) {
	const [busy, setBusy] = useState(false),
		[notice, setNotice] = useState("");
	async function save(event) {
		event.preventDefault();
		if (busy || (confirm && !window.confirm(t("confirm")))) return;
		const form = event.currentTarget;
		const values = Object.fromEntries(new FormData(form));
		setBusy(true);
		setNotice("");
		try {
			await request("/sanctum/csrf-cookie");
			if (confirm) await postWithCsrf("/user/confirm-password", { password: values.current_password });
			await submit(values);
			form.querySelectorAll('input[type="password"],input[name="token"]').forEach((input) => (input.value = ""));
			setNotice(label === "changeEmail" ? "sent" : "saved");
		} catch (error) {
			setNotice(error.status === 422 ? "invalid" : "failure");
		} finally {
			setBusy(false);
		}
	}
	return (
		<form onSubmit={save}>
			{children}
			{confirm && <Password t={t} />}
			<Button
				type="submit"
				loading={busy}
			>
				{t(label)}
			</Button>
			{notice && <p role="status">{t(notice)}</p>}
		</form>
	);
}
function HistoryEntry({ id, t }) {
	const query = useAccount("ai/sessions/" + id);
	if (!query.data) return <p>{t(query.isError ? "failure" : "loading")}</p>;
	const row = query.data.data;
	return (
		<>
			<p>{row.result_text}</p>
			{row.status === "completed" && (
				<Change
					label="save"
					t={t}
					submit={async ({ rating, text }) => {
						await request(root + "ai/sessions/" + id + "/feedback", {
							method: "PATCH",
							body: { rating: Number(rating), text },
						});
						await query.refetch();
					}}
				>
					<label>
						{t("rating")}
						<input
							type="number"
							min="1"
							max="5"
							name="rating"
							required
							defaultValue={row.feedback?.rating}
						/>
					</label>
					<label>
						{t("feedback")}
						<textarea
							name="text"
							maxLength={1000}
							defaultValue={row.feedback?.text}
						/>
					</label>
				</Change>
			)}
		</>
	);
}
function Trial({ t }) {
	const query = useAccount("ai/trial");
	const trial = query.data?.data?.trial;
	return (
		<>
			{trial && (
				<p>
					{t("remaining")} · {trial.remaining} / {trial.limit}
				</p>
			)}
			<List
				kind="ai/sessions"
				t={t}
			/>
		</>
	);
}
function List({ kind, t }) {
	const [page, setPage] = useState(1);
	const [selected, setSelected] = useState(null);
	const query = useAccount(kind + "?page=" + page);
	const result = query.data;
	if (query.isError) return <p role="alert">{t("failure")}</p>;
	if (!result) return <p>{t("loading")}</p>;
	return (
		<div className={styles.list}>
			{!result.data.length && <p>{t("empty")}</p>}
			{result.data.map((item) =>
				kind === "ai/sessions" ? (
					<article key={item.id}>
						<Button
							aria-expanded={selected === item.id}
							onClick={() => setSelected(selected === item.id ? null : item.id)}
						>
							{item.title || new Date(item.created_at).toLocaleString(i18n.language)}
						</Button>
						{selected === item.id && (
							<HistoryEntry
								id={item.id}
								t={t}
							/>
						)}
					</article>
				) : kind === "activity" ? (
					<article key={item.id}>
						<Button to={"/account/bookings/" + item.booking_id}>
							{t(events[item.type] ?? "bookings") + " #" + item.booking_id}
						</Button>
						<time>{new Date(item.occurred_at).toLocaleString(i18n.language)}</time>
					</article>
				) : (
					<article key={item.reference}>
						<time>{new Date(item.last_active_at).toLocaleString(i18n.language)}</time>
						{item.is_current ? (
							t("current")
						) : (
							<Change
								label="revoke"
								confirm
								t={t}
								submit={async () => {
									if (!/^[A-Za-z0-9_-]{1,1024}$/.test(item.reference))
										throw new Error("Invalid reference");
									await request(root + "sessions/" + item.reference, { method: "DELETE" });
									await query.refetch();
								}}
							/>
						)}
					</article>
				),
			)}
			<div className={styles.actions}>
				{page > 1 && <Button onClick={() => setPage(page - 1)}>{t("previous")}</Button>}
				{page < (result.meta ?? result).last_page && (
					<Button onClick={() => setPage(page + 1)}>{t("next")}</Button>
				)}
			</div>
		</div>
	);
}
function Privacy({ t }) {
	const query = useAccount("privacy");
	if (query.isError) return <p role="alert">{t("failure")}</p>;
	if (!query.data) return <p>{t("loading")}</p>;
	return ["export", "deletion"].map((type) => {
		const state = query.data.data[type];
		const status = state?.status;
		const available = type === "export" && status === "approved" && Date.parse(state.expires_at) > Date.now();
		return (
			<section key={type}>
				<h2>{t(type)}</h2>
				{status && (
					<p>
						{status === "approved" && !available
							? t("expiredBooking")
							: t("privacy_" + status, { defaultValue: status })}
					</p>
				)}
				{status !== "pending" && !available && status !== "acknowledged" && (
					<Change
						t={t}
						label={type}
						confirm
						submit={async () => {
							await postWithCsrf(root + "privacy/" + type, {});
							await query.refetch();
						}}
					/>
				)}
				{available && (
					<Change
						label="download"
						confirm
						t={t}
						submit={async ({ section, page }) => {
							const result = await request(
								root + "privacy/export?" + new URLSearchParams({ section, page }),
							);
							const link = document.createElement("a");
							link.href = URL.createObjectURL(
								new Blob([JSON.stringify(result)], { type: "application/json" }),
							);
							link.download = "capture-" + section + "-" + page + ".json";
							link.click();
							setTimeout(() => URL.revokeObjectURL(link.href), 30000);
						}}
					>
						<label>
							{t("download")}
							<select name="section">
								{["account", "projects", "bookings"].map((k) => (
									<option
										key={k}
										value={k}
									>
										{t(k)}
									</option>
								))}
							</select>
						</label>
						<label>
							{t("page")}
							<input
								name="page"
								type="number"
								min="1"
								max="1000"
								defaultValue="1"
								required
							/>
						</label>
					</Change>
				)}
			</section>
		);
	});
}
export function Component() {
	const { t } = useTranslation(undefined, { keyPrefix: "customerRoute" });
	const query = useAccount("me");
	const user = query.data?.data;
	const [active, setActive] = useState("");
	async function update({ first_name, last_name, phone, city, marketing, booking_email }) {
		await request(root + "me", {
			method: "PATCH",
			body: {
				...(first_name || last_name ? { first_name, last_name } : {}),
				phone: phone || null,
				city: city || null,
				privacy_preferences: { marketing: !!marketing },
				notification_preferences: { booking_email: !!booking_email },
			},
		});
		await query.refetch();
	}
	return (
		<section className={styles.shell}>
			<div className={styles.panel}>
				<Button to="/account">{t("account")}</Button>
				<h1>{t("settings")}</h1>
				{query.isError ? (
					<p role="alert">{t("failure")}</p>
				) : !user ? (
					<p>{t("loading")}</p>
				) : (
					<>
						<Change
							t={t}
							submit={update}
							label="save"
						>
							{["first_name", "last_name", "phone", "city"].map((name) => (
								<label key={name}>
									{t(name)}
									<input
										name={name}
										defaultValue={user[name] ?? ""}
										maxLength={name === "phone" ? 30 : 100}
									/>
								</label>
							))}
							{["marketing", "booking_email"].map((name) => (
								<label key={name}>
									{t(name)}
									<input
										type="checkbox"
										name={name}
										defaultChecked={
											(name === "marketing"
												? user.privacy_preferences
												: user.notification_preferences)?.[name]
										}
									/>
								</label>
							))}
						</Change>
						<details>
							<summary>{t("changePassword")}</summary>
							<Change
								t={t}
								label="changePassword"
								submit={(body) => request("/user/password", { method: "PUT", body })}
							>
								<Password t={t} />
								{["password", "password_confirmation"].map((name) => (
									<label key={name}>
										{t(name)}
										<input
											required
											type="password"
											name={name}
											autoComplete="new-password"
										/>
									</label>
								))}
							</Change>
						</details>
						<details>
							<summary>{t("changeEmail")}</summary>
							<Change
								t={t}
								label="changeEmail"
								confirm
								submit={({ email }) => postWithCsrf(root + "account/email/change", { email })}
							>
								<label>
									{t("email")}
									<input
										name="email"
										type="email"
										maxLength={255}
										required
									/>
								</label>
							</Change>
							<Change
								t={t}
								label="save"
								confirm
								submit={async ({ token }) => {
									await postWithCsrf(root + "account/email/confirm", { token });
									await query.refetch();
								}}
							>
								<label>
									{t("token")}
									<input
										required
										autoComplete="off"
										name="token"
										pattern="[a-f0-9]{64}"
									/>
								</label>
							</Change>
						</details>
						{["activity", "sessions", "privacy", "aiHistory"].map((kind) => (
							<details
								key={kind}
								open={kind === active}
								onToggle={(event) => {
									if (event.currentTarget.open) setActive(kind);
									else setActive((previous) => (previous === kind ? "" : previous));
								}}
							>
								<summary>{t(kind)}</summary>
								{active === kind &&
									(kind === "aiHistory" ? (
										<Trial t={t} />
									) : kind === "privacy" ? (
										<Privacy t={t} />
									) : (
										<List
											kind={kind}
											t={t}
										/>
									))}
							</details>
						))}
					</>
				)}
			</div>
		</section>
	);
}
