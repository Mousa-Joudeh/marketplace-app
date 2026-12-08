import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerSecurity } from "../api/provider-security.api.js";
import { useProviderPasswordConfirmation } from "./provider-password-confirmation.jsx";

function QrImage({ svg }) {
	const [url, setUrl] = useState(null);
	useEffect(() => {
		const objectUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
		setUrl(objectUrl);
		return () => URL.revokeObjectURL(objectUrl);
	}, [svg]);
	return url ? (
		<img
			className="size-44 rounded-md bg-white p-2"
			src={url}
			alt="Authenticator setup QR code"
		/>
	) : null;
}

export function ProviderTwoFactorSettings({ user, onDenied }) {
	const enabled = Boolean(user.two_factor_confirmed_at);
	const client = useQueryClient();
	const { run, dialog, isConfirming } = useProviderPasswordConfirmation();
	const [setup, setSetup] = useState(null);
	const [secret, setSecret] = useState(null);
	const [codes, setCodes] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [confirm, setConfirm] = useState("");
	const controller = useRef(null);
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			controller.current?.abort();
		};
	}, []);

	function loseSecrets() {
		controller.current?.abort();
		setSetup(null);
		setSecret(null);
		setCodes(null);
	}

	function handleError(failure) {
		if (failure.name === "AbortError") return;
		if ([401, 403].includes(failure.status)) onDenied(failure.status);
		else setError(workspaceError(failure));
	}

	async function execute(action, form = false) {
		if (busy || isConfirming) return;
		setError("");
		setNotice("");
		await run(
			async () => {
				if (!mounted.current) return;
				setBusy(true);
				try {
					await action();
				} finally {
					if (mounted.current) setBusy(false);
				}
			},
			handleError,
			form
				? (failure) => {
						if ([401, 403].includes(failure.status)) handleError(failure);
						throw failure;
					}
				: handleError,
		);
	}

	async function refreshUser() {
		const latest = await providerIdentity.user();
		if (latest.id !== user.id) throw Object.assign(new Error(), { status: 401 });
		if (mounted.current) client.setQueryData(["provider", "session"], latest);
		return latest;
	}

	function read(action, save) {
		return async () => {
			controller.current?.abort();
			const pending = new AbortController();
			controller.current = pending;
			const result = await action(pending.signal);
			if (mounted.current && !pending.signal.aborted) save(result);
		};
	}
	const readSetup = read(providerSecurity.qr, (result) =>
		setSetup(result?.svg ? { svg: result.svg } : { svg: null }),
	);
	const readSecret = read(providerSecurity.setupKey, (result) => setSecret(result.secretKey));
	const readCodes = read(providerSecurity.recoveryCodes, (result) => setCodes(Array.isArray(result) ? result : []));

	async function change() {
		const action = confirm;
		setConfirm("");
		await execute(async () => {
			if (action === "disable") {
				await providerSecurity.disable();
				loseSecrets();
				setNotice("Two-factor authentication was disabled.");
				await refreshUser();
			} else {
				await providerSecurity.regenerateCodes();
				setCodes(null);
				setNotice("Recovery codes regenerated. Reveal the new codes when you are ready to store them.");
			}
		});
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Two-factor authentication</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<div>
					<Badge variant="outline">
						{enabled ? "Enabled" : setup?.svg ? "Awaiting confirmation" : "Unconfirmed"}
					</Badge>
				</div>
				{!enabled && setup == null && (
					<Button
						variant="outline"
						disabled={busy || isConfirming}
						onClick={() => execute(readSetup)}
					>
						Set up or continue enrollment
					</Button>
				)}
				{!enabled && setup && !setup.svg && (
					<Button
						disabled={busy || isConfirming}
						onClick={() =>
							execute(async () => {
								await providerSecurity.enable();
								setSetup(null);
								setNotice("Enrollment started. Open setup to get your authenticator QR code.");
							})
						}
					>
						Enable two-factor setup
					</Button>
				)}
				{!enabled && setup?.svg && (
					<>
						<p className="text-sm">
							Scan the QR code in your authenticator app, then enter the current code.
						</p>
						<QrImage svg={setup.svg} />
						<Button
							variant="outline"
							disabled={busy || isConfirming}
							onClick={() => (secret ? setSecret(null) : execute(readSecret))}
						>
							{secret ? "Hide manual key" : "Reveal manual key"}
						</Button>
						{secret && <code className="rounded-md border p-2 wrap-anywhere">{secret}</code>}
						<IdentityForm
							label="Confirm enrollment"
							onSubmit={({ code }) =>
								execute(async () => {
									await providerSecurity.confirmEnrollment(code);
									const latest = await refreshUser();
									if (!latest.two_factor_confirmed_at)
										throw new Error("Enrollment is not confirmed.");
									loseSecrets();
									setNotice("Two-factor authentication enabled.");
								}, true)
							}
						>
							<IdentityField
								name="code"
								label="Authenticator code"
								inputMode="numeric"
								pattern="[0-9]{6}"
								maxLength={6}
								autoComplete="one-time-code"
								required
							/>
						</IdentityForm>
					</>
				)}
				{enabled && (
					<div className="flex flex-wrap gap-2">
						<Button
							variant="outline"
							disabled={busy || isConfirming}
							onClick={() => (codes ? setCodes(null) : execute(readCodes))}
						>
							{codes ? "Hide recovery codes" : "Reveal recovery codes"}
						</Button>
						<Button
							variant="outline"
							disabled={busy || isConfirming}
							onClick={() => setConfirm("regenerate")}
						>
							Regenerate recovery codes
						</Button>
					</div>
				)}
				{codes && (
					<div className="rounded-lg border p-3">
						<p className="mb-2 text-sm font-medium">Store these single-use codes securely.</p>
						{codes.length ? (
							<ul className="grid gap-1 font-mono text-sm">
								{codes.map((code) => (
									<li key={code}>{code}</li>
								))}
							</ul>
						) : (
							<p className="text-sm">No recovery codes available.</p>
						)}
					</div>
				)}
				{(enabled || setup?.svg) && (
					<Button
						className="self-start"
						variant="outline"
						disabled={busy || isConfirming}
						onClick={() => setConfirm("disable")}
					>
						{enabled ? "Disable two-factor authentication" : "Cancel enrollment"}
					</Button>
				)}
				{setup && (
					<Button
						className="self-start"
						variant="ghost"
						onClick={loseSecrets}
					>
						Close setup
					</Button>
				)}
				{busy && (
					<p
						role="status"
						className="text-sm"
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
			{dialog}
			{confirm && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open) setConfirm("");
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>
							{confirm === "disable" ? "Remove two-factor setup?" : "Regenerate recovery codes?"}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{confirm === "disable"
								? "The current authenticator setup and recovery codes will be removed."
								: "The previous codes will stop working."}
						</AlertDialogDescription>
						<AlertDialogFooter>
							<AlertDialogCancel>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								onClick={change}
							>
								Confirm change
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</Card>
	);
}
