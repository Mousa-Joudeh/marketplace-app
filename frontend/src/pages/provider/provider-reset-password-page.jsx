import { useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { IdentityField, IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { clearProviderReset, readProviderReset } from "@/features/provider/identity/utils/provider-auth-links.js";

export function Component() {
	const navigate = useNavigate();
	const reset = readProviderReset();

	useEffect(() => {
		function clearOnExit() {
			if (window.location.pathname !== "/provider/reset-password") clearProviderReset();
		}
		return clearOnExit;
	}, []);

	return (
		<IdentityPanel title="Choose a new password">
			{reset ? (
				<IdentityForm
					label="Set password"
					onSubmit={async (values) => {
						await providerIdentity.reset({ ...values, ...reset });
						clearProviderReset();
						navigate("/provider/sign-in", { replace: true, state: { resetComplete: true } });
					}}
				>
					<IdentityField
						name="password"
						label="New password"
						type="password"
						autoComplete="new-password"
						minLength={8}
						maxLength={72}
						required
					/>
					<IdentityField
						name="password_confirmation"
						label="Confirm password"
						type="password"
						autoComplete="new-password"
						minLength={8}
						maxLength={72}
						required
					/>
				</IdentityForm>
			) : (
				<p>The password reset link is missing or invalid.</p>
			)}
			<Link
				className="text-sm underline"
				to="/provider/forgot-password"
			>
				Request a new link
			</Link>
		</IdentityPanel>
	);
}
