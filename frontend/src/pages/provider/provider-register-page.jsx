import { Link, useNavigate } from "react-router";
import { IdentityField, IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { ApiError } from "@/services/api/client.js";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { providerPassword } from "@/features/provider/identity/schemas/provider-identity.schema.js";

export function Component() {
	const navigate = useNavigate();

	async function register(values) {
		const password = providerPassword.safeParse(values.password);
		if (!password.success) {
			throw new ApiError(422, "Check your password.", { password: [password.error.issues[0].message] });
		}
		if (values.password !== values.password_confirmation) {
			throw new ApiError(422, "Check your password.", { password_confirmation: ["Passwords must match."] });
		}
		await providerIdentity.register(values);
		navigate("/provider/sign-in", { replace: true });
	}

	return (
		<IdentityPanel
			title="Create a Provider account"
			description="Register as an individual or a business."
		>
			<IdentityForm
				label="Create account"
				onSubmit={register}
			>
				<IdentityField
					name="name"
					label="Your name"
					autoComplete="name"
					maxLength={255}
					required
				/>
				<IdentityField
					name="display_name"
					label="Business display name"
					maxLength={255}
					required
				/>
				<IdentityField
					name="city"
					label="City"
					autoComplete="address-level2"
					maxLength={120}
					required
				/>
				<IdentityField
					name="email"
					label="Email"
					type="email"
					autoComplete="email"
					maxLength={255}
					required
				/>
				<IdentityField
					name="provider_type"
					label="Provider type"
					options={[
						["individual", "Individual"],
						["business", "Business"],
					]}
				/>
				<IdentityField
					name="password"
					label="Password"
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
			<Link
				className="text-sm underline"
				to="/provider/sign-in"
			>
				Back to sign in
			</Link>
		</IdentityPanel>
	);
}
