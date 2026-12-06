import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { providerIdentity } from "../api/provider-identity.api.js";
import { clearProviderVerification, readProviderVerification } from "../utils/provider-auth-links.js";

export function useProviderSession() {
	const session = useQuery({
		queryKey: ["provider", "session"],
		queryFn: ({ signal }) => providerIdentity.user(signal),
		staleTime: 0,
		gcTime: 0,
		refetchOnMount: "always",
		retry: false,
	});
	return {
		...session,
		isPending: session.isPending || (!session.isFetchedAfterMount && !session.isError),
	};
}

export function useProviderAuthNavigation() {
	const queryClient = useQueryClient();
	const navigate = useNavigate();

	return {
		async signedIn() {
			await queryClient.cancelQueries();
			queryClient.clear();
			const user = await providerIdentity.user();
			if (user.role !== "provider") {
				navigate("/provider/onboarding", { replace: true });
				return;
			}
			navigate(readProviderVerification() ? "/provider/verify-email" : "/provider", { replace: true });
		},
		async signOut() {
			try {
				await providerIdentity.logout();
			} catch (error) {
				if (error.status !== 401) throw error;
			}
			await queryClient.cancelQueries();
			queryClient.clear();
			clearProviderVerification();
			navigate("/provider/sign-in", { replace: true });
		},
	};
}
