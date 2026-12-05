import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth";
import { useRefreshAdminSession } from "@/features/auth/hooks/use-admin-session";
import { adminSettingsApi } from "../api/admin-settings.api";

export function ProfileSettings() {
	const { data: user } = useSession();
	const refresh = useRefreshAdminSession();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	if (!user) return null;

	const initials = user.name
		?.trim()
		.split(/s+/)
		.slice(0, 2)
		.map((part) => part[0])
		.join("")
		.toUpperCase();

	async function submit(event) {
		event.preventDefault();
		if (busy || !user.email) return;
		const field = new FormData(event.currentTarget).get("name").trim();
		if (!field) {
			setError("Enter your full name.");
			return;
		}
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await adminSettingsApi.updateName(field, user.email);
			setNotice("Name saved.");
			await refresh().catch(() => setNotice("Name saved. Refresh the page to update your account display."));
		} catch (failure) {
			setError(failure.errors?.name?.[0] || "Could not save your name. Try again.");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Card>
			<CardHeader className="border-b">
				<CardTitle>Profile details</CardTitle>
				<CardDescription>Your name and sign-in information.</CardDescription>
			</CardHeader>
			<CardContent className="flex flex-col gap-6">
				<div className="flex items-center gap-4">
					<Avatar className="size-14">
						{user.avatar_path && (
							<AvatarImage
								src={user.avatar_path}
								alt=""
							/>
						)}
						<AvatarFallback>{initials}</AvatarFallback>
					</Avatar>
					<div>
						<p className="font-semibold">{user.name}</p>
						{user.role === "admin" && <p className="text-muted-foreground text-sm">Administrator</p>}
					</div>
				</div>
				<form
					key={user.id}
					onSubmit={submit}
					className="flex flex-col gap-(--form-gap)"
				>
					<div className="grid gap-(--form-gap) lg:grid-cols-2">
						<div className="flex flex-col gap-2">
							<Label htmlFor="settings-name">Full name</Label>
							<Input
								id="settings-name"
								name="name"
								autoComplete="name"
								defaultValue={user.name}
								required
								maxLength={255}
								aria-invalid={Boolean(error)}
								aria-describedby={error ? "settings-name-error" : undefined}
							/>
							{error && (
								<p
									id="settings-name-error"
									role="alert"
									className="text-destructive text-sm"
								>
									{error}
								</p>
							)}
						</div>
						<div className="flex flex-col gap-2">
							<Label htmlFor="settings-email">Email</Label>
							<Input
								id="settings-email"
								type="email"
								value={user.email ?? ""}
								readOnly
								aria-describedby="settings-email-note"
							/>
							<p
								id="settings-email-note"
								className="text-muted-foreground text-sm"
							>
								{user.email ? "Used to sign in to your account." : "The account email is unavailable."}
							</p>
						</div>
					</div>
					<div>
						<Button
							type="submit"
							disabled={busy || !user.email}
						>
							{busy ? "Saving…" : "Save name"}
						</Button>
					</div>
					{notice && (
						<p
							role="status"
							className="text-sm"
						>
							{notice}
						</p>
					)}
				</form>
			</CardContent>
		</Card>
	);
}
