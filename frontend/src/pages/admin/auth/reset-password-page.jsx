import { SharedSessionNotice } from "@/features/auth/components/shared-session-notice.jsx";
import { useEffect, useState } from "react";
import { readPasswordResetLink, clearPasswordResetLink } from "@/features/auth/password-reset-link.js";
import { Link, Navigate, useNavigate } from "react-router";
import { ADMIN_FORGOT_PASSWORD_PATH, ADMIN_PROFILE_PATH, ADMIN_SIGN_IN_PATH } from "@/config/admin-routes";
import { ResetPasswordForm, useSession } from "@/features/auth";
import { AuthLayout } from "@/layouts/auth/auth-layout";

export function ResetPasswordPage() {
	const session = useSession();
	const navigate = useNavigate();
	const [recovery, setRecovery] = useState(readPasswordResetLink);
	useEffect(() => {
		clearPasswordResetLink();
		const discard = () => setRecovery(null);
		window.addEventListener("pagehide", discard);
		return () => window.removeEventListener("pagehide", discard);
	}, []);

	if (session.data && !session.error)
		return (
			<Navigate
				to={ADMIN_PROFILE_PATH}
				replace
			/>
		);

	function onReset() {
		navigate(ADMIN_SIGN_IN_PATH, {
			replace: true,
			state: { passwordReset: true },
		});
	}

	return (
		<AuthLayout>
			<div className="flex flex-col gap-2">
				<h1
					id="sign-in-title"
					className="text-3xl font-bold tracking-tight sm:text-[2rem]"
				>
					Reset your password
				</h1>
				{recovery ? (
					<p className="text-muted-foreground text-sm leading-6">Choose a new password for your account.</p>
				) : (
					<p
						role="alert"
						className="text-destructive text-sm"
					>
						This reset link is incomplete. Request a new link to continue.
					</p>
				)}
			</div>
			{session.error?.status === 403 ? (
				<SharedSessionNotice recoveryLink={Boolean(recovery)} />
			) : (
				recovery && (
					<ResetPasswordForm
						token={recovery.token}
						email={recovery.email}
						onReset={onReset}
					/>
				)
			)}
			<Link
				to={ADMIN_FORGOT_PASSWORD_PATH}
				className="w-fit text-sm font-medium underline underline-offset-4"
			>
				Request a new link
			</Link>
		</AuthLayout>
	);
}
