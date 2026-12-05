import { SharedSessionNotice } from "@/features/auth/components/shared-session-notice.jsx";
import { Link, Navigate, useLocation } from "react-router";
import { ADMIN_PROFILE_PATH, ADMIN_SIGN_IN_PATH } from "@/config/admin-routes";
import { ForgotPasswordForm, useSession } from "@/features/auth";
import { AuthLayout } from "@/layouts/auth/auth-layout";
import { buttonVariants } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";

export function ForgotPasswordPage() {
	const session = useSession();
	const { state } = useLocation();

	if (session.data && !session.error)
		return (
			<Navigate
				to={ADMIN_PROFILE_PATH}
				replace
			/>
		);

	return (
		<AuthLayout>
			<Link
				to={ADMIN_SIGN_IN_PATH}
				state={{ from: state?.from }}
				className={buttonVariants({ variant: "ghost", className: "w-fit" })}
			>
				<HugeiconsIcon icon={ArrowLeft02Icon} />
				Back
			</Link>
			<div className="flex flex-col gap-2">
				<h1
					id="sign-in-title"
					className="text-3xl font-bold tracking-tight sm:text-[2rem]"
				>
					Forgot your password?
				</h1>
				<p className="text-muted-foreground text-sm leading-6">
					Enter your account email to request a password reset link.
				</p>
			</div>
			{session.error?.status === 403 ? <SharedSessionNotice from={state?.from} /> : <ForgotPasswordForm />}
		</AuthLayout>
	);
}
