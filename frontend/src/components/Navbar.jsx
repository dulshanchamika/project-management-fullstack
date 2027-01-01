import { useEffect, useMemo, useRef, useState } from 'react'
import { SearchIcon, PanelLeft, MoonIcon, SunIcon, FolderOpenIcon, CheckSquareIcon, XIcon } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { toggleTheme } from '../features/themeSlice'
import { UserButton } from '@clerk/clerk-react'

const statusStyles = {
    PLANNING: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200',
    ACTIVE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    ON_HOLD: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    COMPLETED: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    CANCELLED: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
    TODO: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200',
    IN_PROGRESS: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    DONE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
}

const Navbar = ({ setIsSidebarOpen }) => {

    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { theme } = useSelector((state) => state.theme);
    const currentWorkspace = useSelector((state) => state.workspace?.currentWorkspace || null);

    const [query, setQuery] = useState('');
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const searchRef = useRef(null);

    const results = useMemo(() => {
        const trimmed = query.trim().toLowerCase();
        if (!trimmed || !currentWorkspace) return { projects: [], tasks: [] };

        const projects = (currentWorkspace.projects || [])
            .filter(
                (p) =>
                    p.name?.toLowerCase().includes(trimmed) ||
                    p.description?.toLowerCase().includes(trimmed)
            )
            .slice(0, 5);

        const tasks = (currentWorkspace.projects || [])
            .flatMap((p) => (p.tasks || []).map((t) => ({ ...t, projectName: p.name })))
            .filter(
                (t) =>
                    t.title?.toLowerCase().includes(trimmed) ||
                    t.description?.toLowerCase().includes(trimmed) ||
                    t.assignee?.name?.toLowerCase().includes(trimmed)
            )
            .slice(0, 6);

        return { projects, tasks };
    }, [query, currentWorkspace]);

    const hasResults = results.projects.length > 0 || results.tasks.length > 0;

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (searchRef.current && !searchRef.current.contains(event.target)) {
                setIsSearchOpen(false);
            }
        };
        const handleEscape = (event) => {
            if (event.key === 'Escape') {
                setIsSearchOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEscape);
        };
    }, []);

    const handleSelectProject = (projectId) => {
        setIsSearchOpen(false);
        setQuery('');
        navigate(`/projectsDetail?id=${projectId}&tab=tasks`);
    };

    const handleSelectTask = (task) => {
        setIsSearchOpen(false);
        setQuery('');
        navigate(`/taskDetails?projectId=${task.projectId}&taskId=${task.id}`);
    };

    return (
        <div className="w-full bg-white dark:bg-zinc-900 border-b border-gray-200 dark:border-zinc-800 px-6 xl:px-16 py-3 flex-shrink-0">
            <div className="flex items-center justify-between max-w-6xl mx-auto gap-4">
                {/* Left section */}
                <div className="flex items-center gap-4 min-w-0 flex-1">
                    {/* Sidebar Trigger */}
                    <button onClick={() => setIsSidebarOpen((prev) => !prev)} className="sm:hidden p-2 rounded-lg transition-colors text-gray-700 dark:text-white hover:bg-gray-100 dark:hover:bg-zinc-800" aria-label="Toggle sidebar">
                        <PanelLeft size={20} />
                    </button>

                    {/* Global Search Input */}
                    <div ref={searchRef} className="relative flex-1 max-w-sm">
                        <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-zinc-400 size-3.5" />
                        <input
                            type="text"
                            value={query}
                            onFocus={() => setIsSearchOpen(true)}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setIsSearchOpen(true);
                            }}
                            placeholder="Search projects, tasks..."
                            className="pl-8 pr-8 py-2 w-full bg-white dark:bg-zinc-900 border border-gray-300 dark:border-zinc-700 rounded-md text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 transition"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-zinc-200"
                                aria-label="Clear search"
                            >
                                <XIcon className="size-3.5" />
                            </button>
                        )}

                        {isSearchOpen && query.trim() && (
                            <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 rounded-lg shadow-xl overflow-hidden max-h-96 overflow-y-auto">
                                {!hasResults ? (
                                    <p className="px-4 py-6 text-center text-sm text-gray-500 dark:text-zinc-400">
                                        No results for &ldquo;{query.trim()}&rdquo;
                                    </p>
                                ) : (
                                    <div className="py-1.5">
                                        {results.projects.length > 0 && (
                                            <div>
                                                <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
                                                    Projects
                                                </p>
                                                {results.projects.map((project) => (
                                                    <button
                                                        key={project.id}
                                                        type="button"
                                                        onClick={() => handleSelectProject(project.id)}
                                                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <FolderOpenIcon className="size-4 text-indigo-500 shrink-0" />
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{project.name}</p>
                                                                {project.description && (
                                                                    <p className="text-xs text-gray-500 dark:text-zinc-400 truncate">{project.description}</p>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${statusStyles[project.status] || ''}`}>
                                                            {project.status.replace('_', ' ')}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        {results.tasks.length > 0 && (
                                            <div className={results.projects.length > 0 ? 'mt-1 pt-1 border-t border-gray-200 dark:border-zinc-800' : ''}>
                                                <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
                                                    Tasks
                                                </p>
                                                {results.tasks.map((task) => (
                                                    <button
                                                        key={task.id}
                                                        type="button"
                                                        onClick={() => handleSelectTask(task)}
                                                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <CheckSquareIcon className="size-4 text-emerald-500 shrink-0" />
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{task.title}</p>
                                                                <p className="text-xs text-gray-500 dark:text-zinc-400 truncate">
                                                                    {task.projectName}{task.assignee?.name ? ` • ${task.assignee.name}` : ''}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${statusStyles[task.status] || ''}`}>
                                                            {task.status.replace('_', ' ')}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right section */}
                <div className="flex items-center gap-3">
                    {/* Theme Toggle */}
                    <button onClick={() => dispatch(toggleTheme())} className="size-8 flex items-center justify-center bg-white dark:bg-zinc-800 shadow rounded-lg transition hover:scale-105 active:scale-95" aria-label="Toggle theme">
                        {
                            theme === "light"
                                ? (<MoonIcon className="size-4 text-gray-800 dark:text-gray-200" />)
                                : (<SunIcon className="size-4 text-yellow-400" />)
                        }
                    </button>

                    {/* User Button */}
                    <UserButton />
                </div>
            </div>
        </div>
    )
}

export default Navbar
