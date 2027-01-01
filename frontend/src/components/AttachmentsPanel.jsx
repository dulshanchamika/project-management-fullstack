import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import { ExternalLink, FileText, Link2, Paperclip, Trash2Icon, UploadCloud } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";
import { connectSocket } from "../configs/socket";

const formatBytes = (bytes) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default function AttachmentsPanel({ taskId }) {
    const { getToken } = useAuth();
    const fileInputRef = useRef(null);
    const [attachments, setAttachments] = useState([]);
    const [mode, setMode] = useState("link"); // "link" | "file"
    const [linkName, setLinkName] = useState("");
    const [linkUrl, setLinkUrl] = useState("");
    const [uploading, setUploading] = useState(false);

    const baseUrl = import.meta.env.VITE_BASEURL || "";

    const fetchAttachments = useCallback(async () => {
        if (!taskId) return;
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/tasks/${taskId}/attachments`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setAttachments(data.attachments || []);
        } catch {
            // Silently ignore transient fetch errors
        }
    }, [taskId, getToken]);

    useEffect(() => {
        fetchAttachments();
    }, [fetchAttachments]);

    useEffect(() => {
        let mounted = true;
        let activeSocket = null;
        const onChanged = (payload) => {
            if (payload?.taskId === taskId) fetchAttachments();
        };
        connectSocket(getToken).then((socket) => {
            if (!mounted || !socket) return;
            activeSocket = socket;
            socket.on("attachment:changed", onChanged);
        });
        return () => {
            mounted = false;
            if (activeSocket) activeSocket.off("attachment:changed", onChanged);
        };
    }, [taskId, getToken, fetchAttachments]);

    const handleAddLink = async (e) => {
        e.preventDefault();
        if (!linkUrl.trim()) return;
        setUploading(true);
        try {
            const token = await getToken();
            const { data } = await api.post(
                `/api/tasks/${taskId}/attachments`,
                { name: linkName.trim(), url: linkUrl.trim() },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setAttachments((prev) => [data.attachment, ...prev]);
            setLinkName("");
            setLinkUrl("");
            toast.success("Link attached");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setUploading(false);
        }
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            const token = await getToken();
            const { data } = await api.post(`/api/tasks/${taskId}/attachments`, formData, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "multipart/form-data",
                },
            });
            setAttachments((prev) => [data.attachment, ...prev]);
            toast.success("File uploaded");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleDelete = async (attachmentId) => {
        try {
            const token = await getToken();
            await api.delete(`/api/tasks/${taskId}/attachments/${attachmentId}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
            toast.success("Attachment removed");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const resolveHref = (att) => {
        if (att.storageType === "LOCAL" && att.url?.startsWith("/uploads/")) {
            return `${baseUrl}${att.url}`;
        }
        return att.url;
    };

    return (
        <div className="p-5 rounded-md border border-gray-300 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
            <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-zinc-100 flex items-center gap-2">
                    <Paperclip className="size-4 text-indigo-500" />
                    Attachments ({attachments.length})
                </h2>
                <div className="flex rounded border border-gray-300 dark:border-zinc-700 overflow-hidden text-xs">
                    <button
                        type="button"
                        onClick={() => setMode("link")}
                        className={`px-2.5 py-1 flex items-center gap-1 ${
                            mode === "link"
                                ? "bg-indigo-600 text-white"
                                : "text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800"
                        }`}
                    >
                        <Link2 className="size-3" /> Link
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode("file")}
                        className={`px-2.5 py-1 flex items-center gap-1 ${
                            mode === "file"
                                ? "bg-indigo-600 text-white"
                                : "text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-800"
                        }`}
                    >
                        <UploadCloud className="size-3" /> Upload
                    </button>
                </div>
            </div>

            {mode === "link" ? (
                <form onSubmit={handleAddLink} className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2">
                    <input
                        type="text"
                        value={linkName}
                        onChange={(e) => setLinkName(e.target.value)}
                        placeholder="Label (optional)"
                        className="rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-sm text-gray-900 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <input
                        type="url"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://..."
                        required
                        className="rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-sm text-gray-900 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                        type="submit"
                        disabled={uploading || !linkUrl.trim()}
                        className="px-3 py-1.5 rounded text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                        Add
                    </button>
                </form>
            ) : (
                <div className="flex items-center gap-3">
                    <input
                        ref={fileInputRef}
                        type="file"
                        onChange={handleFileUpload}
                        disabled={uploading}
                        className="block w-full text-xs text-gray-600 dark:text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
                    />
                    {uploading && <span className="text-xs text-gray-500">Uploading...</span>}
                </div>
            )}

            <div className="space-y-2">
                {attachments.length === 0 ? (
                    <p className="text-xs text-gray-500 dark:text-zinc-500">
                        No attachments yet. Add a file or reference link above.
                    </p>
                ) : (
                    attachments.map((att) => (
                        <div
                            key={att.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-gray-200 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-900 group"
                        >
                            <a
                                href={resolveHref(att)}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-2 min-w-0 flex-1 hover:text-indigo-600 dark:hover:text-indigo-400"
                            >
                                {att.storageType === "LOCAL" ? (
                                    <FileText className="size-4 shrink-0 text-indigo-500" />
                                ) : (
                                    <ExternalLink className="size-4 shrink-0 text-blue-500" />
                                )}
                                <div className="min-w-0">
                                    <p className="text-sm font-medium truncate text-gray-800 dark:text-zinc-200">
                                        {att.name}
                                    </p>
                                    <p className="text-[11px] text-gray-500 dark:text-zinc-500 truncate">
                                        {att.storageType === "LOCAL" ? "File" : "Link"}
                                        {att.size ? ` · ${formatBytes(att.size)}` : ""}
                                        {att.user?.name ? ` · by ${att.user.name}` : ""}
                                    </p>
                                </div>
                            </a>
                            <button
                                type="button"
                                onClick={() => handleDelete(att.id)}
                                className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity p-1"
                                title="Remove attachment"
                            >
                                <Trash2Icon className="size-3.5" />
                            </button>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
