import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminSettingsApi } from "../api/admin-settings.api";

export function ConfirmPasswordDialog({ onCancel, onConfirmed }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function submit(event) {
		event.preventDefault();
		if (busy) return;
		const form = event.currentTarget;
		const password = new FormData(form).get("password");
		setBusy(true);
		setError("");
		try {
			await adminSettingsApi.confirmPassword(password);
		} catch (failure) {
			setError(failure.errors?.password?.[0] ?? failure.message);
			setBusy(false);
			return;
		}
		form.reset();
		onConfirmed();
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onCancel();
			}}
		>
			<DialogContent showCloseButton={false}>
				<div className="flex flex-col gap-2">
					<DialogTitle>Confirm your password</DialogTitle>
					<DialogDescription>Enter your current password to continue this security action.</DialogDescription>
				</div>
				<form
					onSubmit={submit}
					className="flex flex-col gap-4"
				>
					<div className="flex flex-col gap-2">
						<Label htmlFor="settings-confirm-password">Current password</Label>
						<Input
							id="settings-confirm-password"
							name="password"
							type="password"
							autoComplete="current-password"
							required
							aria-invalid={Boolean(error)}
							aria-describedby={error ? "settings-confirm-password-error" : undefined}
						/>
						{error && (
							<p
								id="settings-confirm-password-error"
								className="text-destructive"
								role="alert"
							>
								{error}
							</p>
						)}
					</div>
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={onCancel}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={busy}
						>
							{busy ? "Confirming…" : "Confirm password"}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}
