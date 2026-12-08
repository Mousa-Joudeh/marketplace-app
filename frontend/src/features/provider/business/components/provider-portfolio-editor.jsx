import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { imageAccept, imageValidation } from "../../shared/provider-workspace.api.js";

export function ProviderPortfolioEditor({ item, onClose, onSave }) {
	const [type, setType] = useState(item?.media_type ?? "image");
	const [file, setFile] = useState(null);
	const [preview, setPreview] = useState(null);
	const request = useRef(null);
	useEffect(() => () => request.current?.abort(), []);
	useEffect(() => {
		if (!file || imageValidation(file)) return;
		const url = URL.createObjectURL(file);
		setPreview(url);
		return () => URL.revokeObjectURL(url);
	}, [file]);

	async function submit(values) {
		const payload = {
			title: values.title.trim(),
			description: values.description.trim() || null,
			sort_order: Number(values.sort_order),
			is_featured: values.is_featured === "on",
		};
		if (!item) payload.media_type = type;
		if (type === "image" && (file || !item)) {
			const error = imageValidation(file);
			if (error) throw Object.assign(new Error(error), { status: 422, errors: { image: [error] } });
			payload.image = file;
		}
		if (type === "video") {
			const url = values.video_url.trim();
			if (url !== item?.media_url) payload.video_url = url;
		}
		request.current = new AbortController();
		await onSave(payload, item?.id, request.current.signal);
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-auto">
				<DialogHeader>
					<DialogTitle>{item ? "Edit portfolio item" : "Add portfolio item"}</DialogTitle>
					<DialogDescription>Show customers your production work.</DialogDescription>
				</DialogHeader>
				<IdentityForm
					label={item ? "Save item" : "Add item"}
					onSubmit={submit}
				>
					<IdentityField
						name="title"
						label="Title"
						defaultValue={item?.title ?? ""}
						maxLength={255}
						required
					/>
					<div className="grid gap-2">
						<Label htmlFor="portfolio-description">Description</Label>
						<Textarea
							id="portfolio-description"
							name="description"
							defaultValue={item?.description ?? ""}
							maxLength={2000}
						/>
					</div>
					{!item && (
						<IdentityField
							name="media_type"
							label="Media type"
							value={type}
							onChange={(e) => {
								setFile(null);
								setType(e.target.value);
							}}
							options={[
								["image", "Image"],
								["video", "Video link"],
							]}
						/>
					)}
					{type === "image" ? (
						<>
							<IdentityField
								name="image"
								label={item ? "Replace image" : "Image"}
								type="file"
								accept={imageAccept}
								required={!item}
								onChange={(e) => setFile(e.target.files[0] ?? null)}
							/>
							<p className="text-muted-foreground text-xs">JPEG, PNG or WebP, up to 5 MiB.</p>
							{file && !imageValidation(file) && preview && (
								<img
									src={preview}
									alt="Selected image"
									className="max-h-40 w-fit rounded-md object-contain"
								/>
							)}
						</>
					) : (
						<IdentityField
							name="video_url"
							label="YouTube or Vimeo video URL"
							type="url"
							defaultValue={item?.media_url ?? ""}
							maxLength={512}
							required
						/>
					)}
					<IdentityField
						name="sort_order"
						label="Display order"
						type="number"
						min={0}
						max={10000}
						defaultValue={item?.sort_order ?? 0}
						required
					/>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							name="is_featured"
							defaultChecked={item?.is_featured}
						/>{" "}
						Featured
					</label>
				</IdentityForm>
			</DialogContent>
		</Dialog>
	);
}
