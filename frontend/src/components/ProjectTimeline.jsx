import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { differenceInCalendarDays, format, startOfDay, addDays } from "date-fns";
import { GanttChartIcon } from "lucide-react";

const STATUS_BAR_COLORS = {
    TODO: "bg-zinc-400 dark:bg-zinc-500",
    IN_PROGRESS: "bg-amber-500",
    IN_REVIEW: "bg-blue-500",
    TESTING: "bg-purple-500",
    DONE: "bg-emerald-500",
};

export default function ProjectTimeline({ project, tasks }) {
    const navigate = useNavigate();

    const { startDate, totalDays, ticks, bars, links, todayOffsetPct } = useMemo(() => {
        const now = startOfDay(new Date());
        if (!tasks || tasks.length === 0) {
            return { startDate: now, totalDays: 14, ticks: [], bars: [], links: [], todayOffsetPct: null };
        }

        const dates = tasks.flatMap((t) => [
            startOfDay(new Date(t.createdAt || now)),
            startOfDay(new Date(t.due_date || now)),
        ]);
        if (project?.start_date) dates.push(startOfDay(new Date(project.start_date)));
        if (project?.end_date) dates.push(startOfDay(new Date(project.end_date)));
        dates.push(now);

        const minMs = Math.min(...dates.map((d) => d.getTime()));
        const maxMs = Math.max(...dates.map((d) => d.getTime()));

        const start = addDays(new Date(minMs), -1);
        const end = addDays(new Date(maxMs), 2);
        const span = Math.max(7, differenceInCalendarDays(end, start));

        const tickCount = Math.min(8, span);
        const tickStep = Math.max(1, Math.floor(span / tickCount));
        const generatedTicks = [];
        for (let d = 0; d <= span; d += tickStep) {
            generatedTicks.push({
                label: format(addDays(start, d), "MMM d"),
                pct: (d / span) * 100,
            });
        }

        const mappedBars = [...tasks]
            .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
            .map((task) => {
                const tStart = startOfDay(new Date(task.createdAt || now));
                const tEnd = startOfDay(new Date(task.due_date || now));
                const rawStart = differenceInCalendarDays(tStart, start);
                const rawEnd = differenceInCalendarDays(tEnd, start);
                const leftDays = Math.max(0, Math.min(rawStart, rawEnd));
                const rightDays = Math.max(leftDays + 1, Math.max(rawStart, rawEnd) + 1);
                const isOverdue = task.status !== "DONE" && new Date(task.due_date) < new Date();
                return {
                    task,
                    leftPct: (leftDays / span) * 100,
                    widthPct: Math.max(3, ((rightDays - leftDays) / span) * 100),
                    isOverdue,
                };
            });

        const barIndexById = new Map();
        mappedBars.forEach((b, idx) => barIndexById.set(b.task.id, idx));

        const links = [];
        mappedBars.forEach((targetBar, targetIdx) => {
            for (const dep of targetBar.task.dependencies || []) {
                const sourceIdx = barIndexById.get(dep.dependsOnTaskId);
                if (sourceIdx === undefined) continue;
                const sourceBar = mappedBars[sourceIdx];
                links.push({
                    key: `${dep.dependsOnTaskId}->${targetBar.task.id}`,
                    sourceIdx,
                    targetIdx,
                    x1Pct: sourceBar.leftPct + sourceBar.widthPct,
                    x2Pct: targetBar.leftPct,
                });
            }
        });

        const todayOffset = (differenceInCalendarDays(now, start) / span) * 100;

        return {
            startDate: start,
            totalDays: span,
            ticks: generatedTicks,
            bars: mappedBars,
            links,
            todayOffsetPct: todayOffset >= 0 && todayOffset <= 100 ? todayOffset : null,
        };
    }, [project, tasks]);

    if (!tasks || tasks.length === 0) {
        return (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-12 text-center">
                <GanttChartIcon className="size-8 mx-auto text-zinc-400 mb-3" />
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Add tasks with due dates to visualize your project timeline.
                </p>
            </div>
        );
    }

    return (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <GanttChartIcon className="size-4 text-indigo-500" />
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Project Timeline ({totalDays} days)
                    </h2>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {Object.entries(STATUS_BAR_COLORS).map(([status, cls]) => (
                        <span key={status} className="inline-flex items-center gap-1">
                            <span className={`size-2 rounded-full ${cls}`} />
                            {status.replace("_", " ")}
                        </span>
                    ))}
                </div>
            </div>

            <div className="overflow-x-auto">
                <div className="min-w-[720px]">
                    {/* Time Header */}
                    <div className="grid grid-cols-[240px_1fr] border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <div className="px-4 py-2 font-medium border-r border-zinc-200 dark:border-zinc-800">
                            Task
                        </div>
                        <div className="relative h-8">
                            {ticks.map((tick, idx) => (
                                <span
                                    key={idx}
                                    className="absolute top-2 -translate-x-1/2 whitespace-nowrap"
                                    style={{ left: `${tick.pct}%` }}
                                >
                                    {tick.label}
                                </span>
                            ))}
                        </div>
                    </div>

                    {/* Rows */}
                    <div className="relative divide-y divide-zinc-200 dark:divide-zinc-800">
                        {links.length > 0 && (
                            <svg
                                className="pointer-events-none absolute top-0 right-0 bottom-0 z-10"
                                style={{ left: "240px", width: "calc(100% - 240px)", height: `${bars.length * 48}px` }}
                                viewBox={`0 0 100 ${bars.length * 48}`}
                                preserveAspectRatio="none"
                            >
                                {links.map((link) => {
                                    const y1 = link.sourceIdx * 48 + 24;
                                    const y2 = link.targetIdx * 48 + 24;
                                    const midX = (link.x1Pct + link.x2Pct) / 2;
                                    const d = `M ${link.x1Pct} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${link.x2Pct} ${y2}`;
                                    return (
                                        <path
                                            key={link.key}
                                            d={d}
                                            fill="none"
                                            stroke="#f59e0b"
                                            strokeWidth="0.6"
                                            strokeDasharray="1.5 1"
                                            opacity="0.85"
                                        />
                                    );
                                })}
                            </svg>
                        )}
                        {bars.map(({ task, leftPct, widthPct, isOverdue }) => (
                            <div
                                key={task.id}
                                onClick={() => navigate(`/taskDetails?projectId=${task.projectId}&taskId=${task.id}`)}
                                className="grid grid-cols-[240px_1fr] items-center hover:bg-zinc-50 dark:hover:bg-zinc-800/40 cursor-pointer transition-colors"
                            >
                                <div className="px-4 py-3 border-r border-zinc-200 dark:border-zinc-800 min-w-0">
                                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                        {task.title}
                                    </p>
                                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                        {task.assignee?.name || "Unassigned"} · due {format(new Date(task.due_date), "MMM d")}
                                    </p>
                                </div>
                                <div className="relative h-12 px-1">
                                    {todayOffsetPct !== null && (
                                        <div
                                            className="absolute top-0 bottom-0 w-px bg-red-500/70 z-0"
                                            style={{ left: `${todayOffsetPct}%` }}
                                            title={`Today (${format(new Date(), "MMM d")})`}
                                        />
                                    )}
                                    <div
                                        className={`absolute top-1/2 -translate-y-1/2 h-6 rounded-md px-2 flex items-center text-[10px] font-medium text-white shadow-sm overflow-hidden whitespace-nowrap ${
                                            STATUS_BAR_COLORS[task.status] || "bg-zinc-500"
                                        } ${isOverdue ? "ring-2 ring-red-500" : ""}`}
                                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                        title={`${task.title} (${task.status.replace("_", " ")}) — due ${format(new Date(task.due_date), "PP")}`}
                                    >
                                        {widthPct > 10 ? task.title : ""}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            <div className="px-4 py-2 text-[11px] text-zinc-400 border-t border-zinc-200 dark:border-zinc-800 flex justify-between">
                <span>Window starts {format(startDate, "MMM d, yyyy")}</span>
                <span className="text-red-500/80">Red line = Today</span>
            </div>
        </div>
    );
}
