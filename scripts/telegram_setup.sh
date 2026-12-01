#!/bin/bash
# Connects the sign-up alert to your Telegram bot. Run it yourself:  bash scripts/telegram_setup.sh
# The bot token goes from your keyboard to Telegram and Cloudflare. It is not written to any file here.
set -euo pipefail
cd "$(dirname "$0")/.."

cat <<'TXT'
Before you start:
  1. In Telegram, open @BotFather, send /newbot and follow the steps. Use a NEW bot only for these alerts.
  2. Open your new bot and send it any message. For a group: add the bot, then send /start in the group.
TXT
read -rsp "Paste the bot token (it stays hidden), then press Return: " TOKEN; echo
[[ "$TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo "That does not look like a bot token."; exit 1; }

# the URL holds the token: give it to curl on stdin, so it does not show in the process list
telegram() { local method="$1"; shift; printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$TOKEN" "$method" | curl -sS -m 20 --config - "$@"; }

CHATS=$(telegram getUpdates | python3 -c '
import json, sys
r = json.load(sys.stdin)
if not r.get("ok"):
    sys.exit("Telegram said: " + str(r.get("description")))
chats = {}
for u in r["result"]:
    for v in u.values():
        c = v.get("chat") if isinstance(v, dict) else None
        if c:
            name = c.get("title") or " ".join(filter(None, [c.get("first_name"), c.get("last_name")])) or c.get("username") or "?"
            chats[c["id"]] = (c["type"], "".join(ch for ch in name if ch.isprintable()))
for i, (kind, name) in chats.items():
    print(f"{i}\t{kind}\t{name}")
')
[[ -n "$CHATS" ]] || { echo "No message found. Send your bot a message, then run this again."; exit 1; }

echo
echo "Chats that wrote to the bot (number, type, name):"
echo "$CHATS"
echo
echo "Sign-up emails will be sent to the chat you choose. Choose only your own chat or your team's group."
read -rp "Type the chat number: " CHAT
grep -q -- "^${CHAT}"$'\t' <<<"$CHATS" || { echo "That number is not in the list."; exit 1; }

printf '%s' "$TOKEN" | npx wrangler secret put TELEGRAM_BOT_TOKEN
printf '%s' "$CHAT" | npx wrangler secret put TELEGRAM_CHAT_ID

telegram sendMessage --data-urlencode "chat_id=${CHAT}" --data-urlencode "text=nomads.city sign-up alerts are connected." |
  python3 -c 'import json, sys; r = json.load(sys.stdin); print("Test message sent." if r.get("ok") else "Test message failed: " + str(r.get("description")))'
