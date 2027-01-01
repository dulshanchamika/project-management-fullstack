import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useAuth } from "@clerk/clerk-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { HistoryIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";

const ACTION_BADGES = {
    CREATED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    STATUS_CHANGED: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    UPDATED: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    COMMENTED: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
    SUBTASK_ADDED: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
    SUBTASK_UPDATED: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
    ATTACHMENT_ADDED: "bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300",
    TIME_LOGGED: "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300",
};

export default function AuditLogs() {
    const { getToken } = useAuth();
    const navigate = useNavigate();
    const currentWorkspace = useSelector((state) => state.workspace?.currentWorkspace || null);
    const projects = currentWorkspace?.projects || [];

    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [projectFilter, setProjectFilter] = useState("");
    const [actionFilter, setActionFilter] = useState("");
    const [search, setSearch] = useState("");

    const fetchLogs = useCallback(async () => {
        if (!currentWorkspace?.id) return;
        setLoading(true);
        try {
            const token = await getToken();
            const params = {};
            if (projectFilter) params.projectId = projectFilter;
            if (actionFilter) params.action = actionFilter;
            const { data } = await api.get(`/api/workspaces/${currentWorkspace.id}/audit-logs`, {
                params,
                headers: { Authorization: `Bearer ${token}` },
            });
            setLogs(data.logs || []);
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    }, [currentWorkspace?.id, projectFilter, actionFilter, getToken]);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    const filteredLogs = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return logs;
        return logs.filter(
            (l) =>
                l.message?.toLowerCase().includes(q) ||
                l.user?.name?.toLowerCase().includes(q) ||
                l.task?.title?.toLowerCase().includes(q) ||
                l.task?.project?.name?.toLowerCase().includes(q)
        );
    }, [logs, search]);

    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-xl sm:text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                        <HistoryIcon className="size-5 text-indigo-500" />
                        Audit Logs
                    </h1>
                    <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1">
                        Track who changed what across {currentWorkspace?.name || "your workspace"}.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={fetchLogs}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                    <RefreshCwIcon className="size-4" /> Refresh
                </button>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <SearchIcon className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search user, task, or action..."
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                    />
                </div>
                <select
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                    className="px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                >
                    <option value="">All Projects</option>
                    {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                            {p.name}
                        </option>
                    ))}
                </select>
                <select
                    value={actionFilter}
                    onChange={(e) => setActionFilter(e.target.value)}
                    className="px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                >
                    <option value="">All Actions</option>
                    {Object.keys(ACTION_BADGES).map((act) => (
                        <option key={act} value={act}>
                            {act.replace(/_/g, " ")}
                        </option>
                    ))}
                </select>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-hidden">
                {loading ? (
                    <p className="text-sm text-zinc-500 text-center py-12">Loading audit logs...</p>
                ) : filteredLogs.length === 0 ? (
                    <p className="text-sm text-zinc-500 text-center py-12">
                        No activity logs found matching your filters.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm text-left divide-y divide-zinc-200 dark:divide-zinc-800">
                            <thead className="bg-zinc-50 dark:bg-zinc-900 text-xs uppercase text-zinc-500 dark:text-zinc-400">
                                <tr>
                                    <th className="px-4 py-3">Time</th>
                                    <th className="px-4 py-3">User</th>
                                    <th className="px-4 py-3">Action</th>
                                    <th className="px-4 py-3">Details</th>
                                    <th className="px-4 py-3">Project / Task</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                {filteredLogs.map((log) => (
                                    <tr
                                        key={log.id}
                                        onClick={() =>
                                            log.task?.projectId && log.task?.id
                                                ? navigate(`/taskDetails?projectId=${log.task.projectId}&taskId=${log.task.id}`)
                                                : null
                                        }
                                        className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 cursor-pointer"
                                    >
                                        <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-500 dark:text-zinc-400">
                                            {format(new Date(log.createdAt), "MMM d, yyyy HH:mm")}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <div className="flex items-center gap-2">
                                                {log.user?.image && (
                                                    <img src={log.user.image} alt="" className="size-5 rounded-full" />
                                                )}
                                                <span className="text-zinc-800 dark:text-zinc-200">
                                                    {log.user?.name || "Unknown"}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <span
                                                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                                    ACTION_BADGES[log.action] || "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"
                                                }`}
                                            >
                                                {log.action.replace(/_/g, " ")}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                                            {log.message}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                                            <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                                {log.task?.project?.name || "—"}
                                            </span>
                                            {log.task?.title ? ` · ${log.task.title}` : ""}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
