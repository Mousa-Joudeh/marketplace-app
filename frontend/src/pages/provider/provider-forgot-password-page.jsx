import { useState } from "react";
import { Link } from "react-router";
import { IdentityField, IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";

export function Component() {
	const [submitted, setSubmitted] = useState(false);

	return (
		<IdentityPanel title="Reset your password">
			{submitted ? (
				<p role="status">If an account matches that email address, you will receive a reset link.</p>
			) : (
				<IdentityForm
					label="Request reset link"
					onSubmit={async (values) => {
						await providerIdentity.forgot(values);
						setSubmitted(true);
					}}
				>
					<IdentityField
						name="email"
						label="Email"
						type="email"
						autoComplete="email"
						maxLength={255}
						required
					/>
				</IdentityForm>
			)}
			<Link
				className="text-sm underline"
				to="/provider/sign-in"
			>
				Back to sign in
			</Link>
		</IdentityPanel>
	);
}
