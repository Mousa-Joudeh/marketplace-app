import { Link, useLocation, useNavigate } from "react-router";
import { IdentityField, IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { useProviderAuthNavigation } from "@/features/provider/identity/hooks/use-provider-session.js";

export function Component() {
	const navigate = useNavigate();
	const { state } = useLocation();
	const { signedIn } = useProviderAuthNavigation();

	async function submit({ email, password, remember }) {
		const response = await providerIdentity.login({ email, password, remember: remember === "on" });
		if (response?.two_factor) {
			navigate("/provider/mfa", { replace: true, state: { pending: true } });
			return;
		}
		await signedIn();
	}

	return (
		<IdentityPanel title="Provider sign in">
			{state?.resetComplete && <p role="status">Password updated. Sign in with your new password.</p>}
			<IdentityForm
				label="Sign in"
				onSubmit={submit}
			>
				<IdentityField
					name="email"
					label="Email"
					type="email"
					autoComplete="username"
					maxLength={255}
					required
				/>
				<IdentityField
					name="password"
					label="Password"
					type="password"
					autoComplete="current-password"
					required
				/>
				<label className="flex items-center gap-2 text-sm">
					<input
						name="remember"
						type="checkbox"
					/>{" "}
					Remember me
				</label>
			</IdentityForm>
			<div className="flex flex-wrap gap-4 text-sm">
				<Link
					className="underline"
					to="/provider/forgot-password"
				>
					Forgot password?
				</Link>
				<Link
					className="underline"
					to="/provider/register"
				>
					Create a Provider account
				</Link>
			</div>
		</IdentityPanel>
	);
}
