import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mockMode, useSession } from "@/features/auth";
import { useRefreshAdminSession } from "@/features/auth/hooks/use-admin-session";
import { ChangePasswordForm } from "./change-password-form";
import { adminSettingsApi } from "../api/admin-settings.api";
import { ConfirmPasswordDialog } from "./confirm-password-dialog";

const statusLabels = {
	disabled: "Disabled",
	pending_confirmation: "Pending confirmation",
	enabled: "Enabled",
};

function TwoFactorSettings() {
	const { data: user } = useSession();
	const refresh = useRefreshAdminSession();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [setup, setSetup] = useState(null);
	const [codes, setCodes] = useState(null);
	const [pending, setPending] = useState(null);
	const [confirmAction, setConfirmAction] = useState(null);
	const read = useRef(null);
	const codeInput = useRef(null);
	const status = user?.two_factor_status;
	useEffect(() => () => read.current?.abort(), []);

	async function run(action) {
		setBusy(true);
		setError("");
		setNotice("");
		let next = action;
		try {
			switch (action) {
				case "enable":
					await adminSettingsApi.enable();
					await refresh();
					setNotice("Enrollment started. Continue setup to finish.");
					break;
				case "disable":
					await adminSettingsApi.disable();
					setSetup(null);
					setCodes(null);
					await refresh();
					setNotice("Two-factor authentication is disabled.");
					break;
				case "setup":
					read.current = new AbortController();
					setSetup(await adminSettingsApi.setup(read.current.signal));
					break;
				case "enroll":
					await adminSettingsApi.confirmEnrollment(codeInput.current?.value.trim());
					setSetup(null);
					await refresh();
					setNotice("Two-factor authentication is enabled.");
					break;
				case "regenerate":
					await adminSettingsApi.regenerateCodes();
					setCodes(null);
					next = "codes";
					setNotice("Recovery codes regenerated.");
					// Read the new codes separately so a retry never regenerates them twice.
					read.current = new AbortController();
					setCodes(await adminSettingsApi.recoveryCodes(read.current.signal));
					break;
				case "codes":
					read.current = new AbortController();
					setCodes(await adminSettingsApi.recoveryCodes(read.current.signal));
					break;
			}
		} catch (failure) {
			if (failure.status === 423) {
				if (next === "enroll" && codeInput.current) codeInput.current.value = "";
				setPending(next);
			} else if (failure.name !== "AbortError") {
				setError(failure.errors?.code?.[0] ?? failure.message);
			}
		} finally {
			setBusy(false);
		}
	}

	return (
		<Card>
			<CardHeader className="border-b">
				<CardTitle>Two-factor authentication</CardTitle>
				<CardDescription>Use an authenticator app to protect your account.</CardDescription>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<p className="text-sm font-medium">Status: {statusLabels[status] ?? "Unavailable"}</p>
				{status === "disabled" && (
					<div>
						<Button
							disabled={busy}
							onClick={() => run("enable")}
						>
							Enable two-factor authentication
						</Button>
					</div>
				)}
				{status === "pending_confirmation" && (
					<>
						<div className="flex flex-wrap gap-2">
							{!setup && (
								<Button
									disabled={busy}
									onClick={() => run("setup")}
								>
									Continue setup
								</Button>
							)}
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => run("disable")}
							>
								Cancel enrollment
							</Button>
						</div>
						{setup && (
							<div className="flex flex-col gap-4">
								<p className="text-muted-foreground text-sm">
									Scan the QR code or enter the setup key in your authenticator app.
								</p>
								{setup.svg && (
									<img
										className="size-44 rounded-md bg-white p-2"
										alt="Scan with your authenticator app"
										src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(setup.svg)}
									/>
								)}
								<div className="flex flex-col gap-1">
									<p className="text-sm font-medium">Manual setup key</p>
									<code className="text-sm break-all">{setup.secretKey}</code>
								</div>
								<form
									className="flex max-w-xs flex-col gap-3"
									onSubmit={(event) => {
										event.preventDefault();
										if (!busy) void run("enroll");
									}}
								>
									<Label htmlFor="settings-totp">Authenticator code</Label>
									<Input
										id="settings-totp"
										ref={codeInput}
										inputMode="numeric"
										autoComplete="one-time-code"
										pattern="[0-9]{6}"
										maxLength={6}
										required
									/>
									<div className="flex flex-wrap gap-2">
										<Button
											type="submit"
											disabled={busy}
										>
											Confirm enrollment
										</Button>
										<Button
											type="button"
											variant="outline"
											disabled={busy}
											onClick={() => setSetup(null)}
										>
											Hide setup key
										</Button>
									</div>
								</form>
							</div>
						)}
					</>
				)}
				{status === "enabled" && (
					<>
						<div className="flex flex-wrap gap-2">
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => (codes ? setCodes(null) : run("codes"))}
							>
								{codes ? "Hide recovery codes" : "View recovery codes"}
							</Button>
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => setConfirmAction("regenerate")}
							>
								Regenerate recovery codes
							</Button>
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => setConfirmAction("disable")}
							>
								Disable two-factor authentication
							</Button>
						</div>
						{codes && (
							<div className="rounded-md border p-4">
								<p className="text-muted-foreground mb-3 text-sm">
									Keep these single-use codes somewhere safe.
								</p>
								{codes.length ? (
									<ul className="grid gap-2 sm:grid-cols-2">
										{codes.map((code, index) => (
											<li key={index}>
												<code className="text-sm break-all">{code}</code>
											</li>
										))}
									</ul>
								) : (
									<p className="text-sm">No recovery codes are available.</p>
								)}
							</div>
						)}
					</>
				)}
				{confirmAction && (
					<div
						role="group"
						aria-label="Confirm security change"
						className="flex flex-col gap-3 rounded-md border p-4"
					>
						<p className="text-sm">
							{confirmAction === "disable"
								? "Disable two-factor authentication for this account?"
								: "Replace your recovery codes? Previous codes will stop working."}
						</p>
						<div className="flex flex-wrap gap-2">
							<Button
								variant="destructive"
								onClick={() => {
									setConfirmAction(null);
									void run(confirmAction);
								}}
							>
								Confirm
							</Button>
							<Button
								variant="outline"
								onClick={() => setConfirmAction(null)}
							>
								Cancel
							</Button>
						</div>
					</div>
				)}
				{busy && (
					<p
						role="status"
						className="text-muted-foreground text-sm"
					>
						Working…
					</p>
				)}
				{notice && (
					<p
						role="status"
						className="text-sm"
					>
						{notice}
					</p>
				)}
				{error && (
					<p
						role="alert"
						className="text-destructive text-sm"
					>
						{error}
					</p>
				)}
			</CardContent>
			{pending && (
				<ConfirmPasswordDialog
					onCancel={() => setPending(null)}
					onConfirmed={() => {
						setPending(null);
						if (pending === "enroll") {
							setNotice("Password confirmed. Enter a current authenticator code to finish enrollment.");
							codeInput.current?.focus();
						} else {
							void run(pending);
						}
					}}
				/>
			)}
		</Card>
	);
}

export function SecuritySettings() {
	const { data: user } = useSession();
	if (mockMode) return <p role="status">Account security changes are unavailable in demo mode.</p>;
	if (!user) return null;
	return (
		<div
			key={user.id}
			className="flex flex-col gap-5"
		>
			<ChangePasswordForm />
			<TwoFactorSettings />
		</div>
	);
}
