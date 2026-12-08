import { useCallback, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router";
import { PageHeading } from "@/components/layout/page-heading";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { ProviderAccessGate } from "@/features/provider/identity/components/provider-access-gate.jsx";
import { providerSecurity } from "@/features/provider/security/api/provider-security.api.js";
import { ProviderSessionsPanel } from "@/features/provider/security/components/provider-sessions-panel.jsx";
import { ProviderTwoFactorSettings } from "@/features/provider/security/components/provider-two-factor-settings.jsx";

function Security({ user, onDenied, onboarding = false }) {
	const [notice, setNotice] = useState("");
	const [revision, setRevision] = useState(0);

	async function changePassword(values) {
		setNotice("");
		if (values.password !== values.password_confirmation) {
			throw Object.assign(new Error(), {
				status: 422,
				errors: { password_confirmation: ["Passwords must match."] },
			});
		}
		try {
			await providerSecurity.changePassword(values);
		} catch (error) {
			if ([401, 403].includes(error.status)) onDenied(error.status);
			throw error;
		}
		setRevision((current) => current + 1);
		setNotice("Your password was changed.");
	}

	return (
		<div className="mx-auto grid max-w-screen-xl gap-6">
			{onboarding && (
				<Link
					className="text-sm underline"
					to="/provider/onboarding"
				>
					Back to application status
				</Link>
			)}
			<PageHeading
				title="Account Security"
				description="Manage your password, sign-in protection and active sessions."
			/>
			<div className="grid items-start gap-4 xl:grid-cols-2">
				<Card>
					<CardHeader>
						<CardTitle>
							<h2>Change password</h2>
						</CardTitle>
					</CardHeader>
					<CardContent>
						<IdentityForm
							key={revision}
							label="Change password"
							onSubmit={changePassword}
						>
							<IdentityField
								name="current_password"
								label="Current password"
								type="password"
								autoComplete="current-password"
								required
							/>
							<IdentityField
								name="password"
								label="New password"
								type="password"
								autoComplete="new-password"
								required
							/>
							<IdentityField
								name="password_confirmation"
								label="Confirm new password"
								type="password"
								autoComplete="new-password"
								required
							/>
						</IdentityForm>
						{notice && (
							<p
								role="status"
								className="text-sm"
							>
								{notice}
							</p>
						)}
					</CardContent>
				</Card>
				<ProviderTwoFactorSettings
					user={user}
					onDenied={onDenied}
				/>
			</div>
			<ProviderSessionsPanel
				user={user}
				onDenied={onDenied}
			/>
		</div>
	);
}

export function Component() {
	const context = useOutletContext();
	const navigate = useNavigate();
	const onDenied = useCallback(
		(status) => {
			navigate(status === 401 ? "/provider/sign-in" : "/provider/onboarding", { replace: true });
		},
		[navigate],
	);
	if (context?.user)
		return (
			<Security
				key={context.user.id}
				user={context.user}
				onDenied={context.onDenied}
			/>
		);
	return (
		<ProviderAccessGate>
			{(user) => (
				<Security
					key={user.id}
					user={user}
					onDenied={onDenied}
					onboarding
				/>
			)}
		</ProviderAccessGate>
	);
}
