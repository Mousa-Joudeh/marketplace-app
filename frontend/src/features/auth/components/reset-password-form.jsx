import { useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminAuthApi, mockMode } from "../api/admin-auth.api.js";
import { resetPasswordSchema } from "../schemas/auth.schema.js";

const fields = [
	{ name: "password", label: "New password" },
	{ name: "password_confirmation", label: "Confirm new password" },
];

export function ResetPasswordForm({ token, email, onReset }) {
	const submitting = useRef(false);
	const form = useForm({
		resolver: zodResolver(resetPasswordSchema),
		defaultValues: { password: "", password_confirmation: "" },
	});
	const { errors, isSubmitting } = form.formState;

	async function submit(values) {
		try {
			await adminAuthApi.resetPassword({ token, email, ...values });
		} catch (error) {
			const invalidFields = fields.filter(({ name }) => error.errors?.[name]?.[0]);
			if (error.status === 422 && invalidFields.length) {
				for (const [index, { name }] of invalidFields.entries()) {
					form.setError(
						name,
						{ message: error.errors[name][0] },
						{
							shouldFocus: index === 0,
						},
					);
				}
				return;
			}
			let message = "We couldn’t reset your password. Please try again.";
			if (error.status === 422) {
				message = "This reset link is invalid or has expired. Request a new link.";
			} else if (error.status === 429) {
				message = error.message;
			}
			form.setError("root", { message });
			return;
		}
		form.reset();
		onReset();
	}

	async function handleSubmit(event) {
		event.preventDefault();
		if (mockMode || submitting.current) return;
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
				<Label htmlFor="reset-password-email">Email</Label>
				<Input
					id="reset-password-email"
					name="email"
					type="email"
					autoComplete="username"
					value={email}
					readOnly
				/>
			</div>
			{fields.map(({ name, label }) => {
				const id = "reset-" + name.replace("_", "-");
				return (
					<div
						key={name}
						className="flex flex-col gap-2"
					>
						<Label htmlFor={id}>{label}</Label>
						<Input
							id={id}
							type="password"
							autoComplete="new-password"
							required
							readOnly={mockMode || isSubmitting}
							aria-invalid={Boolean(errors[name])}
							aria-describedby={errors[name] ? id + "-error" : undefined}
							{...form.register(name)}
						/>
						{errors[name] && (
							<p
								id={id + "-error"}
								className="text-destructive text-sm"
							>
								{errors[name].message}
							</p>
						)}
					</div>
				);
			})}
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
				disabled={mockMode || isSubmitting}
			>
				{isSubmitting ? "Resetting password…" : "Reset password"}
			</Button>
		</form>
	);
}
