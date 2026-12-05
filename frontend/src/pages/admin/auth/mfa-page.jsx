import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { ADMIN_SIGN_IN_PATH } from "@/config/admin-routes";
import { MfaChallengeForm, useAdminMfa, useSession } from "@/features/auth";
import { AuthLayout } from "@/layouts/auth/auth-layout";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";

export function MfaPage({ resolveReturnUrl }) {
	const [mode, setMode] = useState("code");
	const session = useSession();
	const verify = useAdminMfa();
	const navigate = useNavigate();
	const { state } = useLocation();
	const from = resolveReturnUrl(state?.from);
	const recovery = mode === "recovery";

	if (session.data && !session.error)
		return (
			<Navigate
				to={from}
				replace
			/>
		);
	if (state?.mfaPending !== true) {
		return (
			<Navigate
				to={ADMIN_SIGN_IN_PATH}
				state={{ from }}
				replace
			/>
		);
	}

	async function submitChallenge(values) {
		await verify(values);
		navigate(from, { replace: true });
	}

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
					Two-factor verification
				</h1>
				<p className="text-muted-foreground text-sm leading-6">
					{recovery
						? "Enter a recovery code to finish signing in."
						: "Enter your verification code to finish signing in."}
				</p>
			</div>
			<MfaChallengeForm
				key={mode}
				mode={mode}
				onSubmit={submitChallenge}
			/>
			<div className="flex flex-wrap gap-2">
				<Button
					variant="ghost"
					onClick={() => setMode(recovery ? "code" : "recovery")}
				>
					{recovery ? "Use verification code" : "Use recovery code"}
				</Button>
			</div>
		</AuthLayout>
	);
}
