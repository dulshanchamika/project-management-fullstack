import { useState, useEffect, useRef } from 'react'
import Navbar from '../components/Navbar'
import Sidebar from '../components/Sidebar'
import { Outlet } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { loadTheme } from '../features/themeSlice'
import { fetchWorkspaces, addTask, updateTask, deleteTask, addProject, updateProject, deleteProject } from '../features/workspaceSlice'
import { Loader2Icon } from 'lucide-react'
import { useUser, SignIn, useAuth, CreateOrganization, useOrganizationList } from '@clerk/clerk-react'
import BrandLogo from '../components/BrandLogo'
import FloatingAiAssistant from '../components/FloatingAiAssistant'
import { connectSocket, disconnectSocket } from '../configs/socket'

const Layout = () => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false)
    const { loading, workspaces, currentWorkspace } = useSelector((state) => state.workspace)
    const dispatch = useDispatch()
    const { user, isLoaded } = useUser()
    const { getToken } = useAuth()
    const { userMemberships, isLoaded: orgsLoaded } = useOrganizationList({ userMemberships: true })
    const fetchedForRef = useRef(null)
    const activeWorkspaceId = currentWorkspace?.id || null

    const orgCount = userMemberships?.data?.length ?? 0

    // Initial load of theme
    useEffect(() => {
        dispatch(loadTheme())
    }, [dispatch])

    // Initial load of workspaces (and refetch when user creates/joins a new org in Clerk)
    useEffect(() => {
        if (!isLoaded || !user || !orgsLoaded) return
        const key = `${user.id}:${orgCount}`
        if (fetchedForRef.current !== key) {
            fetchedForRef.current = key
            dispatch(fetchWorkspaces({ getToken }))
        }
    }, [user, isLoaded, orgsLoaded, orgCount, dispatch, getToken])

    // Real-time Socket.IO subscription for active workspace
    useEffect(() => {
        if (!isLoaded || !user || !activeWorkspaceId) return
        let mounted = true
        let activeSocket = null

        const onTaskCreated = ({ task }) => { if (task) dispatch(addTask(task)) }
        const onTaskUpdated = ({ task }) => { if (task) dispatch(updateTask(task)) }
        const onTaskDeleted = ({ tasksIds }) => { if (tasksIds?.length) dispatch(deleteTask(tasksIds)) }
        const onProjectCreated = ({ project }) => { if (project) dispatch(addProject(project)) }
        const onProjectUpdated = ({ project }) => { if (project) dispatch(updateProject(project)) }
        const onProjectDeleted = ({ id }) => { if (id) dispatch(deleteProject(id)) }

        connectSocket(getToken).then((socket) => {
            if (!mounted || !socket) return
            activeSocket = socket
            socket.emit('join:workspace', activeWorkspaceId)
            socket.on('task:created', onTaskCreated)
            socket.on('task:updated', onTaskUpdated)
            socket.on('task:deleted', onTaskDeleted)
            socket.on('project:created', onProjectCreated)
            socket.on('project:updated', onProjectUpdated)
            socket.on('project:deleted', onProjectDeleted)
        })

        return () => {
            mounted = false
            if (activeSocket) {
                activeSocket.emit('leave:workspace', activeWorkspaceId)
                activeSocket.off('task:created', onTaskCreated)
                activeSocket.off('task:updated', onTaskUpdated)
                activeSocket.off('task:deleted', onTaskDeleted)
                activeSocket.off('project:created', onProjectCreated)
                activeSocket.off('project:updated', onProjectUpdated)
                activeSocket.off('project:deleted', onProjectDeleted)
            }
        }
    }, [isLoaded, user, activeWorkspaceId, dispatch, getToken])

    useEffect(() => {
        return () => {
            disconnectSocket()
        }
    }, [])

    if (!isLoaded) {
        return (
            <div className='flex items-center justify-center h-screen bg-white dark:bg-zinc-950'>
                <Loader2Icon className="size-7 text-blue-500 animate-spin" />
            </div>
        )
    }

    if (!user) {
        return (
            <div className='flex flex-col gap-6 justify-center items-center min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/60 dark:from-zinc-950 dark:via-zinc-950 dark:to-indigo-950/30 p-4'>
                <div className='flex items-center gap-3'>
                    <BrandLogo className='size-9' />
                    <div>
                        <h1 className='text-xl font-bold tracking-tight text-gray-900 dark:text-white leading-tight'>Nexora</h1>
                        <p className='text-xs text-gray-500 dark:text-zinc-400'>Plan, track, and ship together</p>
                    </div>
                </div>
                <SignIn />
            </div>
        )
    }

    if (loading || !orgsLoaded || fetchedForRef.current !== `${user.id}:${orgCount}`) return (
        <div className='flex items-center justify-center h-screen bg-white dark:bg-zinc-950'>
            <Loader2Icon className="size-7 text-blue-500 animate-spin" />
        </div>
    )

    if (user && workspaces.length === 0) {
        return (
            <div className='min-h-screen flex flex-col gap-6 justify-center items-center bg-gradient-to-br from-slate-50 via-white to-indigo-50/60 dark:from-zinc-950 dark:via-zinc-950 dark:to-indigo-950/30 p-4'>
                <div className='flex items-center gap-3'>
                    <BrandLogo className='size-9' />
                    <div>
                        <h1 className='text-xl font-bold tracking-tight text-gray-900 dark:text-white leading-tight'>Welcome to Nexora</h1>
                        <p className='text-xs text-gray-500 dark:text-zinc-400'>Create your first workspace to get started</p>
                    </div>
                </div>
                <CreateOrganization afterCreateOrganizationUrl="/" />
            </div>
        )
    }

    return (
        <div className="flex bg-white dark:bg-zinc-950 text-gray-900 dark:text-slate-100">
            <Sidebar isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} />
            <div className="flex-1 flex flex-col h-screen">
                <Navbar isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} />
                <div className="flex-1 h-full p-6 xl:p-10 xl:px-16 overflow-y-scroll">
                    <Outlet />
                </div>
            </div>
            <FloatingAiAssistant />
        </div>
    )
}

export default Layout
