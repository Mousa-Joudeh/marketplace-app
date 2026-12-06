import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { providerSecurity } from "../api/provider-security.api.js";

export function useProviderPasswordConfirmation() {
	const [pending, setPending] = useState(null);
	async function run(action, onError, onInitialError = onError) {
		try {
			await action();
		} catch (error) {
			if (error.status === 423) setPending({ action, onError });
			else onInitialError(error);
		}
	}
	const dialog = pending && (
		<ProviderPasswordConfirmation
			onClose={() => setPending(null)}
			onDenied={(error) => {
				setPending(null);
				pending.onError(error);
			}}
			onConfirmed={async () => {
				const { action, onError } = pending;
				setPending(null);
				try {
					await action();
				} catch (error) {
					onError(error);
				}
			}}
		/>
	);
	return { run, dialog, isConfirming: pending !== null };
}

function ProviderPasswordConfirmation({ onClose, onConfirmed, onDenied }) {
	const controller = useRef(null);
	useEffect(() => () => controller.current?.abort(), []);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Confirm your password</DialogTitle>
					<DialogDescription>
						Confirm your current password for this account security action.
					</DialogDescription>
				</DialogHeader>
				<IdentityForm
					label="Confirm password"
					onSubmit={async ({ security_confirmation_password: password }) => {
						controller.current = new AbortController();
						try {
							await providerSecurity.confirmPassword(password, controller.current.signal);
						} catch (error) {
							if (controller.current.signal.aborted) return;
							if (error.status === 401 || error.status === 403) {
								onDenied(error);
								return;
							}
							throw error;
						}
						if (!controller.current.signal.aborted) await onConfirmed();
					}}
				>
					<IdentityField
						name="security_confirmation_password"
						label="Current password"
						type="password"
						autoComplete="current-password"
						required
					/>
				</IdentityForm>
				<Button
					variant="outline"
					onClick={onClose}
				>
					Cancel
				</Button>
			</DialogContent>
		</Dialog>
	);
}
