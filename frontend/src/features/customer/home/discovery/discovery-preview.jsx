import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { DiscoveryImage } from "./discovery-card.jsx";
import { listingPath } from "../../../../config/customer-catalog.js";
import { useTranslation } from "react-i18next";
import styles from "./discovery-listing.module.css";

export function DiscoveryDetails({ listing: item, fields, onPreview, labels }) {
	return (
		<div className={styles.details}>
			<div className={styles.detailsHeading}>
				<h4>{item.title}</h4>
				{item.category && <p>{item.category}</p>}
			</div>
			{fields.length > 0 && (
				<dl>
					{fields.map(([label, value]) => (
						<div key={label}>
							<dt>{label}</dt>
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
					onClick={(event) => onPreview(event, item)}
				>
					{labels.view}
				</CustomerButton>
			)}
		</div>
	);
}

function PreviewContent({ item, language, loadDetail, detailFields, labels }) {
	const [detail, setDetail] = useState(null);
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		const controller = new AbortController();
		loadDetail(item.slug, language, controller.signal).then(
			(value) => {
				if (!controller.signal.aborted) setDetail(value);
			},
			() => {
				if (!controller.signal.aborted) setFailed(true);
			},
		);
		return () => controller.abort();
	}, [item.slug, language, attempt, loadDetail]);
	const current = detail ?? item;
	return (
		<>
			<div className={styles.previewImage}>
				<DiscoveryImage
					key={current.image?.url}
					listing={current}
				/>
			</div>
			<DiscoveryDetails
				listing={current}
				fields={detailFields(current)}
				labels={labels}
			/>
			{current.description && <p className={styles.previewDescription}>{current.description}</p>}
			{!detail && !failed && (
				<p
					role="status"
					className={styles.previewDescription}
				>
					{labels.loading}
				</p>
			)}
			{failed && (
				<p
					role="status"
					className={styles.previewDescription}
				>
					{labels.error}{" "}
					<CustomerButton
						type="button"
						onClick={() => {
							setFailed(false);
							setAttempt((value) => value + 1);
						}}
					>
						{labels.retry}
					</CustomerButton>
				</p>
			)}
		</>
	);
}

export function DiscoveryPreview({ kind, preview, onClose, language, loadDetail, detailFields, labels }) {
	const { t } = useTranslation();
	const path = listingPath(kind, preview?.item.slug);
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
						<Dialog.Title>{labels.view}</Dialog.Title>
						<Dialog.Close
							ref={close}
							aria-label={labels.close}
						>
							×
						</Dialog.Close>
					</header>
					{preview && (
						<PreviewContent
							key={preview.item.slug}
							item={preview.item}
							language={language}
							loadDetail={loadDetail}
							detailFields={detailFields}
							labels={labels}
						/>
					)}
					{path && (
						<CustomerButton
							variant="primary"
							to={path}
						>
							{t("listing.open")}
						</CustomerButton>
					)}
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
