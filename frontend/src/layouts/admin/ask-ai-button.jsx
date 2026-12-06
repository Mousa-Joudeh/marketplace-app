import { adminPages } from "@/config/admin-navigation";
import { AskAiLink } from "@/layouts/shared/shell-actions";

export function AskAiButton() {
	return <AskAiLink to={adminPages.aiInsights.path} />;
}
