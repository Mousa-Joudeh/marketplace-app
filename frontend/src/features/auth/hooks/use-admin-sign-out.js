import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { ADMIN_SIGN_IN_PATH } from "@/config/admin-routes";
import { useNotifications } from "@/store/notifications";
import { adminAuthApi } from "../api/admin-auth.api.js";

let signOutInFlight = false;

export function useSignOut(returnState) {
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function logout() {
		if (signOutInFlight) return;
		signOutInFlight = true;
		setBusy(true);
		setError("");
		try {
			await adminAuthApi.logout();
			await queryClient.cancelQueries();
			queryClient.clear();
			useNotifications.getState().clear();
			navigate(ADMIN_SIGN_IN_PATH, { replace: true, state: returnState });
		} catch (failure) {
			setError(failure.message);
		} finally {
			signOutInFlight = false;
			setBusy(false);
		}
	}

	return { logout, busy, error };
}
