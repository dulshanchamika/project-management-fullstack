import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import { CheckSquare, PlusIcon, Square, Trash2Icon } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";
import { connectSocket } from "../configs/socket";

export default function SubtasksPanel({ taskId }) {
    const { getToken } = useAuth();
    const [subtasks, setSubtasks] = useState([]);
    const [newTitle, setNewTitle] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const fetchSubtasks = useCallback(async () => {
        if (!taskId) return;
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/tasks/${taskId}/subtasks`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setSubtasks(data.subtasks || []);
        } catch {
            // Silently ignore transient fetch errors
        }
    }, [taskId, getToken]);

    useEffect(() => {
        fetchSubtasks();
    }, [fetchSubtasks]);

    useEffect(() => {
        let mounted = true;
        let activeSocket = null;
        const onChanged = (payload) => {
            if (payload?.taskId === taskId) fetchSubtasks();
        };
        connectSocket(getToken).then((socket) => {
            if (!mounted || !socket) return;
            activeSocket = socket;
            socket.on("subtask:changed", onChanged);
        });
        return () => {
            mounted = false;
            if (activeSocket) activeSocket.off("subtask:changed", onChanged);
        };
    }, [taskId, getToken, fetchSubtasks]);

    const handleAdd = async (e) => {
        e.preventDefault();
        if (!newTitle.trim()) return;
        setSubmitting(true);
        try {
            const token = await getToken();
            const { data } = await api.post(
                `/api/tasks/${taskId}/subtasks`,
                { title: newTitle.trim() },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setSubtasks((prev) => [...prev, data.subtask]);
            setNewTitle("");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setSubmitting(false);
        }
    };

    const handleToggle = async (subtask) => {
        const nextVal = !subtask.completed;
        setSubtasks((prev) =>
            prev.map((s) => (s.id === subtask.id ? { ...s, completed: nextVal } : s))
        );
        try {
            const token = await getToken();
            await api.patch(
                `/api/tasks/${taskId}/subtasks/${subtask.id}`,
                { completed: nextVal },
                { headers: { Authorization: `Bearer ${token}` } }
            );
        } catch (error) {
            setSubtasks((prev) =>
                prev.map((s) => (s.id === subtask.id ? subtask : s))
            );
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const handleDelete = async (subtaskId) => {
        try {
            const token = await getToken();
            await api.delete(`/api/tasks/${taskId}/subtasks/${subtaskId}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setSubtasks((prev) => prev.filter((s) => s.id !== subtaskId));
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const completedCount = subtasks.filter((s) => s.completed).length;
    const progress = subtasks.length > 0 ? Math.round((completedCount / subtasks.length) * 100) : 0;

    return (
        <div className="p-5 rounded-md border border-gray-300 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
            <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-zinc-100 flex items-center gap-2">
                    <CheckSquare className="size-4 text-indigo-500" />
                    Subtasks
                </h2>
                {subtasks.length > 0 && (
                    <span className="text-xs text-gray-500 dark:text-zinc-400">
                        {completedCount}/{subtasks.length} done ({progress}%)
                    </span>
                )}
            </div>

            {subtasks.length > 0 && (
                <div className="w-full h-1.5 rounded-full bg-gray-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                        className="h-full bg-indigo-500 transition-all duration-300"
                        style={{ width: `${progress}%` }}
                    />
                </div>
            )}

            <div className="space-y-2">
                {subtasks.length === 0 ? (
                    <p className="text-xs text-gray-500 dark:text-zinc-500">
                        No subtasks yet. Break this task into smaller steps below.
                    </p>
                ) : (
                    subtasks.map((subtask) => (
                        <div
                            key={subtask.id}
                            className="flex items-center justify-between gap-2 group px-2.5 py-1.5 rounded hover:bg-gray-50 dark:hover:bg-zinc-800/70 transition-colors"
                        >
                            <button
                                type="button"
                                onClick={() => handleToggle(subtask)}
                                className="flex items-center gap-2 text-left flex-1 min-w-0"
                            >
                                {subtask.completed ? (
                                    <CheckSquare className="size-4 text-emerald-500 shrink-0" />
                                ) : (
                                    <Square className="size-4 text-gray-400 dark:text-zinc-500 shrink-0" />
                                )}
                                <span
                                    className={`text-sm truncate ${
                                        subtask.completed
                                            ? "line-through text-gray-400 dark:text-zinc-500"
                                            : "text-gray-800 dark:text-zinc-200"
                                    }`}
                                >
                                    {subtask.title}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleDelete(subtask.id)}
                                className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity p-1"
                                title="Delete subtask"
                            >
                                <Trash2Icon className="size-3.5" />
                            </button>
                        </div>
                    ))
                )}
            </div>

            <form onSubmit={handleAdd} className="flex gap-2">
                <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Add a subtask..."
                    className="flex-1 rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-sm text-gray-900 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                    type="submit"
                    disabled={submitting || !newTitle.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                >
                    <PlusIcon className="size-4" />
                    Add
                </button>
            </form>
        </div>
    );
}
