import { useEffect, useState } from "react";
import { useAuth } from "@clerk/clerk-react";
import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import {
    AlertTriangleIcon,
    CalendarClockIcon,
    Loader2Icon,
    SparklesIcon,
    TrendingUpIcon,
} from "lucide-react";
import api from "../configs/api";
import AiRiskBadge from "./AiRiskBadge";
import AiRecommendationsCard from "./AiRecommendationsCard";
import MarkdownText from "./MarkdownText";

const healthColors = {
    Healthy: "text-emerald-600 dark:text-emerald-400",
    "At Risk": "text-amber-600 dark:text-amber-400",
    Critical: "text-red-600 dark:text-red-400",
};

const ProjectAiPanel = ({ project }) => {
    const { getToken } = useAuth();
    const [forecast, setForecast] = useState(null);
    const [summary, setSummary] = useState(null);
    const [loadingForecast, setLoadingForecast] = useState(true);
    const [loadingSummary, setLoadingSummary] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        const load = async () => {
            if (!project?.id) return;
            setLoadingForecast(true);
            setError("");
            try {
                const token = await getToken();
                const { data } = await api.get(`/api/ai/project/${project.id}/forecast`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (active) setForecast(data);
            } catch (err) {
                if (active) {
                    setError(
                        err?.response?.data?.message ||
                            "AI/ML forecasting service is currently unavailable."
                    );
                }
            } finally {
                if (active) setLoadingForecast(false);
            }
        };
        load();
        return () => {
            active = false;
        };
    }, [project?.id, getToken]);

    const handleGenerateSummary = async () => {
        setLoadingSummary(true);
        try {
            const token = await getToken();
            const { data } = await api.post(
                `/api/ai/project/${project.id}/summary`,
                {},
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setSummary(data);
        } catch (err) {
            setSummary({
                answer:
                    err?.response?.data?.message ||
                    "Failed to generate AI project summary.",
                provider: "error",
            });
        } finally {
            setLoadingSummary(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Smart Assignment, Duration Estimates & Priority Alerts */}
            <AiRecommendationsCard project={project} />

            {/* Forecast Section */}
            <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-2">
                        <TrendingUpIcon className="size-4 text-blue-500" />
                        <h3 className="text-base font-medium text-zinc-900 dark:text-white">
                            Completion Forecast
                        </h3>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                            Statistical Baseline
                        </span>
                    </div>
                    {forecast && (
                        <AiRiskBadge
                            riskLevel={forecast.delay_risk}
                            isSynthetic={false}
                        />
                    )}
                </div>

                {loadingForecast ? (
                    <div className="flex items-center gap-2 text-sm text-zinc-500 py-8 justify-center">
                        <Loader2Icon className="size-4 animate-spin" />
                        Computing completion forecast...
                    </div>
                ) : error ? (
                    <div className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded p-3">
                        <AlertTriangleIcon className="size-4 shrink-0" />
                        {error}
                    </div>
                ) : forecast ? (
                    <div className="space-y-5">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="p-3 rounded border border-zinc-200 dark:border-zinc-800">
                                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                    Expected Completion
                                </div>
                                <div className="text-lg font-semibold mt-1 flex items-center gap-1.5">
                                    <CalendarClockIcon className="size-4 text-blue-500" />
                                    {forecast.expected_completion_date || "—"}
                                </div>
                            </div>
                            <div className="p-3 rounded border border-zinc-200 dark:border-zinc-800">
                                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                    Project Health
                                </div>
                                <div
                                    className={`text-lg font-semibold mt-1 ${
                                        healthColors[forecast.project_health] || ""
                                    }`}
                                >
                                    {forecast.project_health}
                                </div>
                            </div>
                            <div className="p-3 rounded border border-zinc-200 dark:border-zinc-800">
                                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                    Velocity (tasks/wk)
                                </div>
                                <div className="text-lg font-semibold mt-1">
                                    {forecast.historical_velocity_per_week}
                                </div>
                            </div>
                            <div className="p-3 rounded border border-zinc-200 dark:border-zinc-800">
                                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                    Confidence
                                </div>
                                <div className="text-lg font-semibold mt-1">
                                    {forecast.confidence}
                                </div>
                            </div>
                        </div>

                        {forecast.completion_trends?.length > 0 && (
                            <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={forecast.completion_trends}>
                                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                                        <XAxis dataKey="week_label" tick={{ fontSize: 12 }} />
                                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                                        <Tooltip />
                                        <Area
                                            type="monotone"
                                            dataKey="cumulative_completed"
                                            name="Cumulative Done"
                                            stroke="#3b82f6"
                                            fill="#3b82f6"
                                            fillOpacity={0.18}
                                        />
                                        <Area
                                            type="monotone"
                                            dataKey="completed_count"
                                            name="Weekly Done"
                                            stroke="#10b981"
                                            fill="#10b981"
                                            fillOpacity={0.2}
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        )}

                        {forecast.insights?.length > 0 && (
                            <ul className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300 list-disc pl-5">
                                {forecast.insights.map((item, i) => (
                                    <li key={i}>{item}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                ) : null}
            </div>

            {/* AI Summary Section */}
            <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                        <SparklesIcon className="size-4 text-indigo-500" />
                        <h3 className="text-base font-medium text-zinc-900 dark:text-white">
                            AI Project Summary
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={handleGenerateSummary}
                        disabled={loadingSummary}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium bg-gradient-to-br from-indigo-500 to-blue-600 text-white hover:opacity-90 disabled:opacity-50 transition"
                    >
                        {loadingSummary ? (
                            <Loader2Icon className="size-3.5 animate-spin" />
                        ) : (
                            <SparklesIcon className="size-3.5" />
                        )}
                        {summary ? "Regenerate Summary" : "Generate Summary"}
                    </button>
                </div>

                {summary ? (
                    <div className="space-y-2 text-zinc-800 dark:text-zinc-200">
                        <MarkdownText content={summary.answer} />
                        {summary.provider && summary.provider !== "error" && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                                Generated by{" "}
                                {summary.provider === "gemini"
                                    ? `Google Gemini (${summary.model})`
                                    : "deterministic grounded fallback (GEMINI_API_KEY not configured)"}
                            </p>
                        )}
                    </div>
                ) : (
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        Click &quot;Generate Summary&quot; to produce an executive progress report,
                        risk overview, and priority recommendations grounded in this project&apos;s live data.
                    </p>
                )}
            </div>
        </div>
    );
};

export default ProjectAiPanel;
