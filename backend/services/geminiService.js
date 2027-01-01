const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 20000);

export const isGeminiConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

const buildGroundedFallbackAnswer = (question, context) => {
  const q = String(question || '').toLowerCase();
  const projects = context.projects || [];
  const allTasks = projects.flatMap((p) =>
    (p.tasks || []).map((t) => ({ ...t, projectName: p.name }))
  );
  const now = new Date();
  const overdueTasks = allTasks.filter((t) => t.status !== 'DONE' && new Date(t.due_date) < now);
  const highPriorityOpen = allTasks.filter((t) => t.status !== 'DONE' && t.priority === 'HIGH');
  const completedCount = allTasks.filter((t) => t.status === 'DONE').length;

  const lines = [];
  if (q.includes('overdue')) {
    if (overdueTasks.length === 0) {
      lines.push('There are currently no overdue tasks in this scope.');
    } else {
      lines.push(`Found **${overdueTasks.length} overdue task(s)**:`);
      overdueTasks.slice(0, 8).forEach((t) => {
        lines.push(`- **${t.title}** (${t.projectName}) — ${t.priority} priority, assigned to ${t.assigneeName}, due ${String(t.due_date).slice(0, 10)}`);
      });
    }
  } else if (q.includes('overload') || q.includes('workload') || q.includes('capacity')) {
    const workload = context.workloadSummary;
    if (workload?.overloaded?.length) {
      lines.push(`Overloaded member(s): **${workload.overloaded.join(', ')}**.`);
    } else {
      lines.push('No team members are currently flagged as overloaded based on active task scoring.');
    }
    if (workload?.available?.length) {
      lines.push(`Available capacity: **${workload.available.join(', ')}**.`);
    }
  } else if (q.includes('report') || q.includes('summary') || q.includes('summarize')) {
    lines.push(`### Project Snapshot: ${context.scopeName}`);
    lines.push(`- **Projects:** ${projects.length}`);
    lines.push(`- **Tasks:** ${allTasks.length} total (${completedCount} completed, ${allTasks.length - completedCount} remaining, ${overdueTasks.length} overdue)`);
    lines.push(`- **High-priority open tasks:** ${highPriorityOpen.length}`);
    if (context.workloadSummary?.overloaded?.length) {
      lines.push(`- **Overloaded members:** ${context.workloadSummary.overloaded.join(', ')}`);
    }
    if (overdueTasks.length > 0) {
      lines.push('\n**Top Risks (Overdue):**');
      overdueTasks.slice(0, 5).forEach((t) => {
        lines.push(`- ${t.title} (${t.projectName}) — ${t.assigneeName}`);
      });
    }
  } else {
    lines.push(`Based on live data for **${context.scopeName}**:`);
    lines.push(`- ${projects.length} project(s), ${allTasks.length} task(s) (${completedCount} done, ${overdueTasks.length} overdue).`);
    if (highPriorityOpen.length > 0) {
      lines.push('\n**Recommended Priorities:**');
      highPriorityOpen.slice(0, 5).forEach((t) => {
        lines.push(`- **${t.title}** (${t.projectName}) — due ${String(t.due_date).slice(0, 10)}, assigned to ${t.assigneeName}`);
      });
    }
  }

  lines.push(
    '\n*Note: `GEMINI_API_KEY` is not configured on the backend, so this response was generated using deterministic project analytics.*'
  );
  return lines.join('\n');
};

export async function generateGroundedResponse({ question, context, history = [], mode = 'assistant' }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return {
      answer: buildGroundedFallbackAnswer(question, context),
      provider: 'deterministic_fallback',
      model: 'rule-based-grounded-summary',
      grounded: true,
    };
  }

  const systemInstruction =
    mode === 'summary'
      ? [
          'You are Nexora AI, an expert project management analyst.',
          'Generate a concise, structured executive summary grounded ONLY in the JSON project context provided.',
          'Include: Overall Progress, Key Risks & Overdue Items, Team Workload Signals, and Recommended Next Priorities.',
          'Never invent tasks, dates, or members not present in the context.',
          'Clearly note if delay risk metrics come from a synthetic initial ML model.',
        ].join(' ')
      : [
          'You are Nexora AI, a helpful project management assistant.',
          'Answer the user question grounded STRICTLY in the authorized workspace/project JSON context provided.',
          'Do not hallucinate tasks, metrics, or team members. If information is missing from the context, state that clearly.',
          'You cannot execute database queries or mutate data; only advise based on the supplied snapshot.',
          'Write in natural, user-friendly language—never mention raw JSON keys or code identifiers like totalOverdue.',
          'Keep answers concise, actionable, and cleanly formatted in Markdown.',
        ].join(' ');

  const sanitizedHistory = Array.isArray(history)
    ? history
        .slice(-6)
        .filter((m) => m && typeof m.content === 'string' && ['user', 'assistant'].includes(m.role))
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 2000) }],
        }))
    : [];

  const contextBlock = JSON.stringify(context, null, 2).slice(0, 28000);
  const contents = [
    ...sanitizedHistory,
    {
      role: 'user',
      parts: [
        {
          text: `AUTHORIZED PROJECT DATA SNAPSHOT (JSON):\n\`\`\`json\n${contextBlock}\n\`\`\`\n\nUSER REQUEST:\n${question}`,
        },
      ],
    },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 1024,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.warn(`Gemini API error (${response.status}):`, errText.slice(0, 300));
      return {
        answer: buildGroundedFallbackAnswer(question, context),
        provider: 'deterministic_fallback',
        model: 'rule-based-grounded-summary',
        grounded: true,
        warning: `Gemini API returned HTTP ${response.status}; served deterministic grounded fallback.`,
      };
    }

    const data = await response.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!text) {
      return {
        answer: buildGroundedFallbackAnswer(question, context),
        provider: 'deterministic_fallback',
        model: 'rule-based-grounded-summary',
        grounded: true,
        warning: 'Gemini returned an empty response; served deterministic grounded fallback.',
      };
    }

    return {
      answer: text,
      provider: 'gemini',
      model: GEMINI_MODEL,
      grounded: true,
    };
  } catch (error) {
    console.warn('Gemini request failed:', error.message);
    return {
      answer: buildGroundedFallbackAnswer(question, context),
      provider: 'deterministic_fallback',
      model: 'rule-based-grounded-summary',
      grounded: true,
      warning: 'Gemini request failed; served deterministic grounded fallback.',
    };
  } finally {
    clearTimeout(timer);
  }
}
