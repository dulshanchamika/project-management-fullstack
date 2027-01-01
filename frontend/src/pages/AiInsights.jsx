import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import {
    AlertTriangleIcon,
    ArrowRightIcon,
    BrainCircuitIcon,
    Loader2Icon,
    RefreshCwIcon,
    SparklesIcon,
    TrendingUpIcon,
    UsersIcon,
} from "lucide-react";
import api from "../configs/api";
import AiRiskBadge from "../components/AiRiskBadge";
import AiAssistantChat from "../components/AiAssistantChat";

const capacityStyles = {
    Overloaded: "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300",
    Optimal: "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
    Available: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
};

const AiInsights = () => {
    const { getToken } = useAuth();
    const navigate = useNavigate();
    const { currentWorkspace } = useSelector((state) => state.workspace);
    const [activeTab, setActiveTab] = useState("overview");
    const [insights, setInsights] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchInsights = useCallback(async () => {
        if (!currentWorkspace?.id) return;
        setLoading(true);
        setError("");
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/ai/workspace/${currentWorkspace.id}/insights`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setInsights(data);
        } catch (err) {
            setError(
                err?.response?.data?.message ||
                    "Could not reach the Python AI/ML service. Start ai-service and try again."
            );
        } finally {
            setLoading(false);
        }
    }, [currentWorkspace?.id, getToken]);

    useEffect(() => {
        fetchInsights();
    }, [fetchInsights]);

    const delaySummary = insights?.delayPredictions?.summary;
    const modelInfo = insights?.delayPredictions?.model_info;
    const predictions = insights?.delayPredictions?.predictions || [];
    const workload = insights?.workload;
    const forecasts = insights?.forecasts || [];

    const sortedPredictions = [...predictions].sort(
        (a, b) => b.delay_probability - a.delay_probability
    );

    return (
        <div className="max-w-6xl mx-auto space-y-6 text-zinc-900 dark:text-white">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-xl sm:text-2xl font-semibold flex items-center gap-2">
                        <SparklesIcon className="size-5 text-indigo-500" />
                        AI Insights
                    </h1>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Hybrid ML delay predictions, rule-based workload analytics, forecasting, and AI assistant for{" "}
                        <span className="font-medium text-zinc-700 dark:text-zinc-200">
                            {currentWorkspace?.name}
                        </span>
                    </p>
                </div>
                <button
                    type="button"
                    onClick={fetchInsights}
                    disabled={loading}
                    className="flex items-center gap-2 px-4 py-2 text-sm rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
                >
                    <RefreshCwIcon className={`size-4 ${loading ? "animate-spin" : ""}`} />
                    Refresh
                </button>
            </div>

            {/* Tabs */}
            <div className="inline-flex flex-wrap gap-1.5 border border-zinc-200 dark:border-zinc-800 rounded p-1 bg-white dark:bg-zinc-900">
                {[
                    { key: "overview", label: "Delay Risks", icon: BrainCircuitIcon },
                    { key: "workload", label: "Workload", icon: UsersIcon },
                    { key: "forecast", label: "Forecasts", icon: TrendingUpIcon },
                    { key: "assistant", label: "AI Assistant", icon: SparklesIcon },
                ].map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={`flex items-center gap-1.5 px-3.5 py-1.5 text-sm rounded transition ${
                            activeTab === tab.key
                                ? "bg-indigo-600 text-white"
                                : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        }`}
                    >
                        <tab.icon className="size-3.5" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeTab === "assistant" ? (
                <AiAssistantChat />
            ) : loading ? (
                <div className="flex items-center justify-center gap-2 py-20 text-zinc-500">
                    <Loader2Icon className="size-5 animate-spin text-indigo-500" />
                    Running ML predictions and workspace analytics...
                </div>
            ) : error ? (
                <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 flex items-start gap-3">
                    <AlertTriangleIcon className="size-5 shrink-0 mt-0.5" />
                    <div className="text-sm space-y-1">
                        <p className="font-medium">ML Service Unavailable</p>
                        <p>{error}</p>
                        <p className="text-xs opacity-80">
                            Tip: You can still use the <strong>AI Assistant</strong> tab — it falls back gracefully to live Prisma project data.
                        </p>
                    </div>
                </div>
            ) : (
                <>
                    {/* OVERVIEW / DELAY RISKS */}
                    {activeTab === "overview" && (
                        <div className="space-y-6">
                            {modelInfo?.is_synthetic && (
                                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2">
                                    <AlertTriangleIcon className="size-4 shrink-0 mt-0.5" />
                                    <span>
                                        <strong>Synthetic Training Data Notice:</strong> Active ML model (
                                        <code>{modelInfo.model_name}</code> {modelInfo.model_version}) is trained on a
                                        synthetic dataset for initial development. Do not treat predictions as validated
                                        real-world delay probabilities until retrained on historical task data.
                                    </span>
                                </div>
                            )}

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                {[
                                    { label: "Analyzed Tasks", value: delaySummary?.total ?? 0, color: "text-zinc-900 dark:text-white" },
                                    { label: "High Delay Risk", value: delaySummary?.high_risk ?? 0, color: "text-red-600 dark:text-red-400" },
                                    { label: "Medium Delay Risk", value: delaySummary?.medium_risk ?? 0, color: "text-amber-600 dark:text-amber-400" },
                                    {
                                        label: "Model ROC-AUC (test)",
                                        value: modelInfo?.metrics?.roc_auc ?? "—",
                                        color: "text-indigo-600 dark:text-indigo-400",
                                    },
                                ].map((kpi) => (
                                    <div
                                        key={kpi.label}
                                        className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                                    >
                                        <p className="text-xs text-zinc-500 dark:text-zinc-400">{kpi.label}</p>
                                        <p className={`text-2xl font-bold mt-1 ${kpi.color}`}>{kpi.value}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
                                <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                                    <h2 className="text-sm font-semibold">Task Delay Risk Predictions</h2>
                                    <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                        ML Model • {modelInfo?.model_name}
                                    </span>
                                </div>
                                <table className="min-w-full text-sm text-left">
                                    <thead className="text-xs uppercase bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                                        <tr>
                                            <th className="px-4 py-2.5">Task</th>
                                            <th className="px-4 py-2.5">Project</th>
                                            <th className="px-4 py-2.5">Assignee</th>
                                            <th className="px-4 py-2.5">Risk</th>
                                            <th className="px-4 py-2.5">Top Factors</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {sortedPredictions.length > 0 ? (
                                            sortedPredictions.map((p) => (
                                                <tr
                                                    key={p.task_id}
                                                    onClick={() =>
                                                        navigate(`/taskDetails?projectId=${p.project_id}&taskId=${p.task_id}`)
                                                    }
                                                    className="border-t border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 cursor-pointer"
                                                >
                                                    <td className="px-4 py-2.5 font-medium">{p.title}</td>
                                                    <td className="px-4 py-2.5 text-zinc-600 dark:text-zinc-400">{p.project_name}</td>
                                                    <td className="px-4 py-2.5">{p.assignee_name}</td>
                                                    <td className="px-4 py-2.5">
                                                        <AiRiskBadge
                                                            riskLevel={p.risk_level}
                                                            probability={p.delay_probability}
                                                            isSynthetic={p.is_synthetic_model}
                                                        />
                                                    </td>
                                                    <td className="px-4 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
                                                        {p.contributing_factors
                                                            ?.slice(0, 2)
                                                            .map((f) => `${f.label}: ${f.value}`)
                                                            .join(" • ")}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan="5" className="text-center py-8 text-zinc-500">
                                                    No tasks in this workspace yet.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* WORKLOAD ANALYSIS */}
                    {activeTab === "workload" && workload && (
                        <div className="space-y-6">
                            <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs text-zinc-600 dark:text-zinc-400">
                                <strong>Rule-Based Analytics:</strong> {workload.scoring_formula}
                            </div>

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                {[
                                    { label: "Members", value: workload.summary?.total_members ?? 0 },
                                    { label: "Overloaded", value: workload.summary?.overloaded_count ?? 0, color: "text-red-600 dark:text-red-400" },
                                    { label: "Available", value: workload.summary?.available_count ?? 0, color: "text-emerald-600 dark:text-emerald-400" },
                                    { label: "Overdue Tasks", value: workload.summary?.total_overdue_tasks ?? 0, color: "text-amber-600 dark:text-amber-400" },
                                ].map((c) => (
                                    <div
                                        key={c.label}
                                        className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                                    >
                                        <p className="text-xs text-zinc-500 dark:text-zinc-400">{c.label}</p>
                                        <p className={`text-2xl font-bold mt-1 ${c.color || ""}`}>{c.value}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                                <h2 className="text-sm font-semibold mb-4">Team Workload Distribution</h2>
                                <div className="h-72">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={workload.members}>
                                            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                                            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                                            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                                            <Tooltip />
                                            <Legend />
                                            <Bar dataKey="workload_score" name="Workload Score" fill="#6366f1" radius={[4, 4, 0, 0]} />
                                            <Bar dataKey="active_tasks" name="Active Tasks" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                                            <Bar dataKey="overdue_tasks" name="Overdue" fill="#ef4444" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            <div className="grid lg:grid-cols-2 gap-6">
                                <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                                    <h2 className="text-sm font-semibold mb-3">Member Capacity</h2>
                                    <div className="space-y-2.5">
                                        {workload.members.map((m) => (
                                            <div
                                                key={m.user_id}
                                                className="flex items-center justify-between gap-3 p-2.5 rounded border border-zinc-200 dark:border-zinc-800"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium truncate">{m.name}</p>
                                                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                                        {m.active_tasks} active • {m.overdue_tasks} overdue • score {m.workload_score}
                                                    </p>
                                                </div>
                                                <span
                                                    className={`text-xs px-2 py-0.5 rounded font-medium shrink-0 ${
                                                        capacityStyles[m.capacity_status] || ""
                                                    }`}
                                                >
                                                    {m.capacity_status}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                                    <h2 className="text-sm font-semibold mb-3">Reassignment Suggestions</h2>
                                    {workload.reassignment_suggestions?.length > 0 ? (
                                        <div className="space-y-3">
                                            {workload.reassignment_suggestions.map((s, idx) => (
                                                <div
                                                    key={idx}
                                                    className="p-3 rounded border border-zinc-200 dark:border-zinc-800 space-y-1"
                                                >
                                                    <div className="flex items-center gap-1.5 text-sm font-medium">
                                                        <span>{s.task_title}</span>
                                                        <span className="text-xs text-zinc-500">({s.project_name})</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400">
                                                        <span>{s.from_user_name}</span>
                                                        <ArrowRightIcon className="size-3" />
                                                        <span>{s.to_user_name}</span>
                                                    </div>
                                                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{s.reason}</p>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                                            No reassignments needed right now — workload is balanced or no members have spare capacity.
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* FORECASTS */}
                    {activeTab === "forecast" && (
                        <div className="space-y-4">
                            <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs text-zinc-600 dark:text-zinc-400">
                                <strong>Statistical Baseline:</strong> Forecasts estimate remaining weeks using historical weekly completion velocity adjusted for overloaded team members.
                            </div>

                            {forecasts.length === 0 ? (
                                <p className="text-sm text-zinc-500 py-8 text-center">No projects found in this workspace.</p>
                            ) : (
                                <div className="grid md:grid-cols-2 gap-4">
                                    {forecasts.map((f) => (
                                        <div
                                            key={f.project_id}
                                            onClick={() => navigate(`/projectsDetail?id=${f.project_id}&tab=ai`)}
                                            className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-indigo-400 dark:hover:border-indigo-600 cursor-pointer transition space-y-3"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <h3 className="font-semibold">{f.project_name}</h3>
                                                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                                        {f.completed_tasks}/{f.total_tasks} done • {f.overdue_tasks} overdue
                                                    </p>
                                                </div>
                                                <AiRiskBadge riskLevel={f.delay_risk} isSynthetic={false} />
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 text-xs">
                                                <div>
                                                    <span className="text-zinc-500 block">Expected End</span>
                                                    <span className="font-medium">{f.expected_completion_date || "—"}</span>
                                                </div>
                                                <div>
                                                    <span className="text-zinc-500 block">Health</span>
                                                    <span className="font-medium">{f.project_health}</span>
                                                </div>
                                                <div>
                                                    <span className="text-zinc-500 block">Velocity</span>
                                                    <span className="font-medium">{f.historical_velocity_per_week}/wk</span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default AiInsights;
