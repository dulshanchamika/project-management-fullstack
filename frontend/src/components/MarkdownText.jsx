const renderInline = (text, keyPrefix) => {
    const parts = [];
    const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
    let lastIndex = 0;
    let match;
    let idx = 0;

    while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            parts.push(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        const key = `${keyPrefix}-${idx++}`;
        if (token.startsWith("`") && token.endsWith("`")) {
            parts.push(
                <code
                    key={key}
                    className="px-1 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-700/80 font-mono text-[12px]"
                >
                    {token.slice(1, -1)}
                </code>
            );
        } else if (token.startsWith("**") && token.endsWith("**")) {
            parts.push(
                <strong key={key} className="font-semibold">
                    {token.slice(2, -2)}
                </strong>
            );
        } else if (token.startsWith("*") && token.endsWith("*")) {
            parts.push(
                <em key={key} className="italic">
                    {token.slice(1, -1)}
                </em>
            );
        }
        lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
        parts.push(text.slice(lastIndex));
    }
    return parts;
};

const MarkdownText = ({ content }) => {
    const lines = String(content || "").split("\n");
    const elements = [];
    let listItems = [];
    let listType = null; // "ul" | "ol"
    let inCodeBlock = false;
    let codeLines = [];

    const flushList = (key) => {
        if (!listItems.length) return;
        if (listType === "ol") {
            elements.push(
                <ol key={key} className="list-decimal ml-5 space-y-1 text-sm leading-relaxed my-1">
                    {listItems}
                </ol>
            );
        } else {
            elements.push(
                <ul key={key} className="list-disc ml-5 space-y-1 text-sm leading-relaxed my-1">
                    {listItems}
                </ul>
            );
        }
        listItems = [];
        listType = null;
    };

    lines.forEach((rawLine, i) => {
        const trimmed = rawLine.trim();

        if (trimmed.startsWith("```")) {
            if (inCodeBlock) {
                elements.push(
                    <pre
                        key={`code-${i}`}
                        className="p-2.5 my-1.5 rounded bg-zinc-200/70 dark:bg-zinc-950/70 overflow-x-auto font-mono text-xs"
                    >
                        <code>{codeLines.join("\n")}</code>
                    </pre>
                );
                codeLines = [];
                inCodeBlock = false;
            } else {
                flushList(`fl-${i}`);
                inCodeBlock = true;
            }
            return;
        }

        if (inCodeBlock) {
            codeLines.push(rawLine);
            return;
        }

        if (!trimmed) {
            flushList(`fl-${i}`);
            return;
        }

        if (/^---+$/.test(trimmed)) {
            flushList(`fl-${i}`);
            elements.push(<hr key={`hr-${i}`} className="border-zinc-300 dark:border-zinc-700 my-2" />);
            return;
        }

        const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (headingMatch) {
            flushList(`fl-${i}`);
            const level = headingMatch[1].length;
            const cls =
                level <= 2
                    ? "font-semibold text-sm mt-2.5 mb-1"
                    : "font-semibold text-[13px] mt-2 mb-0.5";
            elements.push(
                <p key={`h-${i}`} className={cls}>
                    {renderInline(headingMatch[2], `hi-${i}`)}
                </p>
            );
            return;
        }

        const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
        if (ulMatch) {
            if (listType === "ol") flushList(`fl-${i}`);
            listType = "ul";
            listItems.push(<li key={`li-${i}`}>{renderInline(ulMatch[1], `li-${i}`)}</li>);
            return;
        }

        const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
        if (olMatch) {
            if (listType === "ul") flushList(`fl-${i}`);
            listType = "ol";
            listItems.push(<li key={`li-${i}`}>{renderInline(olMatch[1], `li-${i}`)}</li>);
            return;
        }

        flushList(`fl-${i}`);
        elements.push(
            <p key={`p-${i}`} className="text-sm leading-relaxed my-0.5">
                {renderInline(trimmed, `pi-${i}`)}
            </p>
        );
    });

    if (inCodeBlock && codeLines.length) {
        elements.push(
            <pre
                key="code-end"
                className="p-2.5 my-1.5 rounded bg-zinc-200/70 dark:bg-zinc-950/70 overflow-x-auto font-mono text-xs"
            >
                <code>{codeLines.join("\n")}</code>
            </pre>
        );
    }
    flushList("fl-end");

    return <div className="space-y-1">{elements}</div>;
};

export default MarkdownText;
