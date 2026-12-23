import { useId, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import styles from "./favorites.module.css";

const limit = 1000;

export function FavoriteNote({ notes, onSave, busy, t, language }) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState("");
	const [saving, setSaving] = useState(false);
	const [failed, setFailed] = useState(false);
	const pending = useRef(false);
	const input = useRef(null);
	const id = useId();
	const length = Array.from(draft).length;
	const format = new Intl.NumberFormat(language);
	const title = t(notes ? "editNote" : "addNote");

	function changeOpen(next) {
		if (pending.current) return;
		if (next) {
			setDraft(notes ?? "");
			setFailed(false);
		}
		setOpen(next);
	}

	async function save(value) {
		if (busy || pending.current || Array.from(value ?? "").length > limit) return;
		pending.current = true;
		setSaving(true);
		setFailed(false);
		try {
			await onSave(value);
			setOpen(false);
		} catch {
			setFailed(true);
		} finally {
			pending.current = false;
			setSaving(false);
		}
	}

	return (
		<Dialog.Root
			open={open}
			onOpenChange={changeOpen}
		>
			<Dialog.Trigger
				className={styles.textButton}
				disabled={busy}
			>
				{title}
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Backdrop className={styles.noteBackdrop} />
				<Dialog.Popup
					initialFocus={input}
					className={styles.noteDialog}
				>
					<Dialog.Title>{title}</Dialog.Title>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							if (draft.trim()) void save(draft.trim());
						}}
					>
						<label htmlFor={id}>{t("note")}</label>
						<textarea
							ref={input}
							id={id}
							dir="auto"
							rows={4}
							value={draft}
							disabled={saving}
							aria-describedby={id + "-count"}
							onChange={(event) => setDraft(Array.from(event.target.value).slice(0, limit).join(""))}
						/>
						<p id={id + "-count"}>
							{t("noteCount", { used: format.format(length), maximum: format.format(limit) })}
						</p>
						{failed && <p role="alert">{t("noteError")}</p>}
						{saving && <p role="status">{t("saving")}</p>}
						<div className={styles.actions}>
							<CustomerButton
								variant="primary"
								type="submit"
								disabled={saving || !draft.trim()}
							>
								{t("saveNote")}
							</CustomerButton>
							<CustomerButton
								onClick={() => changeOpen(false)}
								disabled={saving}
							>
								{t("cancel")}
							</CustomerButton>
							{notes && (
								<button
									type="button"
									className={styles.textButton}
									disabled={saving}
									onClick={() => void save(null)}
								>
									{t("deleteNote")}
								</button>
							)}
						</div>
					</form>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
