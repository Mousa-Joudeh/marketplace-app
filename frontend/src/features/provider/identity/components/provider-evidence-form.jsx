import { useEffect, useState } from "react";
import { ApiError } from "@/services/api/client.js";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout.jsx";
import { providerIdentity } from "../api/provider-identity.api.js";
import { evidenceMaxBytes, evidenceTypes } from "../schemas/provider-identity.schema.js";

export const evidenceLabels = {
	identity: "Identity document",
	business_registration: "Business registration",
	business_authorization: "Business authorization",
};

export function ProviderEvidenceForm({ type, document, canUpload, canRemove, run }) {
	const [file, setFile] = useState(null);
	const [preview, setPreview] = useState(null);
	const label = evidenceLabels[type];
	const valid = file && evidenceTypes.includes(file.type) && file.size > 0 && file.size <= evidenceMaxBytes;

	useEffect(() => {
		if (!valid) return;
		const url = URL.createObjectURL(file);
		setPreview(url);
		return () => URL.revokeObjectURL(url);
	}, [file, valid]);

	return (
		<div className="flex flex-col gap-3 rounded-lg border p-4">
			<h3 className="font-medium">{label}</h3>
			<p className="text-muted-foreground text-sm">{document ? "Document received" : "Document required"}</p>
			{canUpload && (
				<IdentityForm
					label={document ? "Replace document" : "Upload document"}
					onSubmit={async ({ [type]: selected }) => {
						if (!valid || !selected?.size) {
							throw new ApiError(422, "Select a valid image.", {
								file: ["Choose a JPEG, PNG or WebP image up to 5 MiB."],
							});
						}
						await run(() => providerIdentity.upload(type, selected));
						setFile(null);
					}}
				>
					<IdentityField
						key={document?.uploaded_at ?? type}
						name={type}
						label={"Choose " + label.toLowerCase()}
						type="file"
						accept={evidenceTypes.join(",")}
						required
						onChange={(event) => setFile(event.target.files[0] ?? null)}
					/>
					{file && !valid && (
						<p
							role="alert"
							className="text-destructive text-sm"
						>
							Choose a JPEG, PNG or WebP image up to 5 MiB.
						</p>
					)}
					{valid && preview && (
						<img
							className="max-h-40 w-fit rounded-md border object-contain"
							src={preview}
							alt="Selected document preview"
						/>
					)}
				</IdentityForm>
			)}
			{document && canRemove && (
				<IdentityForm
					label="Remove document"
					onSubmit={() => {
						if (window.confirm("Remove the uploaded " + label.toLowerCase() + "?")) {
							return run(() => providerIdentity.remove(type));
						}
					}}
				/>
			)}
		</div>
	);
}
