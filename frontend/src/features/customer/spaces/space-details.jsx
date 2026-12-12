import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { useTranslation } from "react-i18next";
import { loadSpace } from "./marketplace-spaces.js";
import { SpaceImage, spacePrice } from "./space-card.jsx";
import styles from "./space-card.module.css";

export function SpaceDetails({ space, onPreview }) {
	const { t, i18n } = useTranslation();
	const rate = (value) => (value === null ? null : spacePrice(value, i18n.resolvedLanguage));
	const fields = [
		["location", space.location],
		["hourly", rate(space.hourly)],
		["daily", rate(space.daily)],
		["capacity", space.capacity],
		["provider", space.provider],
		["amenities", space.amenities.join(" · ")],
	].filter(([, value]) => value !== null && value !== "" && value !== undefined);
	return (
		<div className={styles.details}>
			<div className={styles.detailsHeading}>
				<h4>{space.title}</h4>
				{space.category && <p>{space.category}</p>}
			</div>
			{fields.length > 0 && (
				<dl>
					{fields.map(([label, value]) => (
						<div key={label}>
							<dt>{t("spacesDiscovery." + label)}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			)}
			{onPreview && (
				<CustomerButton
					className={styles.view}
					type="button"
					data-gallery-action
					onClick={(event) => onPreview(event, space)}
				>
					{t("spacesDiscovery.viewSpace")}
				</CustomerButton>
			)}
		</div>
	);
}

function PreviewContent({ space }) {
	const { t, i18n } = useTranslation();
	const [detail, setDetail] = useState(null);
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const language = i18n.resolvedLanguage;
	useEffect(() => {
		const controller = new AbortController();
		loadSpace(space.slug, language, controller.signal).then(
			(value) => {
				if (!controller.signal.aborted) setDetail(value);
			},
			() => {
				if (!controller.signal.aborted) setFailed(true);
			},
		);
		return () => controller.abort();
	}, [space.slug, language, attempt]);
	const current = detail ?? space;
	return (
		<>
			<div className={styles.previewImage}>
				<SpaceImage
					key={current.image?.url}
					space={current}
				/>
			</div>
			<SpaceDetails space={current} />
			{current.description && <p className={styles.previewDescription}>{current.description}</p>}
			{!detail && !failed && (
				<p
					role="status"
					className={styles.previewDescription}
				>
					{t("spacesDiscovery.loading")}
				</p>
			)}
			{failed && (
				<p
					role="status"
					className={styles.previewDescription}
				>
					{t("spacesDiscovery.error")}{" "}
					<CustomerButton
						type="button"
						onClick={() => {
							setFailed(false);
							setAttempt((value) => value + 1);
						}}
					>
						{t("spacesDiscovery.retry")}
					</CustomerButton>
				</p>
			)}
		</>
	);
}

export function SpacePreview({ preview, onClose }) {
	const { t } = useTranslation();
	const close = useRef(null);
	const opener = useRef(null);
	useEffect(() => {
		if (preview) opener.current = preview.trigger;
	}, [preview]);
	return (
		<Dialog.Root
			open={Boolean(preview)}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<Dialog.Portal>
				<Dialog.Backdrop className={styles.backdrop} />
				<Dialog.Popup
					className={styles.preview}
					initialFocus={close}
					finalFocus={opener}
				>
					<header>
						<Dialog.Title>{t("spacesDiscovery.viewSpace")}</Dialog.Title>
						<Dialog.Close
							ref={close}
							aria-label={t("spacesDiscovery.close")}
						>
							×
						</Dialog.Close>
					</header>
					{preview && (
						<PreviewContent
							key={preview.space.slug}
							space={preview.space}
						/>
					)}
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
