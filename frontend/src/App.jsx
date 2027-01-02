import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { Loader2Icon } from "lucide-react";
import Layout from "./pages/Layout";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Projects = lazy(() => import("./pages/Projects"));
const Team = lazy(() => import("./pages/Team"));
const ProjectDetails = lazy(() => import("./pages/ProjectDetails"));
const TaskDetails = lazy(() => import("./pages/TaskDetails"));
const AiInsights = lazy(() => import("./pages/AiInsights"));
const AuditLogs = lazy(() => import("./pages/AuditLogs"));
const TeamChat = lazy(() => import("./pages/TeamChat"));

const PageLoader = () => (
    <div className="flex items-center justify-center py-20 text-gray-500 dark:text-zinc-400">
        <Loader2Icon className="size-6 animate-spin text-indigo-500" />
    </div>
);

const App = () => {
    return (
        <>
            <Toaster />
            <Routes>
                <Route path="/" element={<Layout />}>
                    <Route
                        index
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <Dashboard />
                            </Suspense>
                        }
                    />
                    <Route
                        path="team"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <Team />
                            </Suspense>
                        }
                    />
                    <Route
                        path="projects"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <Projects />
                            </Suspense>
                        }
                    />
                    <Route
                        path="projectsDetail"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <ProjectDetails />
                            </Suspense>
                        }
                    />
                    <Route
                        path="taskDetails"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <TaskDetails />
                            </Suspense>
                        }
                    />
                    <Route
                        path="ai-insights"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <AiInsights />
                            </Suspense>
                        }
                    />
                    <Route
                        path="audit-logs"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <AuditLogs />
                            </Suspense>
                        }
                    />
                    <Route
                        path="chat"
                        element={
                            <Suspense fallback={<PageLoader />}>
                                <TeamChat />
                            </Suspense>
                        }
                    />
                </Route>
            </Routes>
        </>
    );
};

export default App;
