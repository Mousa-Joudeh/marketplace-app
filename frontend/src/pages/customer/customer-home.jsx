import { createElement } from "react";
import { useTranslation } from "react-i18next";

export function Component() {
	const { t } = useTranslation();
	return createElement("h1", null, t("customerRoute.home"));
}
