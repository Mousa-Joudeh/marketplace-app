import { takeVerificationPath } from "../../features/auth/customer-reset-link.js";
async function enterAccount() {
	if (new URLSearchParams(window.location.search).get("resume") === "email-verification") {
		try {
			await request(takeVerificationPath());
		} catch {
			window.location.replace("/account?verification=failed");
			return;
		}
	}
	window.location.replace("/account");
}
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerButton as Button } from "../../components/customer/customer-button.jsx";
import { postWithCsrf, request } from "../../services/api/client.js";
import { readCustomerRecovery, clearCustomerRecovery } from "../../features/auth/customer-reset-link.js";
import styles from "./account.module.css";

const paths = {
	login: "/login",
	signup: "/register",
	forgot: "/forgot-password",
	reset: "/reset-password",
	code: "/two-factor-challenge",
	recovery_code: "/two-factor-challenge",
};
const fields = {
	login: ["email", "password"],
	signup: ["name", "email", "password", "password_confirmation"],
	forgot: ["email"],
	reset: ["password", "password_confirmation"],
	code: ["code"],
	recovery_code: ["recovery_code"],
};
function Auth({ initial }) {
	const { t } = useTranslation(undefined, { keyPrefix: "customerRoute" });
	const [mode, setMode] = useState(initial),
		[busy, setBusy] = useState(false),
		[notice, setNotice] = useState("");
	const missing = mode === "reset" && !readCustomerRecovery();
	function change(next, message = "") {
		setNotice(message);
		setMode(next);
	}
	async function submit(event) {
		event.preventDefault();
		if (busy) return;
		const values = Object.fromEntries(new FormData(event.currentTarget));
		setBusy(true);
		setNotice("");
		try {
			if (mode === "reset") Object.assign(values, readCustomerRecovery());
			const result = await postWithCsrf(paths[mode], values, true);
			if (mode === "forgot") change("login", "sent");
			else if (mode === "reset") {
				clearCustomerRecovery();
				change("login", "updated");
			} else if (result?.two_factor) change("code");
			else void enterAccount();
		} catch (error) {
			setNotice(error.status === 422 ? "invalid" : "sessionUnavailable");
		} finally {
			setBusy(false);
		}
	}
	const options =
		mode === "login"
			? ["signup", "forgot"]
			: mode === "code"
				? ["recovery_code", "login"]
				: mode === "recovery_code"
					? ["code", "login"]
					: ["login"];
	return (
		<section className={styles.shell}>
			<div className={styles.panel}>
				<a href="/">Capture</a>
				<h1>{t(mode)}</h1>
				{missing ? (
					<>
						<p>{t("expired")}</p>
						<Button onClick={() => change("forgot")}>{t("forgot")}</Button>
					</>
				) : (
					<form
						key={mode}
						onSubmit={submit}
					>
						{fields[mode].map((name) => (
							<label key={name}>
								{t(name)}
								<input
									name={name}
									type={
										name.startsWith("password") ? "password" : name === "email" ? "email" : "text"
									}
									required
									maxLength={255}
									autoComplete={
										name.startsWith("password")
											? mode === "login"
												? "current-password"
												: "new-password"
											: name.endsWith("code")
												? "one-time-code"
												: name
									}
								/>
							</label>
						))}
						<Button
							variant="primary"
							type="submit"
							loading={busy}
						>
							{t("submit")}
						</Button>
					</form>
				)}
				{notice && <p role="status">{t(notice)}</p>}
				<div className={styles.actions}>
					{options.map((key) => (
						<Button
							key={key}
							disabled={busy}
							onClick={() => change(key)}
						>
							{t(key)}
						</Button>
					))}
				</div>
			</div>
		</section>
	);
}
export function CustomerLoginEntry() {
	const [params] = useSearchParams();
	useEffect(() => {
		const controller = new AbortController();
		request("/api/user", { signal: controller.signal })
			.then((user) => {
				if (!controller.signal.aborted && user?.role === "customer" && user.status === "active")
					void enterAccount();
			})
			.catch(() => {});
		return () => controller.abort();
	}, []);
	return <Auth initial={params.get("signup") === "1" ? "signup" : "login"} />;
}
export function CustomerResetEntry() {
	return <Auth initial="reset" />;
}

export function CustomerAccountEntry() {
	const [params] = useSearchParams();
	const { t } = useTranslation(undefined, { keyPrefix: "customerRoute" });
	const [user, setUser] = useState(null),
		[notice, setNotice] = useState(""),
		[busy, setBusy] = useState(false);
	useEffect(() => {
		const controller = new AbortController();
		request("/api/customer/me", { signal: controller.signal })
			.then((result) => setUser(result.data))
			.catch(() => {
				if (!controller.signal.aborted) setNotice("sessionUnavailable");
			});
		return () => controller.abort();
	}, []);
	async function action(logout) {
		setBusy(true);
		try {
			await postWithCsrf(logout ? "/logout" : "/api/customer/email/verification-notification", {}, true);
			if (logout) window.location.replace("/");
			else setNotice("sent");
		} catch {
			setNotice("sessionUnavailable");
		} finally {
			setBusy(false);
		}
	}
	return (
		<section className={styles.shell}>
			<div className={styles.panel}>
				<a href="/">Capture</a>
				<h1>{t("account")}</h1>
				{params.get("verification") === "failed" && <p role="alert">{t("verificationFailed")}</p>}
				{user && (
					<>
						<strong>{user.name}</strong>
						<p>{user.email}</p>
						{!user.email_verified_at && (
							<Button
								disabled={busy}
								onClick={() => action(false)}
							>
								{t("verify")}
							</Button>
						)}
					</>
				)}
				{notice && <p role="status">{t(notice)}</p>}
				<Button
					variant="primary"
					to="/account/bookings"
				>
					{t("bookings")}
				</Button>
				<Button to="/account/projects">{t("projects")}</Button>
				<Button to="/account/settings">{t("settings")}</Button>
				<Button to="/favorites">{t("customerSaved.nav", { keyPrefix: "" })}</Button>
				<Button
					disabled={busy}
					onClick={() => action(true)}
				>
					{t("logout")}
				</Button>
			</div>
		</section>
	);
}
