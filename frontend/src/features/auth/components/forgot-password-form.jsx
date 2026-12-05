import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminAuthApi, mockMode } from "../api/admin-auth.api.js";
import { forgotPasswordSchema } from "../schemas/auth.schema.js";

export function ForgotPasswordForm() {
	const submitting = useRef(false);
	const [requested, setRequested] = useState(false);
	const form = useForm({
		resolver: zodResolver(forgotPasswordSchema),
		defaultValues: { email: "" },
	});
	const { errors, isSubmitting } = form.formState;

	async function submit(values) {
		try {
			await adminAuthApi.requestPasswordReset(values);
			setRequested(true);
		} catch (error) {
			if (error.status === 422 && error.errors?.email?.[0]) {
				form.setError(
					"email",
					{ message: error.errors.email[0] },
					{
						shouldFocus: true,
					},
				);
				return;
			}
			form.setError("root", {
				message: error.status === 429 ? error.message : "We couldn’t request a reset link. Please try again.",
			});
		}
	}

	async function handleSubmit(event) {
		event.preventDefault();
		if (mockMode || submitting.current || requested) return;
		submitting.current = true;
		try {
			await form.handleSubmit(submit)(event);
		} finally {
			submitting.current = false;
		}
	}

	return (
		<form
			noValidate
			className="flex flex-col gap-6"
			aria-busy={isSubmitting}
			onSubmit={handleSubmit}
		>
			{mockMode && <p className="text-muted-foreground text-sm">Password reset is unavailable in demo mode.</p>}
			<div className="flex flex-col gap-2">
				<Label htmlFor="forgot-password-email">Email</Label>
				<Input
					id="forgot-password-email"
					type="email"
					autoComplete="email"
					placeholder="Enter your email"
					required
					readOnly={mockMode || isSubmitting || requested}
					aria-invalid={Boolean(errors.email)}
					aria-describedby={errors.email ? "forgot-password-email-error" : undefined}
					{...form.register("email")}
				/>
				{errors.email && (
					<p
						id="forgot-password-email-error"
						className="text-destructive text-sm"
					>
						{errors.email.message}
					</p>
				)}
			</div>
			{errors.root && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{errors.root.message}
				</p>
			)}
			<Button
				type="submit"
				disabled={mockMode || isSubmitting || requested}
			>
				{isSubmitting ? "Requesting link…" : "Send reset link"}
			</Button>
			{requested && (
				<p
					role="status"
					className="text-muted-foreground text-sm"
				>
					If the email is registered, you’ll receive a password reset link.
				</p>
			)}
		</form>
	);
}
