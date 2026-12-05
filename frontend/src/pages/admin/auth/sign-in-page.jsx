import { SharedSessionNotice } from "@/features/auth/components/shared-session-notice.jsx";
import { Navigate, useLocation, useNavigate } from "react-router";
import { ADMIN_MFA_PATH } from "@/config/admin-routes";
import { CredentialsForm, mockMode, useAdminSignIn, useSession } from "@/features/auth";
import { AuthLayout } from "@/layouts/auth/auth-layout";

export function SignInPage({ resolveReturnUrl }) {
	const session = useSession();
	const signIn = useAdminSignIn();
	const navigate = useNavigate();
	const location = useLocation();
	const from = resolveReturnUrl(location.state?.from);
	async function submitCredentials(values) {
		let result;
		try {
			result = await signIn(values);
		} catch (error) {
			if (error.status === 403) await session.refetch();
			throw error;
		}
		if (result.two_factor) {
			navigate(ADMIN_MFA_PATH, {
				replace: true,
				state: { from, mfaPending: true },
			});
			return;
		}
		navigate(from, { replace: true });
	}

	if (session.data && !session.error)
		return (
			<Navigate
				to={from}
				replace
			/>
		);

	return (
		<AuthLayout>
			<div className="flex flex-col gap-2">
				<h1
					id="sign-in-title"
					className="text-3xl font-bold tracking-tight sm:text-[2rem]"
				>
					Sign in to continue
				</h1>
				<p className="text-muted-foreground text-sm leading-6">
					Use your administrator account to access your marketplace.
				</p>
			</div>
			{location.state?.denied && session.error?.status !== 403 && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					An active administrator account is required.
				</p>
			)}
			{location.state?.passwordReset && (
				<p
					role="status"
					className="text-muted-foreground text-sm"
				>
					Your password has been reset. Sign in with your new password.
				</p>
			)}
			{session.error?.status === 403 ? (
				<SharedSessionNotice from={from} />
			) : (
				<CredentialsForm
					onSubmit={submitCredentials}
					from={from}
				/>
			)}
			{mockMode && (
				<details className="text-muted-foreground text-sm">
					<summary className="w-fit cursor-pointer rounded-sm">Demo credentials</summary>
					<div className="mt-2 flex flex-col gap-1 break-words">
						<p>admin@example.test / demo-password</p>
						<p>2FA: admin-2fa@example.test / demo-password</p>
						<p>Code: 123456 · Recovery: demo-recovery</p>
					</div>
				</details>
			)}
		</AuthLayout>
	);
}
