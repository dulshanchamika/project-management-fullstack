import { useEffect, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import { AlertTriangleIcon, ClockIcon, UserCheckIcon } from "lucide-react";
import api from "../configs/api";

export default function AiRecommendationsCard({ project }) {
    const { getToken } = useAuth();
    const [assignees, setAssignees] = useState([]);
    const [durations, setDurations] = useState([]);
    const [priorities, setPriorities] = useState([]);
    const [taskType, setTaskType] = useState("FEATURE");
    const [loading, setLoading] = useState(false);

    const projectId = project?.id;
    const workspaceId = project?.workspaceId;

    useEffect(() => {
        if (!projectId || !workspaceId) return;
        let active = true;
        const load = async () => {
            setLoading(true);
            try {
                const token = await getToken();
                const headers = { Authorization: `Bearer ${token}` };
                const [recRes, durRes, priRes] = await Promise.all([
                    api.post(`/api/ai/project/${projectId}/recommend-assignees`, { taskType }, { headers }),
                    api.post(`/api/ai/workspace/${workspaceId}/duration-predictions`, { projectId }, { headers }),
                    api.get(`/api/ai/workspace/${workspaceId}/priority-recommendations`, { headers }),
                ]);
                if (!active) return;
                setAssignees(recRes.data?.recommendations || []);
                setDurations(durRes.data?.predictions || []);
                setPriorities(
                    (priRes.data?.recommendations || []).filter((r) => r.project_id === projectId)
                );
            } catch {
                // Gracefully omit when unavailable
            } finally {
                if (active) setLoading(false);
            }
        };
        load();
        return () => {
            active = false;
        };
    }, [projectId, workspaceId, taskType, getToken]);

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Smart Task Assignment */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <UserCheckIcon className="size-4 text-emerald-500" />
                        Smart Assignment
                    </h3>
                    <select
                        value={taskType}
                        onChange={(e) => setTaskType(e.target.value)}
                        className="text-[11px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5"
                    >
                        <option value="FEATURE">Feature</option>
                        <option value="BUG">Bug</option>
                        <option value="TASK">Task</option>
                        <option value="IMPROVEMENT">Improvement</option>
                    </select>
                </div>
                {loading && assignees.length === 0 ? (
                    <p className="text-xs text-zinc-500">Scoring members...</p>
                ) : assignees.length === 0 ? (
                    <p className="text-xs text-zinc-500">No project members yet.</p>
                ) : (
                    <ul className="space-y-2.5">
                        {assignees.slice(0, 4).map((m) => (
                            <li
                                key={m.user_id}
                                className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                            >
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                        {m.name}{" "}
                                        <span className="text-[10px] text-zinc-500">({m.project_role})</span>
                                    </p>
                                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                        {m.reasons?.slice(0, 2).join(" · ")}
                                    </p>
                                </div>
                                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                                    {m.score}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* Task Duration Predictions */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <ClockIcon className="size-4 text-blue-500" />
                    Duration Estimates
                </h3>
                {durations.length === 0 ? (
                    <p className="text-xs text-zinc-500">No open tasks to estimate.</p>
                ) : (
                    <ul className="space-y-2">
                        {durations.slice(0, 5).map((d) => (
                            <li
                                key={d.task_id}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                            >
                                <div className="min-w-0">
                                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                        {d.title}
                                    </p>
                                    <p className="text-[10px] text-zinc-500">
                                        {d.type} · {d.confidence} confidence
                                    </p>
                                </div>
                                <span className="font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                                    ~{d.predicted_days}d
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* Priority Recommendations */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <AlertTriangleIcon className="size-4 text-amber-500" />
                    Priority Alerts
                </h3>
                {priorities.length === 0 ? (
                    <p className="text-xs text-zinc-500">All open tasks look properly prioritized.</p>
                ) : (
                    <ul className="space-y-2">
                        {priorities.slice(0, 5).map((p) => (
                            <li
                                key={p.task_id}
                                className="p-2.5 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 text-xs space-y-1"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                        {p.title}
                                    </p>
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-200 shrink-0">
                                        → {p.recommended_priority}
                                    </span>
                                </div>
                                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                    {p.reasons?.join(" · ")}
                                </p>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}
