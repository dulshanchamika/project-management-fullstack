import { useState } from "react";
import { useDispatch } from "react-redux";
import { useAuth } from "@clerk/clerk-react";
import { Link2Icon, UsersIcon, XIcon } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";
import { updateTask } from "../features/workspaceSlice";

export default function TaskAssigneesDepsPanel({ task, project }) {
    const dispatch = useDispatch();
    const { getToken } = useAuth();
    const [selectedAssignee, setSelectedAssignee] = useState("");
    const [selectedDep, setSelectedDep] = useState("");

    const coAssignees = task?.assignees || [];
    const dependencies = task?.dependencies || [];
    const projectMembers = project?.members || [];
    const projectTasks = project?.tasks || [];

    const existingAssigneeIds = new Set([
        task?.assigneeId,
        ...coAssignees.map((a) => a.userId),
    ]);
    const availableMembers = projectMembers.filter((m) => !existingAssigneeIds.has(m.userId));

    const existingDepIds = new Set([
        task?.id,
        ...dependencies.map((d) => d.dependsOnTaskId),
    ]);
    const availableTasks = projectTasks.filter((t) => !existingDepIds.has(t.id));

    const handleAddAssignee = async (userId) => {
        if (!userId) return;
        try {
            const token = await getToken();
            const { data } = await api.post(
                `/api/tasks/${task.id}/assignees`,
                { assigneeId: userId },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            dispatch(updateTask(data.task));
            setSelectedAssignee("");
            toast.success("Co-assignee added");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const handleRemoveAssignee = async (userId) => {
        try {
            const token = await getToken();
            const { data } = await api.delete(
                `/api/tasks/${task.id}/assignees/${userId}`,
                { headers: { Authorization: `Bearer ${token}` } }
            );
            dispatch(updateTask(data.task));
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const handleAddDependency = async (dependsOnTaskId) => {
        if (!dependsOnTaskId) return;
        try {
            const token = await getToken();
            const { data } = await api.post(
                `/api/tasks/${task.id}/dependencies`,
                { dependsOnTaskId },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            dispatch(updateTask(data.task));
            setSelectedDep("");
            toast.success("Dependency added");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    const handleRemoveDependency = async (dependsOnTaskId) => {
        try {
            const token = await getToken();
            const { data } = await api.delete(
                `/api/tasks/${task.id}/dependencies/${dependsOnTaskId}`,
                { headers: { Authorization: `Bearer ${token}` } }
            );
            dispatch(updateTask(data.task));
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        }
    };

    return (
        <div className="p-5 rounded-md border border-gray-300 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-5">
            {/* Co-Assignees */}
            <div className="space-y-2.5">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-zinc-100 flex items-center gap-2">
                    <UsersIcon className="size-4 text-indigo-500" />
                    Co-Assignees ({coAssignees.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                    {coAssignees.length === 0 ? (
                        <p className="text-xs text-gray-500 dark:text-zinc-500">
                            No additional assignees yet.
                        </p>
                    ) : (
                        coAssignees.map((a) => (
                            <span
                                key={a.id || a.userId}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300"
                            >
                                {a.user?.image && (
                                    <img src={a.user.image} alt="" className="size-4 rounded-full" />
                                )}
                                {a.user?.name || a.user?.email}
                                <button
                                    type="button"
                                    onClick={() => handleRemoveAssignee(a.userId)}
                                    className="hover:text-red-500"
                                    title="Remove co-assignee"
                                >
                                    <XIcon className="size-3" />
                                </button>
                            </span>
                        ))
                    )}
                </div>
                {availableMembers.length > 0 && (
                    <select
                        value={selectedAssignee}
                        onChange={(e) => {
                            setSelectedAssignee(e.target.value);
                            handleAddAssignee(e.target.value);
                        }}
                        className="w-full rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-gray-800 dark:text-zinc-200"
                    >
                        <option value="">+ Add co-assignee...</option>
                        {availableMembers.map((m) => (
                            <option key={m.userId} value={m.userId}>
                                {m.user?.name || m.user?.email} ({m.role || "MEMBER"})
                            </option>
                        ))}
                    </select>
                )}
            </div>

            <hr className="border-gray-200 dark:border-zinc-800" />

            {/* Dependencies */}
            <div className="space-y-2.5">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-zinc-100 flex items-center gap-2">
                    <Link2Icon className="size-4 text-amber-500" />
                    Blocked By / Dependencies ({dependencies.length})
                </h2>
                <div className="space-y-1.5">
                    {dependencies.length === 0 ? (
                        <p className="text-xs text-gray-500 dark:text-zinc-500">
                            No blocking dependencies set.
                        </p>
                    ) : (
                        dependencies.map((d) => (
                            <div
                                key={d.id || d.dependsOnTaskId}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                            >
                                <span className="truncate text-zinc-800 dark:text-zinc-200">
                                    {d.dependsOn?.title || "Task"}
                                    <span className="ml-2 text-[10px] text-zinc-500">
                                        {d.dependsOn?.status?.replace("_", " ")}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => handleRemoveDependency(d.dependsOnTaskId)}
                                    className="text-zinc-400 hover:text-red-500 shrink-0"
                                    title="Remove dependency"
                                >
                                    <XIcon className="size-3.5" />
                                </button>
                            </div>
                        ))
                    )}
                </div>
                {availableTasks.length > 0 && (
                    <select
                        value={selectedDep}
                        onChange={(e) => {
                            setSelectedDep(e.target.value);
                            handleAddDependency(e.target.value);
                        }}
                        className="w-full rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-gray-800 dark:text-zinc-200"
                    >
                        <option value="">+ Depends on task...</option>
                        {availableTasks.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.title} ({t.status?.replace("_", " ")})
                            </option>
                        ))}
                    </select>
                )}
            </div>
        </div>
    );
}
