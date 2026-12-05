import { Button } from "@/components/ui/button";
import { useSignOut } from "../hooks/use-admin-sign-out.js";

export function SharedSessionNotice({ from, recoveryLink = false }) {
	const { logout, busy, error } = useSignOut({ from });
	return (
		<div className="space-y-3">
			<p
				role="status"
				className="text-muted-foreground text-sm"
			>
				Sign out of your current account to continue.
				{recoveryLink && " Then reopen the password reset link from your email."}
			</p>
			{error && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{error}
				</p>
			)}
			<Button
				type="button"
				variant="outline"
				disabled={busy}
				onClick={logout}
			>
				{busy ? "Signing out…" : "Sign out"}
			</Button>
		</div>
	);
}
