import { useState } from "react";
import { SparklesIcon, XIcon } from "lucide-react";
import AiAssistantChat from "./AiAssistantChat";

const FloatingAiAssistant = () => {
    const [open, setOpen] = useState(false);

    return (
        <div className="fixed bottom-5 right-5 z-40">
            {open ? (
                <div className="w-[360px] max-w-[92vw] shadow-2xl rounded-lg relative">
                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        aria-label="Close AI Assistant"
                        className="absolute -top-3 -right-3 z-50 size-7 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center shadow hover:opacity-90 transition"
                    >
                        <XIcon className="size-4" />
                    </button>
                    <AiAssistantChat compact />
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-br from-indigo-600 to-blue-600 text-white text-sm font-medium shadow-lg hover:opacity-95 transition"
                >
                    <SparklesIcon className="size-4" />
                    Ask AI
                </button>
            )}
        </div>
    );
};

export default FloatingAiAssistant;
