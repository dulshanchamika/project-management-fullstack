import { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@clerk/clerk-react";
import { format } from "date-fns";
import toast from "react-hot-toast";
import { Bug, CalendarIcon, GitCommit, MessageSquare, Square, Zap, GripVertical } from "lucide-react";
import api from "../configs/api";
import { updateTask } from "../features/workspaceSlice";

const COLUMNS = [
    { key: "TODO", label: "To Do", dot: "bg-zinc-400", badge: "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200" },
    { key: "IN_PROGRESS", label: "In Progress", dot: "bg-amber-500", badge: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
    { key: "IN_REVIEW", label: "In Review", dot: "bg-blue-500", badge: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300" },
    { key: "TESTING", label: "Testing", dot: "bg-purple-500", badge: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300" },
    { key: "DONE", label: "Done", dot: "bg-emerald-500", badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
];

const TYPE_ICONS = {
    BUG: { icon: Bug, color: "text-red-500 dark:text-red-400" },
    FEATURE: { icon: Zap, color: "text-blue-500 dark:text-blue-400" },
    TASK: { icon: Square, color: "text-green-500 dark:text-green-400" },
    IMPROVEMENT: { icon: GitCommit, color: "text-purple-500 dark:text-purple-400" },
    OTHER: { icon: MessageSquare, color: "text-amber-500 dark:text-amber-400" },
};

const PRIORITY_BADGES = {
    LOW: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
    MEDIUM: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    HIGH: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
};

const ProjectKanban = ({ tasks }) => {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { getToken } = useAuth();

    const [draggedTaskId, setDraggedTaskId] = useState(null);
    const [dragOverColumn, setDragOverColumn] = useState(null);

    const handleDragStart = (e, taskId) => {
        setDraggedTaskId(taskId);
        e.dataTransfer.setData("text/plain", taskId);
        e.dataTransfer.effectAllowed = "move";
    };

    const handleDragOver = (e, columnKey) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (dragOverColumn !== columnKey) {
            setDragOverColumn(columnKey);
        }
    };

    const handleDragLeave = () => {
        setDragOverColumn(null);
    };

    const handleDrop = async (e, newStatus) => {
        e.preventDefault();
        const taskId = e.dataTransfer.getData("text/plain") || draggedTaskId;
        setDraggedTaskId(null);
        setDragOverColumn(null);

        const task = tasks.find((t) => t.id === taskId);
        if (!task || task.status === newStatus) return;

        // Optimistic update
        dispatch(updateTask({ ...task, status: newStatus }));

        try {
            const token = await getToken();
            const { data } = await api.put(
                `/api/tasks/${taskId}`,
                { status: newStatus },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            dispatch(updateTask(data.task));
            toast.success(`Moved to ${COLUMNS.find((c) => c.key === newStatus)?.label || newStatus}`);
        } catch (error) {
            // Rollback on failure
            dispatch(updateTask(task));
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    return (
        <div className="flex gap-4 overflow-x-auto pb-3 snap-x">
            {COLUMNS.map((col) => {
                const colTasks = tasks.filter((t) => t.status === col.key);
                const isActive = dragOverColumn === col.key;

                return (
                    <div
                        key={col.key}
                        onDragOver={(e) => handleDragOver(e, col.key)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, col.key)}
                        className={`flex flex-col rounded-xl border p-3.5 min-h-[380px] min-w-[260px] flex-1 snap-start transition-colors ${
                            isActive
                                ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20"
                                : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40"
                        }`}
                    >
                        <div className="flex items-center justify-between mb-3 px-1">
                            <div className="flex items-center gap-2">
                                <span className={`size-2.5 rounded-full ${col.dot}`} />
                                <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{col.label}</h3>
                            </div>
                            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${col.badge}`}>
                                {colTasks.length}
                            </span>
                        </div>

                        <div className="flex flex-col gap-3 flex-1">
                            {colTasks.length === 0 ? (
                                <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-400 dark:text-zinc-500 p-4 text-center">
                                    Drop tasks here
                                </div>
                            ) : (
                                colTasks.map((task) => {
                                    const TypeIcon = TYPE_ICONS[task.type]?.icon || Square;
                                    const typeColor = TYPE_ICONS[task.type]?.color || "text-zinc-500";
                                    const isDragging = draggedTaskId === task.id;
                                    const isOverdue = task.due_date && new Date(task.due_date) < new Date() && task.status !== "DONE";

                                    return (
                                        <div
                                            key={task.id}
                                            draggable
                                            onDragStart={(e) => handleDragStart(e, task.id)}
                                            onDragEnd={() => {
                                                setDraggedTaskId(null);
                                                setDragOverColumn(null);
                                            }}
                                            onClick={() => navigate(`/taskDetails?projectId=${task.projectId}&taskId=${task.id}`)}
                                            className={`group rounded-lg border bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-indigo-400 dark:hover:border-indigo-600 p-3.5 cursor-grab active:cursor-grabbing shadow-xs transition ${
                                                isDragging ? "opacity-50 scale-[0.98]" : ""
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2 mb-2">
                                                <h4 className="text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2">
                                                    {task.title}
                                                </h4>
                                                <GripVertical className="size-4 text-zinc-300 dark:text-zinc-600 group-hover:text-zinc-500 shrink-0 mt-0.5" />
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5 mb-3">
                                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                                                    <TypeIcon className={`size-3.5 ${typeColor}`} />
                                                    {task.type}
                                                </span>
                                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${PRIORITY_BADGES[task.priority] || ""}`}>
                                                    {task.priority}
                                                </span>
                                            </div>

                                            <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    {task.assignee?.image ? (
                                                        <img src={task.assignee.image} alt={task.assignee.name} className="size-5 rounded-full shrink-0" />
                                                    ) : (
                                                        <span className="size-5 rounded-full bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-[10px] font-medium shrink-0">
                                                            {task.assignee?.name?.[0]?.toUpperCase() || "?"}
                                                        </span>
                                                    )}
                                                    <span className="truncate">{task.assignee?.name || "Unassigned"}</span>
                                                </div>

                                                {task.due_date && (
                                                    <span className={`inline-flex items-center gap-1 shrink-0 ${isOverdue ? "text-red-500 font-medium" : ""}`}>
                                                        <CalendarIcon className="size-3" />
                                                        {format(new Date(task.due_date), "MMM d")}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default ProjectKanban;
