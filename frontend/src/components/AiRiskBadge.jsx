const riskStyles = {
    High: "bg-red-100 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900",
    Medium: "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900",
    Low: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900",
};

const AiRiskBadge = ({ riskLevel, probability, isSynthetic = true, compact = false }) => {
    if (!riskLevel) return null;
    const style = riskStyles[riskLevel] || riskStyles.Low;
    const pct = typeof probability === "number" ? `${Math.round(probability * 100)}%` : null;
    const title = isSynthetic
        ? `ML delay risk (${riskLevel}${pct ? ` • ${pct}` : ""}) — synthetic initial model`
        : `ML delay risk (${riskLevel}${pct ? ` • ${pct}` : ""})`;

    return (
        <span
            title={title}
            className={`inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap ${
                compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs"
            } ${style}`}
        >
            <span>{riskLevel}</span>
            {pct && <span className="opacity-80">{pct}</span>}
        </span>
    );
};

export default AiRiskBadge;
