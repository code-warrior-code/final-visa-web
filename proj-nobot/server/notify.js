// Sends alerts to the owner on Telegram. If not configured, it just logs to the console.
async function notify(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) { console.log("[ALERT]", text); return; }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!r.ok) console.error("Telegram error:", r.status);
  } catch (e) { console.error("Telegram failed:", e.message); }
}
module.exports = { notify };
