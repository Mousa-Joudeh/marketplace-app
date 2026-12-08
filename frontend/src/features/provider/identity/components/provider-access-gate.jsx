import { Link, Navigate } from "react-router";
import { IdentityForm, IdentityPanel } from "@/layouts/provider/provider-auth-layout.jsx";
import { useProviderAuthNavigation, useProviderSession } from "../hooks/use-provider-session.js";

export function ProviderAccessGate({ children }) {
	const session = useProviderSession();
	const { signOut } = useProviderAuthNavigation();

	if (session.isPending) return <p role="status">Checking your session…</p>;
	if (session.error?.status === 401)
		return (
			<Navigate
				replace
				to="/provider/sign-in"
			/>
		);

	const blocked = session.error?.status === 403 || (session.isSuccess && session.data.role !== "provider");
	if (blocked) {
		return (
			<IdentityPanel
				title="Provider access unavailable"
				description="Sign in with an active Provider account to continue."
			>
				<IdentityForm
					label="Sign out"
					onSubmit={signOut}
				/>
			</IdentityPanel>
		);
	}
	if (session.isError) {
		return (
			<IdentityPanel title="Could not check your session">
				<IdentityForm
					label="Try again"
					onSubmit={() => session.refetch({ throwOnError: true })}
				/>
				<Link
					className="text-sm underline"
					to="/provider/sign-in"
				>
					Back to sign in
				</Link>
			</IdentityPanel>
		);
	}
	return children(session.data);
}
