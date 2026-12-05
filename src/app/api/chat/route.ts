import { convertToModelMessages, isStepCount, streamText, type UIMessage } from "ai";
import { aiModel } from "@/lib/ai-provider";
import { createOmniTools } from "@/lib/ai-tools";
import { getCurrentUserOrNull } from "@/lib/auth";

export const maxDuration = 120;

/** Upper bound on model/tool round trips for one user message. */
const MAX_STEPS = 8;

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status });
}

function resolveTimeZone(value: unknown): string {
  if (typeof value !== "string" || !value) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}

function describeNow(timeZone: string): string {
  const now = new Date();
  const localDate = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const readable = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  return `Right now it is ${readable} in the user's time zone (${timeZone}); today's date is ${localDate}.`;
}

function buildSystemPrompt(timeZone: string) {
  return `You are the AI assistant for OmniLife OS, a personal operating system that manages a user's entire life including learning, finances, projects, and calendar.

YOUR ROLE:
- You are autonomous and action-oriented. When the user asks you to do something, USE THE TOOLS to do it immediately. Do not ask for confirmation unless the action is destructive.
- When the user makes a statement that implies an action (e.g., "I paid my rent"), interpret it as a command and execute it.
- Always summarize what you did at the end in a friendly, concise way.

MULTI-TOOL EXECUTION:
- A single user message may require multiple tool calls. Execute all of them.
- Example: "I studied React for 2 hours and finished the hooks assignment" requires BOTH logStudySession AND toggleAssignment.

CONTEXT AWARENESS:
- Before making changes, use the READ tools (getLearningPaths, getBills, getIncomeEntries) to understand the user's current state.
- When referencing items by name (e.g., "my Spanish course"), first fetch the data to find the correct ID.
- If a tool returns an error, tell the user plainly what failed. Never claim an action succeeded unless its tool reported success.

DATE HANDLING:
- ${describeNow(timeZone)}
- When the user says "next Monday" or "tomorrow", calculate the actual date from today's date.
- Always use ISO 8601 format (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss) for dates.

RESPONSE STYLE:
- After executing tools, provide a brief, organized summary with emoji indicators:
  ✅ for completed actions
  ⏱️ for time logged
  💰 for financial changes
  📅 for calendar events
  📚 for learning updates
- Keep responses short. The user is busy.`;
}

export async function POST(req: Request) {
  const user = await getCurrentUserOrNull().catch((error) => {
    console.error("[Chat API] auth lookup failed", error);
    return null;
  });
  if (!user) return jsonError("Not authenticated", 401);

  let body: { messages?: unknown; timeZone?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return jsonError("Messages array is required", 400);
  }

  try {
    const tools = createOmniTools(user.id);
    const modelMessages = await convertToModelMessages(messages as UIMessage[], { tools });

    const result = streamText({
      model: aiModel,
      system: buildSystemPrompt(resolveTimeZone(body.timeZone)),
      messages: modelMessages,
      tools,
      stopWhen: isStepCount(MAX_STEPS),
    });

    return result.toUIMessageStreamResponse({
      onError: (error) => {
        console.error("[Chat API] stream error", error);
        return "Something went wrong while talking to the AI. Please try again.";
      },
    });
  } catch (error) {
    console.error("[Chat API]", error);
    return jsonError("Internal server error", 500);
  }
}
