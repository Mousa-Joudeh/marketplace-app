function csvCell(value) {
	const text = String(value ?? "");
	const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
	return '"' + safe.replaceAll('"', '""') + '"';
}

export function downloadCsv(name, headers, rows) {
	const content = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
	const url = URL.createObjectURL(new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = name + ".csv";
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
