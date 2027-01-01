import { format } from "date-fns";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { useEffect, useState, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarIcon, CheckCircle2Icon, HistoryIcon, MessageCircle, PenIcon, PencilIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { useAuth, useUser } from "@clerk/clerk-react";
import api from "../configs/api";
import EditTaskDialog from "../components/EditTaskDialog";
import AiRiskBadge from "../components/AiRiskBadge";
import SubtasksPanel from "../components/SubtasksPanel";
import AttachmentsPanel from "../components/AttachmentsPanel";
import TimeTrackingPanel from "../components/TimeTrackingPanel";
import TaskAssigneesDepsPanel from "../components/TaskAssigneesDepsPanel";
import { deleteTask } from "../features/workspaceSlice";
import { connectSocket } from "../configs/socket";

const TaskDetails = () => {

    const [searchParams] = useSearchParams();
    const projectId = searchParams.get("projectId");
    const taskId = searchParams.get("taskId");

    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { user } = useUser();
    const { getToken } = useAuth();
    const [task, setTask] = useState(null);
    const [project, setProject] = useState(null);
    const [comments, setComments] = useState([]);
    const [activities, setActivities] = useState([]);
    const [newComment, setNewComment] = useState("");
    const [loading, setLoading] = useState(true);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [delayRisk, setDelayRisk] = useState(null);

    const { currentWorkspace } = useSelector((state) => state.workspace);

    const fetchComments = useCallback(async () => {
        if (!taskId) return;
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/comments/${taskId}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setComments(data.comments || []);
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    }, [taskId, getToken]);

    const fetchActivities = useCallback(async () => {
        if (!taskId) return;
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/tasks/${taskId}/activity`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setActivities(data.activities || []);
        } catch {
            // Silently ignore if activity endpoint is unavailable
        }
    }, [taskId, getToken]);

    const renderCommentContent = (content) => {
        const parts = String(content || "").split(/(@[a-zA-Z0-9._-]+)/g);
        return parts.map((part, idx) =>
            part.startsWith("@") ? (
                <span key={idx} className="font-medium text-indigo-600 dark:text-indigo-400">
                    {part}
                </span>
            ) : (
                part
            )
        );
    };

    const fetchTaskDetails = useCallback(() => {
        setLoading(true);
        if (!projectId || !taskId || !currentWorkspace) {
            setLoading(false);
            return;
        }

        const proj = currentWorkspace.projects.find((p) => p.id === projectId);
        if (!proj) {
            setLoading(false);
            return;
        }

        const tsk = proj.tasks.find((t) => t.id === taskId);
        if (!tsk) {
            setLoading(false);
            return;
        }

        setTask(tsk);
        setProject(proj);
        setLoading(false);
    }, [projectId, taskId, currentWorkspace]);

    const handleDeleteTask = async () => {
        if (!window.confirm("Are you sure you want to delete this task?")) return;
        try {
            toast.loading("Deleting task...");
            const token = await getToken();
            await api.post(
                "/api/tasks/delete",
                { tasksIds: [task.id] },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            dispatch(deleteTask([task.id]));
            toast.dismissAll();
            toast.success("Task deleted successfully");
            navigate(`/projectsDetail?id=${projectId}&tab=tasks`);
        } catch (error) {
            toast.dismissAll();
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const handleAddComment = async () => {
        if (!newComment.trim()) return;

        try {
            toast.loading("Adding comment...");
            const token = await getToken();

            const { data } = await api.post(
                "/api/comments",
                { taskId: task.id, content: newComment },
                { headers: { Authorization: `Bearer ${token}` } }
            );

            setComments((prev) => [...prev, data.comment]);
            setNewComment("");
            fetchActivities();
            toast.dismissAll();
            toast.success("Comment added.");
        } catch (error) {
            toast.dismissAll();
            toast.error(error?.response?.data?.message || error.message);
            console.error(error);
        }
    };

    useEffect(() => { fetchTaskDetails(); }, [fetchTaskDetails]);

    useEffect(() => {
        let active = true;
        const loadTaskRisk = async () => {
            if (!currentWorkspace?.id || !projectId || !taskId) return;
            try {
                const token = await getToken();
                const { data } = await api.post(
                    `/api/ai/workspace/${currentWorkspace.id}/delay-predictions`,
                    { projectId },
                    { headers: { Authorization: `Bearer ${token}` } }
                );
                if (!active) return;
                const match = (data?.predictions || []).find((p) => p.task_id === taskId) || null;
                setDelayRisk(match);
            } catch {
                // Gracefully omit when AI service is unavailable
            }
        };
        loadTaskRisk();
        return () => {
            active = false;
        };
    }, [currentWorkspace?.id, projectId, taskId, getToken]);

    useEffect(() => {
        if (taskId && task) {
            fetchComments();
            fetchActivities();

            let mounted = true;
            let activeSocket = null;
            const onCommentCreated = (payload) => {
                if (payload?.taskId !== taskId || !payload?.comment) return;
                setComments((prev) =>
                    prev.some((c) => c.id === payload.comment.id)
                        ? prev
                        : [...prev, payload.comment]
                );
                fetchActivities();
            };

            connectSocket(getToken).then((socket) => {
                if (!mounted || !socket) return;
                activeSocket = socket;
                socket.on("comment:created", onCommentCreated);
            });

            const interval = setInterval(() => {
                fetchComments();
                fetchActivities();
            }, 60000);
            return () => {
                mounted = false;
                clearInterval(interval);
                if (activeSocket) activeSocket.off("comment:created", onCommentCreated);
            };
        }
    }, [taskId, task, fetchComments, fetchActivities, getToken]);

    if (loading) return <div className="text-gray-500 dark:text-zinc-400 px-4 py-6">Loading task details...</div>;
    if (!task) return <div className="text-red-500 px-4 py-6">Task not found.</div>;

    return (
        <div className="flex flex-col-reverse lg:flex-row gap-6 sm:p-4 text-gray-900 dark:text-zinc-100 max-w-6xl mx-auto">
            {/* Left: Comments / Chatbox */}
            <div className="w-full lg:w-2/3">
                <div className="p-5 rounded-md  border border-gray-300 dark:border-zinc-800  flex flex-col lg:h-[80vh]">
                    <h2 className="text-base font-semibold flex items-center gap-2 mb-4 text-gray-900 dark:text-white">
                        <MessageCircle className="size-5" /> Task Discussion ({comments.length})
                    </h2>

                    <div className="flex-1 md:overflow-y-scroll no-scrollbar">
                        {comments.length > 0 ? (
                            <div className="flex flex-col gap-4 mb-6 mr-2">
                                {comments.map((comment) => (
                                    <div key={comment.id} className={`sm:max-w-4/5 dark:bg-gradient-to-br dark:from-zinc-800 dark:to-zinc-900 border border-gray-300 dark:border-zinc-700 p-3 rounded-md ${comment.user.id === user?.id ? "ml-auto" : "mr-auto"}`} >
                                        <div className="flex items-center gap-2 mb-1 text-sm text-gray-500 dark:text-zinc-400">
                                            <img src={comment.user.image} alt="avatar" className="size-5 rounded-full" />
                                            <span className="font-medium text-gray-900 dark:text-white">{comment.user.name}</span>
                                            <span className="text-xs text-gray-400 dark:text-zinc-600">
                                                • {format(new Date(comment.createdAt), "dd MMM yyyy, HH:mm")}
                                            </span>
                                        </div>
                                        <p className="text-sm text-gray-900 dark:text-zinc-200">{renderCommentContent(comment.content)}</p>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-gray-600 dark:text-zinc-500 mb-4 text-sm">No comments yet. Be the first!</p>
                        )}
                    </div>

                    {/* Add Comment */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-end gap-3">
                        <textarea
                            value={newComment}
                            onChange={(e) => setNewComment(e.target.value)}
                            placeholder="Write a comment... (type @name to mention a teammate)"
                            className="w-full dark:bg-zinc-800 border border-gray-300 dark:border-zinc-700 rounded-md p-2 text-sm text-gray-900 dark:text-zinc-200 resize-none focus:outline-none focus:ring-1 focus:ring-blue-600"
                            rows={3}
                        />
                        <button onClick={handleAddComment} className="bg-gradient-to-l from-blue-500 to-blue-600 transition-colors text-white text-sm px-5 py-2 rounded " >
                            Post
                        </button>
                    </div>
                </div>
            </div>

            {/* Right: Task + Project Info */}
            <div className="w-full lg:w-1/2 flex flex-col gap-6">
                {/* Task Info */}
                <div className="p-5 rounded-md bg-white dark:bg-zinc-900 border border-gray-300 dark:border-zinc-800 ">
                    <div className="mb-3">
                        <div className="flex items-start justify-between gap-3">
                            <h1 className="text-lg font-medium text-gray-900 dark:text-zinc-100">{task.title}</h1>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setIsEditOpen(true)}
                                    className="p-1.5 rounded border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                                    title="Edit task"
                                >
                                    <PencilIcon className="size-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDeleteTask}
                                    className="p-1.5 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition"
                                    title="Delete task"
                                >
                                    <Trash2Icon className="size-3.5" />
                                </button>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                            <span className="px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-zinc-300 text-xs">
                                {task.status}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-blue-200 dark:bg-blue-900 text-blue-900 dark:text-blue-300 text-xs">
                                {task.type}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-green-200 dark:bg-emerald-900 text-green-900 dark:text-emerald-300 text-xs">
                                {task.priority}
                            </span>
                            {delayRisk && (
                                <AiRiskBadge
                                    riskLevel={delayRisk.risk_level}
                                    probability={delayRisk.delay_probability}
                                    isSynthetic={delayRisk.is_synthetic_model}
                                />
                            )}
                        </div>
                    </div>

                    {task.description && (
                        <p className="text-sm text-gray-600 dark:text-zinc-400 leading-relaxed mb-4">{task.description}</p>
                    )}

                    <hr className="border-zinc-200 dark:border-zinc-700 my-3" />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-gray-700 dark:text-zinc-300">
                        <div className="flex items-center gap-2">
                            <img src={task.assignee?.image} className="size-5 rounded-full" alt="avatar" />
                            {task.assignee?.name || "Unassigned"}
                        </div>
                        <div className="flex items-center gap-2">
                            <CalendarIcon className="size-4 text-gray-500 dark:text-zinc-500" />
                            Due : {format(new Date(task.due_date), "dd MMM yyyy")}
                        </div>
                        {task.status === "DONE" && task.completedAt && (
                            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 sm:col-span-2">
                                <CheckCircle2Icon className="size-4" />
                                Completed : {format(new Date(task.completedAt), "dd MMM yyyy, HH:mm")}
                            </div>
                        )}
                    </div>
                </div>

                {/* Co-Assignees, Dependencies, Subtasks, Attachments & Time Tracking */}
                <TaskAssigneesDepsPanel task={task} project={project} />
                <SubtasksPanel taskId={task.id} />
                <AttachmentsPanel taskId={task.id} />
                <TimeTrackingPanel taskId={task.id} />

                {/* Project Info */}
                {delayRisk && (
                    <div className="p-4 rounded-md bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-gray-300 dark:border-zinc-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium flex items-center gap-1.5">
                                <SparklesIcon className="size-4 text-indigo-500" />
                                AI Delay Risk Assessment
                            </p>
                            <AiRiskBadge
                                riskLevel={delayRisk.risk_level}
                                probability={delayRisk.delay_probability}
                                isSynthetic={delayRisk.is_synthetic_model}
                                compact
                            />
                        </div>
                        {delayRisk.contributing_factors?.length > 0 && (
                            <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                                {delayRisk.contributing_factors.map((f) => (
                                    <li key={f.feature} className="flex justify-between gap-2">
                                        <span>{f.label}</span>
                                        <span className="font-medium text-zinc-800 dark:text-zinc-200">{String(f.value)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {delayRisk.is_synthetic_model && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                                Estimated using initial synthetic ML model ({delayRisk.model_version}).
                            </p>
                        )}
                    </div>
                )}
                {project && (
                    <div className="p-4 rounded-md bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-gray-300 dark:border-zinc-800 ">
                        <p className="text-xl font-medium mb-4">Project Details</p>
                        <h2 className="text-gray-900 dark:text-zinc-100 flex items-center gap-2"> <PenIcon className="size-4" /> {project.name}</h2>
                        {project.start_date && (
                            <p className="text-xs mt-3">Project Start Date: {format(new Date(project.start_date), "dd MMM yyyy")}</p>
                        )}
                        <div className="flex flex-wrap gap-4 text-sm text-gray-500 dark:text-zinc-400 mt-3">
                            <span>Status: {project.status}</span>
                            <span>Priority: {project.priority}</span>
                            <span>Progress: {project.progress}%</span>
                        </div>
                    </div>
                )}

                {/* Task Activity Timeline */}
                <div className="p-4 rounded-md bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-gray-300 dark:border-zinc-800">
                    <p className="text-sm font-medium flex items-center gap-1.5 mb-3">
                        <HistoryIcon className="size-4 text-zinc-500" />
                        Activity ({activities.length})
                    </p>
                    {activities.length === 0 ? (
                        <p className="text-xs text-gray-500 dark:text-zinc-500">No activity recorded yet.</p>
                    ) : (
                        <ul className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                            {activities.map((item) => (
                                <li key={item.id} className="flex items-start gap-2 text-xs">
                                    {item.user?.image ? (
                                        <img src={item.user.image} alt="" className="size-4 rounded-full mt-0.5 shrink-0" />
                                    ) : (
                                        <span className="size-4 rounded-full bg-zinc-200 dark:bg-zinc-700 text-[9px] flex items-center justify-center mt-0.5 shrink-0">
                                            {(item.user?.name || "U")[0]}
                                        </span>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-gray-800 dark:text-zinc-200">
                                            <span className="font-medium">{item.user?.name || "Someone"}</span>{" "}
                                            {item.message}
                                        </p>
                                        <p className="text-[10px] text-gray-400 dark:text-zinc-500">
                                            {format(new Date(item.createdAt), "dd MMM yyyy, HH:mm")}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            <EditTaskDialog isOpen={isEditOpen} setIsOpen={setIsEditOpen} task={task} project={project} />
        </div>
    );
};

export default TaskDetails;
