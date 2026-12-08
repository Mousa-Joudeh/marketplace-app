import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { IdentityField, IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { useProviderAuthNavigation } from "@/features/provider/identity/hooks/use-provider-session.js";

export function Component() {
	const { state } = useLocation();
	const [recovery, setRecovery] = useState(false);
	const { signedIn } = useProviderAuthNavigation();
	if (!state?.pending)
		return (
			<Navigate
				replace
				to="/provider/sign-in"
			/>
		);

	return (
		<IdentityPanel title="Two-factor authentication">
			<IdentityForm
				key={String(recovery)}
				label="Verify"
				onSubmit={async (values) => {
					await providerIdentity.mfa(values);
					await signedIn();
				}}
			>
				{recovery ? (
					<IdentityField
						name="recovery_code"
						label="Recovery code"
						maxLength={255}
						required
					/>
				) : (
					<IdentityField
						name="code"
						label="Authentication code"
						inputMode="numeric"
						autoComplete="one-time-code"
						pattern="[0-9]{6}"
						maxLength={6}
						required
					/>
				)}
			</IdentityForm>
			<Button
				variant="outline"
				onClick={() => setRecovery(!recovery)}
			>
				{recovery ? "Use authentication code" : "Use a recovery code"}
			</Button>
			<Link
				className="text-sm underline"
				to="/provider/sign-in"
			>
				Back to sign in
			</Link>
		</IdentityPanel>
	);
}
