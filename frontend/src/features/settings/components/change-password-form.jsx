import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminSettingsApi } from "../api/admin-settings.api";

const fields = [
	["current_password", "Current password", "current-password"],
	["password", "New password", "new-password"],
	["password_confirmation", "Confirm new password", "new-password"],
];

export function ChangePasswordForm() {
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState({});
	const [saved, setSaved] = useState(false);

	async function submit(event) {
		event.preventDefault();
		if (busy) return;
		const form = event.currentTarget;
		const body = Object.fromEntries(new FormData(form));
		setSaved(false);
		if (body.password !== body.password_confirmation) {
			setErrors({ password_confirmation: "Passwords must match." });
			return;
		}

		setErrors({});
		setBusy(true);
		try {
			await adminSettingsApi.changePassword(body);
			form.reset();
			setSaved(true);
		} catch (failure) {
			const validation = Object.fromEntries(
				fields.flatMap(([key]) => (failure.errors?.[key]?.[0] ? [[key, failure.errors[key][0]]] : [])),
			);
			setErrors(Object.keys(validation).length ? validation : { form: failure.message });
		} finally {
			setBusy(false);
		}
	}

	return (
		<Card>
			<CardHeader className="border-b">
				<CardTitle>Change password</CardTitle>
				<CardDescription>Choose a strong password you do not use elsewhere.</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					onSubmit={submit}
					className="flex max-w-xl flex-col gap-(--form-gap)"
				>
					{fields.map(([name, label, autoComplete]) => (
						<div
							key={name}
							className="flex flex-col gap-2"
						>
							<Label htmlFor={"settings-" + name}>{label}</Label>
							<Input
								id={"settings-" + name}
								name={name}
								type="password"
								autoComplete={autoComplete}
								required
								aria-invalid={Boolean(errors[name])}
								aria-describedby={errors[name] ? "settings-error-" + name : undefined}
							/>
							{errors[name] && (
								<p
									id={"settings-error-" + name}
									role="alert"
									className="text-destructive text-sm"
								>
									{errors[name]}
								</p>
							)}
						</div>
					))}
					{errors.form && (
						<p
							role="alert"
							className="text-destructive text-sm"
						>
							{errors.form}
						</p>
					)}
					{saved && (
						<p
							role="status"
							className="text-sm"
						>
							Password changed.
						</p>
					)}
					<div>
						<Button
							type="submit"
							disabled={busy}
						>
							{busy ? "Updating…" : "Update password"}
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
