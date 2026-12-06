import { Link, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { ProviderAccessGate } from "@/features/provider/identity/components/provider-access-gate.jsx";
import {
	clearProviderVerification,
	readProviderVerification,
} from "@/features/provider/identity/utils/provider-auth-links.js";

export function Component() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const verification = readProviderVerification();

	async function verify() {
		await providerIdentity.verify(verification);
		clearProviderVerification();
		await queryClient.invalidateQueries({ queryKey: ["provider", "application"] });
		navigate("/provider/onboarding", { replace: true });
	}

	return (
		<ProviderAccessGate>
			{() => (
				<IdentityPanel title="Verify your email">
					{verification ? (
						<IdentityForm
							label="Verify email"
							onSubmit={verify}
						/>
					) : (
						<p>Open the verification link from your email, or request a new link from your application.</p>
					)}
					<Link
						className="text-sm underline"
						to="/provider/onboarding"
					>
						Go to application
					</Link>
				</IdentityPanel>
			)}
		</ProviderAccessGate>
	);
}
