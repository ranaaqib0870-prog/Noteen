import { sendWebPush } from "./send.js";

const SUPABASE_URL = "https://wlcdrrclioudyhjxdvce.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Gm-RsiruDqhY8ZjHF3BESg_V9QHiASf";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const expected = process.env.CRON_SECRET;
  const supplied = req.headers.authorization?.replace(/^Bearer\\s+/i, "");
  if (!expected || supplied !== expected) return res.status(401).json({ error: "Unauthorized" });
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return res.status(503).json({ error: "Push signing keys are not configured." });
  }

  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_daily_reward_push_targets`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_secret: expected }),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("Daily reward target lookup failed:", response.status, detail.slice(0, 300));
      return res.status(502).json({ error: "Could not load daily reward notification targets." });
    }

    const targets = await response.json();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    const payload = {
      title: "🎁 Your Daily Rewards Are Waiting!",
      body: "Open NO TEEN + Little Chess and enjoy your 10 FREE COINS today!",
      icon: "/icons/no-teen-app.svg",
      badge: "/icons/no-teen-app.svg",
      tag: `daily-reward-${today}`,
      renotify: false,
      data: { type: "daily-reward", url: "/" },
      actions: [],
    };
    const results = await Promise.allSettled((targets || []).map((target) => sendWebPush(target, payload)));
    const sent = results.filter((item) => item.status === "fulfilled" && item.value.ok).length;
    const expired = results.filter((item) => item.status === "fulfilled" && [404, 410].includes(item.value.status)).length;
    const failed = results.length - sent - expired;
    return res.status(200).json({ ok: true, eligible: targets?.length || 0, sent, expired, failed, date: today });
  } catch (error) {
    console.error("Daily reward push error:", error?.message || error);
    return res.status(500).json({ error: "Could not send daily reward notifications." });
  }
}
