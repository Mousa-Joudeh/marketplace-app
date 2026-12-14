import { Dialog } from "@base-ui/react/dialog";
import { useState } from "react";
import { Link } from "react-router";
import { X } from "lucide-react";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import styles from "./provider-profile.module.css";

export function WorkViewer({ item, trigger, t, onClose }) {
	const [open, setOpen] = useState(true);
	const [failed, setFailed] = useState(false);
	const [rect] = useState(() => trigger.getBoundingClientRect());
	const origin = {
		"--x": rect.left + "px",
		"--y": rect.top + "px",
		"--sx": rect.width / window.innerWidth,
		"--sy": rect.height / window.innerHeight,
	};
	return (
		<Dialog.Root
			open={open}
			onOpenChange={setOpen}
			onOpenChangeComplete={(shown) => {
				if (!shown) onClose();
			}}
		>
			<Dialog.Portal>
				<Dialog.Backdrop className={styles.shade} />
				<Dialog.Popup
					finalFocus={trigger}
					className={styles.viewer}
					style={origin}
				>
					<Dialog.Close aria-label={t("customerCatalog.close")}>
						<X />
					</Dialog.Close>
					{item.media_type === "video" ? (
						<CustomerButton
							href={item.media_url}
							target="_blank"
							rel="noopener noreferrer"
						>
							{t("canvas.watch")}
						</CustomerButton>
					) : failed ? (
						<p>{t("canvas.unavailable")}</p>
					) : (
						<img
							src={item.media_url}
							alt={item.title}
							onError={() => setFailed(true)}
						/>
					)}
					<div>
						<Dialog.Title dir="auto">{item.title || t("canvas.work")}</Dialog.Title>
						{item.description && <Dialog.Description dir="auto">{item.description}</Dialog.Description>}
						{item.links.map(({ type, path }) => (
							<Link
								key={path}
								to={path}
							>
								{t("customerSearch.categories." + type)} ↗
							</Link>
						))}
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
