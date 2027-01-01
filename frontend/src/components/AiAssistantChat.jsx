import { useState, useRef, useEffect } from "react";
import { useAuth } from "@clerk/clerk-react";
import { useSelector } from "react-redux";
import { Loader2Icon, SendIcon, SparklesIcon, BotIcon, UserIcon } from "lucide-react";
import api from "../configs/api";
import MarkdownText from "./MarkdownText";

const SUGGESTED_PROMPTS = [
    "Summarize this project's progress.",
    "Which tasks are overdue?",
    "Which team members are overloaded?",
    "What are the biggest project risks?",
    "What should the team prioritize?",
    "Generate a weekly project report.",
];

const AiAssistantChat = ({ projectId = null, compact = false }) => {
    const { getToken } = useAuth();
    const { currentWorkspace } = useSelector((state) => state.workspace);
    const [selectedProjectId, setSelectedProjectId] = useState(projectId || "");
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [messages, setMessages] = useState([
        {
            role: "assistant",
            content:
                "Hi! I'm Nexora AI. Ask me about overdue tasks, team workload, project risks, priorities, or a weekly summary based on your live workspace data.",
            provider: null,
        },
    ]);
    const endRef = useRef(null);

    useEffect(() => {
        if (projectId) setSelectedProjectId(projectId);
    }, [projectId]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, loading]);

    const sendQuestion = async (rawQuestion) => {
        const question = (rawQuestion ?? input).trim();
        if (!question || !currentWorkspace?.id || loading) return;

        const userMsg = { role: "user", content: question };
        const nextHistory = [...messages, userMsg].slice(-8);
        setMessages((prev) => [...prev, userMsg]);
        setInput("");
        setLoading(true);

        try {
            const token = await getToken();
            const { data } = await api.post(
                "/api/ai/assistant",
                {
                    workspaceId: currentWorkspace.id,
                    projectId: selectedProjectId || undefined,
                    question,
                    history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
                },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            setMessages((prev) => [
                ...prev,
                {
                    role: "assistant",
                    content: data.answer,
                    provider: data.provider,
                    model: data.model,
                    warning: data.warning,
                },
            ]);
        } catch (error) {
            setMessages((prev) => [
                ...prev,
                {
                    role: "assistant",
                    content:
                        error?.response?.data?.message ||
                        "Unable to reach the AI assistant right now. Please try again.",
                    provider: "error",
                },
            ]);
        } finally {
            setLoading(false);
        }
    };

    const projects = currentWorkspace?.projects || [];

    return (
        <div
            className={`flex flex-col border border-zinc-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-zinc-900 ${
                compact ? "h-[460px]" : "h-[600px]"
            }`}
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 min-w-0">
                    <SparklesIcon className="size-4 text-indigo-500 shrink-0" />
                    <span className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                        AI Project Assistant
                    </span>
                </div>
                {!projectId && projects.length > 0 && (
                    <select
                        value={selectedProjectId}
                        onChange={(e) => setSelectedProjectId(e.target.value)}
                        className="text-xs px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 outline-none max-w-44"
                    >
                        <option value="">All Projects</option>
                        {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                                {p.name}
                            </option>
                        ))}
                    </select>
                )}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((msg, idx) => (
                    <div
                        key={idx}
                        className={`flex gap-2.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                        {msg.role === "assistant" && (
                            <div className="size-7 rounded-full bg-indigo-100 dark:bg-indigo-950/70 flex items-center justify-center shrink-0">
                                <BotIcon className="size-4 text-indigo-600 dark:text-indigo-400" />
                            </div>
                        )}
                        <div
                            className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm ${
                                msg.role === "user"
                                    ? "bg-blue-600 text-white"
                                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                            }`}
                        >
                            {msg.role === "assistant" ? <MarkdownText content={msg.content} /> : msg.content}
                            {msg.provider && msg.provider !== "error" && (
                                <div className="mt-1.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                                    Source:{" "}
                                    {msg.provider === "gemini"
                                        ? `Gemini (${msg.model})`
                                        : "Deterministic grounded fallback"}
                                </div>
                            )}
                        </div>
                        {msg.role === "user" && (
                            <div className="size-7 rounded-full bg-blue-100 dark:bg-blue-950/70 flex items-center justify-center shrink-0">
                                <UserIcon className="size-4 text-blue-600 dark:text-blue-400" />
                            </div>
                        )}
                    </div>
                ))}
                {loading && (
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 pl-9">
                        <Loader2Icon className="size-3.5 animate-spin" />
                        Analyzing authorized project data...
                    </div>
                )}
                <div ref={endRef} />
            </div>

            {/* Suggested Prompts */}
            {messages.length <= 2 && (
                <div className="px-4 pb-2 flex flex-wrap gap-1.5">
                    {(compact ? SUGGESTED_PROMPTS.slice(0, 3) : SUGGESTED_PROMPTS).map((prompt) => (
                        <button
                            key={prompt}
                            type="button"
                            onClick={() => sendQuestion(prompt)}
                            className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                        >
                            {prompt}
                        </button>
                    ))}
                </div>
            )}

            {/* Input */}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    sendQuestion();
                }}
                className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
            >
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask about risks, workload, overdue tasks..."
                    className="flex-1 text-sm px-3 py-2 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    className="p-2 rounded bg-gradient-to-br from-indigo-500 to-blue-600 text-white hover:opacity-90 disabled:opacity-50 transition"
                    aria-label="Send message"
                >
                    <SendIcon className="size-4" />
                </button>
            </form>
        </div>
    );
};

export default AiAssistantChat;
