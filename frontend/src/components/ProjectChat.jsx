import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth, useUser } from "@clerk/clerk-react";
import { format } from "date-fns";
import { MessageSquareIcon, SendIcon } from "lucide-react";
import toast from "react-hot-toast";
import api from "../configs/api";
import { connectSocket } from "../configs/socket";

const renderContent = (content) => {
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

export default function ProjectChat({ project }) {
    const { getToken } = useAuth();
    const { user } = useUser();
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState("");
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const bottomRef = useRef(null);

    const projectId = project?.id;

    const fetchMessages = useCallback(async () => {
        if (!projectId) return;
        try {
            const token = await getToken();
            const { data } = await api.get(`/api/projects/${projectId}/messages`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setMessages(data.messages || []);
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    }, [projectId, getToken]);

    useEffect(() => {
        setLoading(true);
        fetchMessages();
    }, [fetchMessages]);

    useEffect(() => {
        if (!projectId) return;
        let mounted = true;
        let activeSocket = null;

        const onMessage = (payload) => {
            if (payload?.projectId !== projectId || !payload?.message) return;
            setMessages((prev) =>
                prev.some((m) => m.id === payload.message.id)
                    ? prev
                    : [...prev, payload.message]
            );
        };

        connectSocket(getToken).then((socket) => {
            if (!mounted || !socket) return;
            activeSocket = socket;
            socket.emit("join:project", projectId);
            socket.on("project:message", onMessage);
        });

        return () => {
            mounted = false;
            if (activeSocket) {
                activeSocket.emit("leave:project", projectId);
                activeSocket.off("project:message", onMessage);
            }
        };
    }, [projectId, getToken]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages.length]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!draft.trim() || sending) return;
        setSending(true);
        try {
            const token = await getToken();
            const { data } = await api.post(
                `/api/projects/${projectId}/messages`,
                { content: draft.trim() },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setMessages((prev) =>
                prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
            );
            setDraft("");
        } catch (error) {
            toast.error(error?.response?.data?.message || error.message);
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 flex flex-col h-[540px]">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <MessageSquareIcon className="size-4 text-indigo-500" />
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {project?.name} — Team Chat
                    </h2>
                </div>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {project?.members?.length || 0} members · live
                </span>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {loading ? (
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-8">
                        Loading messages...
                    </p>
                ) : messages.length === 0 ? (
                    <div className="text-center py-14 text-sm text-zinc-500 dark:text-zinc-400">
                        No messages yet. Start a discussion with your team!
                        <p className="text-xs mt-1 text-zinc-400">
                            Tip: Use @name to mention and notify a teammate.
                        </p>
                    </div>
                ) : (
                    messages.map((msg) => {
                        const isMine = msg.user?.id === user?.id;
                        return (
                            <div
                                key={msg.id}
                                className={`flex flex-col max-w-[80%] ${isMine ? "ml-auto items-end" : "mr-auto items-start"}`}
                            >
                                <div className="flex items-center gap-1.5 mb-1 text-xs text-zinc-500 dark:text-zinc-400">
                                    {!isMine && msg.user?.image && (
                                        <img src={msg.user.image} alt="" className="size-4 rounded-full" />
                                    )}
                                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                        {isMine ? "You" : msg.user?.name || "Member"}
                                    </span>
                                    <span className="text-[10px]">
                                        {format(new Date(msg.createdAt), "MMM d, HH:mm")}
                                    </span>
                                </div>
                                <div
                                    className={`px-3.5 py-2 rounded-lg text-sm whitespace-pre-wrap break-words ${
                                        isMine
                                            ? "bg-indigo-600 text-white"
                                            : "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                                    }`}
                                >
                                    {isMine ? msg.content : renderContent(msg.content)}
                                </div>
                            </div>
                        );
                    })
                )}
                <div ref={bottomRef} />
            </div>

            <form
                onSubmit={handleSend}
                className="p-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
            >
                <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Message the team... (use @name to mention)"
                    className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                >
                    <SendIcon className="size-4" />
                    Send
                </button>
            </form>
        </div>
    );
}
