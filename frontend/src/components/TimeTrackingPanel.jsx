import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import { format } from "date-fns";
import { ClockIcon, PlayIcon, SquareIcon, Trash2Icon } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";
import { connectSocket } from "../configs/socket";

const formatDuration = (mins) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

const formatStopwatch = (seconds) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
};

export default function TimeTrackingPanel({ taskId }) {
    const { getToken } = useAuth();
    const [entries, setEntries] = useState([]);
    const [totalMinutes, setTotalMinutes] = useState(0);
    const [minutes, setMinutes] = useState("");
    const [note, setNote] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [running, setRunning] = useState(false);
    const [elapsedSec, setElapsedSec] = useState(0);

    const fetchEntries = useCallback(async () => {
        if (!taskId) return;
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/tasks/${taskId}/time-entries`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setEntries(data.entries || []);
            setTotalMinutes(data.totalMinutes || 0);
        } catch {
            // Silently ignore transient fetch errors
        }
    }, [taskId, getToken]);

    useEffect(() => {
        fetchEntries();
    }, [fetchEntries]);

    useEffect(() => {
        if (!running) return;
        const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
        return () => clearInterval(timer);
    }, [running]);

    useEffect(() => {
        let mounted = true;
        let activeSocket = null;
        const onChanged = (payload) => {
            if (payload?.taskId === taskId) fetchEntries();
        };
        connectSocket(getToken).then((socket) => {
            if (!mounted || !socket) return;
            activeSocket = socket;
            socket.on("time:changed", onChanged);
        });
        return () => {
            mounted = false;
            if (activeSocket) activeSocket.off("time:changed", onChanged);
        };
    }, [taskId, getToken, fetchEntries]);

    const logTime = async (mins, entryNote = "") => {
        setSubmitting(true);
        try {
            const token = await getToken();
            await api.post(
                `/api/tasks/${taskId}/time-entries`,
                { minutes: mins, note: entryNote },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            toast.success(`Logged ${formatDuration(mins)}`);
            setMinutes("");
            setNote("");
            fetchEntries();
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setSubmitting(false);
        }
    };

    const handleStopTimer = async () => {
        setRunning(false);
        const mins = Math.max(1, Math.ceil(elapsedSec / 60));
        setElapsedSec(0);
        await logTime(mins, "Timer session");
    };

    const handleManualSubmit = async (e) => {
        e.preventDefault();
        const parsed = Number(minutes);
        if (!parsed || parsed <= 0) return;
        await logTime(Math.round(parsed), note.trim());
    };

    const handleDelete = async (entryId) => {
        try {
            const token = await getToken();
            await api.delete(`/api/tasks/${taskId}/time-entries/${entryId}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            fetchEntries();
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    return (
        <div className="p-5 rounded-md border border-gray-300 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-zinc-100 flex items-center gap-2">
                    <ClockIcon className="size-4 text-indigo-500" />
                    Time Tracking
                </h2>
                <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    Total: {formatDuration(totalMinutes)}
                </span>
            </div>

            {/* Live Timer */}
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-md bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <span className="font-mono text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {formatStopwatch(elapsedSec)}
                </span>
                {running ? (
                    <button
                        type="button"
                        onClick={handleStopTimer}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium bg-red-600 hover:bg-red-700 text-white"
                    >
                        <SquareIcon className="size-3 fill-current" /> Stop & Log
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => setRunning(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                        <PlayIcon className="size-3 fill-current" /> Start Timer
                    </button>
                )}
            </div>

            {/* Manual Log */}
            <form onSubmit={handleManualSubmit} className="grid grid-cols-[84px_1fr_auto] gap-2">
                <input
                    type="number"
                    min="1"
                    max="1440"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    placeholder="Mins"
                    className="rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm text-gray-900 dark:text-zinc-200"
                    required
                />
                <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="What did you work on?"
                    className="rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm text-gray-900 dark:text-zinc-200"
                />
                <button
                    type="submit"
                    disabled={submitting || !minutes}
                    className="px-3 py-1.5 rounded text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                    Log
                </button>
            </form>

            {/* History */}
            {entries.length > 0 && (
                <ul className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {entries.map((entry) => (
                        <li
                            key={entry.id}
                            className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 group"
                        >
                            <div className="min-w-0 flex-1">
                                <p className="text-zinc-800 dark:text-zinc-200 truncate">
                                    <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                        {formatDuration(entry.minutes)}
                                    </span>{" "}
                                    {entry.note || "Work logged"}
                                </p>
                                <p className="text-[10px] text-zinc-500">
                                    {entry.user?.name || "Member"} · {format(new Date(entry.loggedAt), "MMM d, HH:mm")}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => handleDelete(entry.id)}
                                className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-red-500 p-1"
                                title="Delete entry"
                            >
                                <Trash2Icon className="size-3.5" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
