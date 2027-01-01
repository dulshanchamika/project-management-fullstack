import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { ExternalLink, FileText, FolderOpen, SearchIcon, Trash2Icon } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";

const formatBytes = (bytes) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default function ProjectFiles({ project }) {
    const { getToken } = useAuth();
    const navigate = useNavigate();
    const [files, setFiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [typeFilter, setTypeFilter] = useState("ALL"); // ALL | LOCAL | LINK
    const [search, setSearch] = useState("");

    const projectId = project?.id;
    const baseUrl = import.meta.env.VITE_BASEURL || "";

    const fetchFiles = useCallback(async () => {
        if (!projectId) return;
        setLoading(true);
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/projects/${projectId}/files`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setFiles(data.attachments || []);
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    }, [projectId, getToken]);

    useEffect(() => {
        fetchFiles();
    }, [fetchFiles]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return files.filter((f) => {
            if (typeFilter !== "ALL" && f.storageType !== typeFilter) return false;
            if (!q) return true;
            return (
                f.name?.toLowerCase().includes(q) ||
                f.task?.title?.toLowerCase().includes(q) ||
                f.user?.name?.toLowerCase().includes(q)
            );
        });
    }, [files, typeFilter, search]);

    const handleDelete = async (att) => {
        try {
            const token = await getToken();
            await api.delete(`/api/tasks/${att.taskId}/attachments/${att.id}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setFiles((prev) => prev.filter((f) => f.id !== att.id));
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
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <FolderOpen className="size-4 text-indigo-500" />
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Project Files ({files.length})
                    </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                        <SearchIcon className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search files or tasks..."
                            className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                        />
                    </div>
                    <select
                        value={typeFilter}
                        onChange={(e) => setTypeFilter(e.target.value)}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                    >
                        <option value="ALL">All</option>
                        <option value="LOCAL">Uploaded Files</option>
                        <option value="LINK">External Links</option>
                    </select>
                </div>
            </div>

            {loading ? (
                <p className="text-sm text-zinc-500 text-center py-12">Loading files...</p>
            ) : filtered.length === 0 ? (
                <p className="text-sm text-zinc-500 text-center py-12">
                    No files attached to this project yet. Upload files or add links inside any task.
                </p>
            ) : (
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {filtered.map((att) => (
                        <div
                            key={att.id}
                            className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 group"
                        >
                            <a
                                href={resolveHref(att)}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-3 min-w-0 flex-1"
                            >
                                {att.storageType === "LOCAL" ? (
                                    <FileText className="size-4 shrink-0 text-indigo-500" />
                                ) : (
                                    <ExternalLink className="size-4 shrink-0 text-blue-500" />
                                )}
                                <div className="min-w-0">
                                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate hover:text-indigo-600 dark:hover:text-indigo-400">
                                        {att.name}
                                    </p>
                                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                        {att.storageType === "LOCAL" ? "File" : "Link"}
                                        {att.size ? ` · ${formatBytes(att.size)}` : ""}
                                        {att.user?.name ? ` · ${att.user.name}` : ""}
                                        {` · ${format(new Date(att.createdAt), "MMM d, yyyy")}`}
                                    </p>
                                </div>
                            </a>
                            <div className="flex items-center gap-2 shrink-0">
                                {att.task && (
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/taskDetails?projectId=${projectId}&taskId=${att.task.id}`)}
                                        className="text-xs px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 max-w-[160px] truncate"
                                    >
                                        {att.task.title}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => handleDelete(att)}
                                    className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-red-500 p-1"
                                    title="Remove"
                                >
                                    <Trash2Icon className="size-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
