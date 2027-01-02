import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { FolderOpenIcon, MessageSquareIcon } from "lucide-react";
import ProjectChat from "../components/ProjectChat";

export default function TeamChat() {
    const currentWorkspace = useSelector((state) => state.workspace?.currentWorkspace || null);
    const projects = useMemo(() => currentWorkspace?.projects || [], [currentWorkspace]);
    const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || "");

    useEffect(() => {
        if (projects.length > 0 && !projects.some((p) => p.id === selectedProjectId)) {
            setSelectedProjectId(projects[0].id);
        }
    }, [projects, selectedProjectId]);

    const selectedProject = projects.find((p) => p.id === selectedProjectId) || null;

    return (
        <div className="space-y-5 max-w-6xl mx-auto">
            <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                    <MessageSquareIcon className="size-5 text-indigo-500" />
                    Team Chat History
                </h1>
                <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1">
                    Browse and participate in live project discussions across {currentWorkspace?.name || "your workspace"}.
                </p>
            </div>

            {projects.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-12 text-center">
                    <FolderOpenIcon className="size-8 mx-auto text-zinc-400 mb-3" />
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Create a project first to start a team chat channel.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 items-start">
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-2.5 space-y-1">
                        <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            Project Channels ({projects.length})
                        </p>
                        {projects.map((proj) => {
                            const active = proj.id === selectedProject?.id;
                            return (
                                <button
                                    key={proj.id}
                                    type="button"
                                    onClick={() => setSelectedProjectId(proj.id)}
                                    className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors ${
                                        active
                                            ? "bg-indigo-600 text-white font-medium"
                                            : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                    }`}
                                >
                                    <span className="truncate"># {proj.name}</span>
                                    <span
                                        className={`text-[10px] px-1.5 py-0.5 rounded ${
                                            active
                                                ? "bg-white/20 text-white"
                                                : "bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                                        }`}
                                    >
                                        {proj.members?.length || 0}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div>{selectedProject && <ProjectChat project={selectedProject} />}</div>
                </div>
            )}
        </div>
    );
}
