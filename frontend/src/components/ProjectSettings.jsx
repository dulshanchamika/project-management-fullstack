import { format } from "date-fns";
import { Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@clerk/clerk-react";
import toast from "react-hot-toast";
import AddProjectMember from "./AddProjectMember";
import api from "../configs/api";
import { deleteProject, fetchWorkspaces, updateProject } from "../features/workspaceSlice";

export default function ProjectSettings({ project }) {

    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { getToken } = useAuth();
    const [isDeleting, setIsDeleting] = useState(false);

    const [formData, setFormData] = useState({
        name: "New Website Launch",
        description: "Initial launch for new web platform.",
        status: "PLANNING",
        priority: "MEDIUM",
        start_date: "2025-09-10",
        end_date: "2025-10-15",
        progress: 30,
    });

    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);
        toast.loading("Saving...");
        try {
            const { data } = await api.put("/api/projects", formData, {
                headers: { Authorization: `Bearer ${await getToken()}` },
            });
            setIsDialogOpen(false);
            dispatch(updateProject(data.project));
            dispatch(fetchWorkspaces({ getToken }));
            toast.dismissAll();
            toast.success(data.message);
        } catch (error) {
            toast.dismissAll();
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDeleteProject = async () => {
        const confirmed = window.confirm(
            `Are you sure you want to permanently delete "${project.name}" and all of its tasks and comments?`
        );
        if (!confirmed) return;

        setIsDeleting(true);
        toast.loading("Deleting project...");
        try {
            const { data } = await api.delete(`/api/projects/${project.id}`, {
                headers: { Authorization: `Bearer ${await getToken()}` },
            });
            dispatch(deleteProject(project.id));
            toast.dismissAll();
            toast.success(data.message || "Project deleted successfully");
            navigate("/projects");
        } catch (error) {
            toast.dismissAll();
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setIsDeleting(false);
        }
    };

    useEffect(() => {
        if (project) setFormData(project);
    }, [project]);

    const inputClasses = "w-full px-3 py-2 rounded mt-2 border text-sm dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-300";

    const cardClasses = "rounded-lg border p-6 not-dark:bg-white dark:bg-gradient-to-br dark:from-zinc-800/70 dark:to-zinc-900/50 border-zinc-300 dark:border-zinc-800";

    const labelClasses = "text-sm text-zinc-600 dark:text-zinc-400";

    return (
        <div className="grid lg:grid-cols-2 gap-8">
            {/* Project Details */}
            <div className={cardClasses}>
                <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-300 mb-4">Project Details</h2>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Name */}
                    <div className="space-y-2">
                        <label className={labelClasses}>Project Name</label>
                        <input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={inputClasses} required />
                    </div>

                    {/* Description */}
                    <div className="space-y-2">
                        <label className={labelClasses}>Description</label>
                        <textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className={inputClasses + " h-24"} />
                    </div>

                    {/* Status & Priority */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className={labelClasses}>Status</label>
                            <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={inputClasses} >
                                <option value="PLANNING">Planning</option>
                                <option value="ACTIVE">Active</option>
                                <option value="ON_HOLD">On Hold</option>
                                <option value="COMPLETED">Completed</option>
                                <option value="CANCELLED">Cancelled</option>
                            </select>
                        </div>

                        <div className="space-y-2">
                            <label className={labelClasses}>Priority</label>
                            <select value={formData.priority} onChange={(e) => setFormData({ ...formData, priority: e.target.value })} className={inputClasses} >
                                <option value="LOW">Low</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="HIGH">High</option>
                            </select>
                        </div>
                    </div>

                    {/* Timeline */}
                    <div className="space-y-4 grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className={labelClasses}>Start Date</label>
                            <input type="date" value={formData.start_date ? format(new Date(formData.start_date), "yyyy-MM-dd") : ""} onChange={(e) => setFormData({ ...formData, start_date: e.target.value ? new Date(e.target.value) : null })} className={inputClasses} />
                        </div>
                        <div className="space-y-2">
                            <label className={labelClasses}>End Date</label>
                            <input type="date" value={formData.end_date ? format(new Date(formData.end_date), "yyyy-MM-dd") : ""} onChange={(e) => setFormData({ ...formData, end_date: e.target.value ? new Date(e.target.value) : null })} className={inputClasses} />
                        </div>
                    </div>

                    {/* Budget (Optional) */}
                    <div className="space-y-2">
                        <label className={labelClasses}>Budget (optional)</label>
                        <input type="number" min="0" step="0.01" value={formData.budget ?? ""} onChange={(e) => setFormData({ ...formData, budget: e.target.value })} placeholder="e.g. 25000" className={inputClasses} />
                    </div>

                    {/* Progress */}
                    <div className="space-y-2">
                        <label className={labelClasses}>Progress: {formData.progress}%</label>
                        <input type="range" min="0" max="100" step="5" value={formData.progress} onChange={(e) => setFormData({ ...formData, progress: Number(e.target.value) })} className="w-full accent-blue-500 dark:accent-blue-400" />
                    </div>

                    {/* Save Button */}
                    <button type="submit" disabled={isSubmitting} className="ml-auto flex items-center text-sm justify-center gap-2 bg-gradient-to-br from-blue-500 to-blue-600 text-white px-4 py-2 rounded" >
                        <Save className="size-4" /> {isSubmitting ? "Saving..." : "Save Changes"}
                    </button>
                </form>
            </div>

            {/* Team Members */}
            <div className="space-y-6">
                <div className={cardClasses}>
                    <div className="flex items-center justify-between gap-4">
                        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-300 mb-4">
                            Team Members <span className="text-sm text-zinc-600 dark:text-zinc-400">({project.members.length})</span>
                        </h2>
                        <button type="button" onClick={() => setIsDialogOpen(true)} className="p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800" >
                            <Plus className="size-4 text-zinc-900 dark:text-zinc-300" />
                        </button>
                        <AddProjectMember isDialogOpen={isDialogOpen} setIsDialogOpen={setIsDialogOpen} />
                    </div>

                    {/* Member List */}
                    {project.members.length > 0 && (
                        <div className="space-y-2 mt-2 max-h-56 overflow-y-auto">
                            {project.members.map((member, index) => (
                                <div key={member.id || index} className="flex items-center justify-between gap-2 px-3 py-2 rounded dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-300" >
                                    <span className="truncate"> {member?.user?.email || "Unknown"} </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {project.team_lead === member.user.id && <span className="px-2 py-0.5 text-xs rounded-xs ring ring-zinc-200 dark:ring-zinc-600">Lead</span>}
                                        <select
                                            value={member.role || "MEMBER"}
                                            onChange={async (e) => {
                                                const newRole = e.target.value;
                                                try {
                                                    await api.patch(
                                                        `/api/projects/${project.id}/members/${member.id}/role`,
                                                        { role: newRole },
                                                        { headers: { Authorization: `Bearer ${await getToken()}` } }
                                                    );
                                                    toast.success("Member role updated");
                                                    dispatch(fetchWorkspaces({ getToken }));
                                                } catch (error) {
                                                    toast.error(error?.response?.data?.message || error.message);
                                                }
                                            }}
                                            className="text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-zinc-800 dark:text-zinc-200"
                                        >
                                            <option value="MANAGER">Manager</option>
                                            <option value="DEVELOPER">Developer</option>
                                            <option value="TESTER">Tester</option>
                                            <option value="DESIGNER">Designer</option>
                                            <option value="MEMBER">Member</option>
                                        </select>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Danger Zone */}
                <div className="rounded-lg border p-6 border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20">
                    <h2 className="text-lg font-medium text-red-700 dark:text-red-400 mb-1">Danger Zone</h2>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-4">
                        Deleting this project permanently removes all of its tasks, comments, and member assignments.
                    </p>
                    <button
                        type="button"
                        disabled={isDeleting}
                        onClick={handleDeleteProject}
                        className="flex items-center gap-2 text-sm px-4 py-2 rounded bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 transition"
                    >
                        <Trash2 className="size-4" />
                        {isDeleting ? "Deleting..." : "Delete Project"}
                    </button>
                </div>
            </div>
        </div>
    );
}
