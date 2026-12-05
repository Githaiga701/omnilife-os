export function checkEnv() {
  if (typeof window !== "undefined") return;

  const missing = [
    "DATABASE_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ].filter((name) => !process.env[name]);

  const warnings: string[] = [];
  if (!process.env.NVIDIA_API_KEY && !process.env.OPENAI_API_KEY) {
    warnings.push("NVIDIA_API_KEY is not set — AI chat will fail");
  }
  if (!process.env.CRON_SECRET) {
    warnings.push("CRON_SECRET is not set — cron endpoints will reject every request");
  }

  if (missing.length > 0) {
    console.error(`OmniLife OS: Missing required env vars: ${missing.join(", ")}`);
  }

  for (const w of warnings) {
    console.warn(`OmniLife OS: ${w}`);
  }
}
