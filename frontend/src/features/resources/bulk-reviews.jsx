import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { records } from "@/services/api/resources";
import { useNotifications } from "@/store/notifications";

export function BulkReviews({ rows, onDone }) {
    const client = useQueryClient();
    const notify = useNotifications((state) => state.add);
    const [target, setTarget] = useState("");
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [results, setResults] = useState([]);
    const candidates = rows.filter((row) => row.status !== target);
    function open(status) {
        setReason("");
        setResults([]);
        setTarget(status);
    }
    async function submit(event) {
        event.preventDefault();
        if (busy || !reason.trim()) return;
        setBusy(true);
        const outcomes = [];
        for (const row of candidates) {
            try {
                await records.write(
                    "reviews",
                    row.id,
                    "PATCH",
                    { status: target, reason: reason.trim() },
                    "status",
                );
                outcomes.push({ id: row.id, title: row.title, message: "Updated", success: true });
            } catch (error) {
                outcomes.push({
                    id: row.id,
                    title: row.title,
                    message: error.message,
                    success: false,
                });
            }
        }
        setResults(outcomes);
        const updated = outcomes.filter((row) => row.success).length;
        notify(
            "Review moderation finished",
            updated + " updated · " + (outcomes.length - updated) + " failed",
        );
        await Promise.all(
            ["records", "record"].map((key) => client.invalidateQueries({ queryKey: [key] })),
        );
        setBusy(false);
    }
    function close() {
        setTarget("");
        if (results.length) onDone();
    }
    return (
        <>
            {rows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-b pb-3">
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={rows.every((row) => row.status === "hidden")}
                        onClick={() => open("hidden")}
                    >
                        Hide selected
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={rows.every((row) => row.status === "published")}
                        onClick={() => open("published")}
                    >
                        Publish selected
                    </Button>
                </div>
            )}
            {target && (
                <AlertDialog
                    open
                    onOpenChange={(openState) => {
                        if (!openState && !busy) close();
                    }}
                >
                    <AlertDialogContent>
                        <AlertDialogTitle>
                            {target === "hidden" ? "Hide reviews" : "Publish reviews"}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {results.length
                                ? "Results for each review."
                                : candidates.length + " reviews will be submitted individually."}
                        </AlertDialogDescription>
                        {results.length ? (
                            <>
                                <ul className="max-h-64 space-y-2 overflow-auto">
                                    {results.map((row) => (
                                        <li
                                            key={row.id}
                                            className="text-sm"
                                        >
                                            {row.title} · {row.message}
                                        </li>
                                    ))}
                                </ul>
                                <Button onClick={close}>Done</Button>
                            </>
                        ) : (
                            <form
                                onSubmit={submit}
                                className="space-y-3"
                            >
                                <Label htmlFor="bulk-reason">Reason *</Label>
                                <Textarea
                                    id="bulk-reason"
                                    required
                                    maxLength={1000}
                                    value={reason}
                                    onChange={(event) => setReason(event.target.value)}
                                />
                                <div className="flex justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={busy}
                                        onClick={close}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={busy || !reason.trim()}
                                    >
                                        {busy ? "Updating…" : "Confirm"}
                                    </Button>
                                </div>
                            </form>
                        )}
                    </AlertDialogContent>
                </AlertDialog>
            )}
        </>
    );
}
