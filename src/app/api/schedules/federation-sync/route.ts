import { handleSchedule } from "@vercel/schedules";

/**
 * Private Vercel Schedule target (invoked every Monday at 02:00 Europe/Madrid).
 * Dispatches the GitHub Actions Playwright workflow so RFCYLF/RFEF scraping runs
 * with full headless Chromium (beyond serverless function bundle/timeout constraints).
 */
export const POST = handleSchedule(async (metadata) => {
  console.log(
    `[vercel-schedule] ${metadata.name} exec=${metadata.executionId} scheduledAt=${metadata.scheduledAt.toISOString()}`
  );

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO || "sdalmazan/ClubLab_v2026_01_01";
  const workflowFile = "weekly-federation-sync.yml";

  if (!token) {
    console.log(
      "[vercel-schedule] GITHUB_DISPATCH_TOKEN no configurado. " +
        "Configura GITHUB_DISPATCH_TOKEN en Vercel Environment Variables (scope: actions:write) para disparar GitHub Actions automáticamente cada lunes a las 02:00."
    );
    return;
  }

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${workflowFile}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ref: "master",
        inputs: { scope: "all" },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Error disparando GitHub Actions (${res.status}): ${errText}`);
  }

  console.log(`[vercel-schedule] GitHub Actions ${workflowFile} disparado correctamente.`);
});
