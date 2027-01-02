#!/bin/zsh
# Asks for the two things Request Network gives you, in pop-up boxes, and saves them
# for trying the checkout on this Mac. Run with: zsh tools/connect-request.sh
#
# They go in server/cloudflare/.dev.vars, which is never committed. With "review"
# after it, they go to the private review copy on Cloudflare instead. Nothing is
# printed, and the Client ID is only shown to Request Network, to check it works.
# Only the Sepolia practice network is accepted. "own" is for the owners' private
# copy, which takes their own real USDC on Base, and accepts only that.
WHERE="${1:-mac}"
[[ "$WHERE" == (mac|review|own) ]] || { print 'Use "review", "own", or nothing.'; exit 1; }
WRANGLER="${WRANGLER:-wrangler}"
FILE="${DEV_VARS:-${0:A:h}/../server/cloudflare/.dev.vars}"
TITLE="Connect Request Network"

box() { # the words, then "hidden answer" to show dots
  osascript - "$1" "$2" "$TITLE" 2>/dev/null <<'EOF'
on run argv
  activate
  set shy to (item 2 of argv is "hidden")
  return text returned of (display dialog (item 1 of argv) default answer "" hidden answer shy with title (item 3 of argv) buttons {"Cancel", "OK"} default button "OK" cancel button "Cancel")
end run
EOF
}
ask() { # the words, hidden or shown, what it should look like, what to say if not
  local told note=""
  while true; do
    told="$(box "$note$1" "$2")" || { print "Cancelled. Nothing was changed."; exit 2; }
    told="${told//[[:space:]]/}"
    if [[ "$told" =~ $3 ]]; then ANSWER="$told"; return; fi
    note="$4"$'\n\n'
  done
}

tell() { osascript -e 'on run argv' -e 'activate' -e 'display dialog (item 1 of argv) with title (item 2 of argv) buttons {"OK"} default button "OK"' -e 'end run' "$1" "$TITLE" >/dev/null 2>&1; }
# Whether Request Network knows a Client ID. Asks about a payment that doesn't exist.
known() {
  local code="$(print -r -- "header = \"x-client-id: $1\"" | curl -s -K - -m 15 -o /dev/null -w '%{http_code}' https://api.request.network/v2/request/none)"
  [[ "$code" != (401|403) ]]
}

wrong=""
while true; do
  ask "${wrong}1 of 2. Paste your Client ID. Make it with no allowed domains." hidden '^[A-Za-z0-9_-]{8,200}$' "That doesn't look like a Client ID."
  client="$ANSWER"
  known "$client" && break
  wrong="Request Network doesn't know that Client ID. Copy it again."$'\n\n'
done
if [[ "$WHERE" == own ]]; then
  ask "2 of 2. REAL MONEY. Paste your Destination ID for USDC on Base. It starts with 0x." shown '^0x[0-9a-fA-F]{40}@eip155:8453#[0-9A-Fa-f]{8}:0x833589[fF][cC][dD]6[eE][dD][bB]6[eE]08[fF]4[cC]7[cC]32[dD]4[fF]71[bB]54[bB][dD][aA]02913$' "That isn't a Destination ID for USDC on the Base network. Copy all of it, and check the network is Base."
else
  ask "2 of 2. Paste your Destination ID. It starts with 0x and has your wallet, the network and the coin in it." shown '^0x[0-9a-fA-F]{40}@eip155:11155111#[0-9A-Fa-f]{8}:0x(1[cC]7[dD]4[bB]196[cC][bB]0[cC]7[bB]01[dD]743[fF][bB][cC]6116[aA]902379[cC]7238|[fF]046[bB]3[cC][aA]5[aA][eE]2879[cC]6[bB][aA][cC][cC]4[dD]42[fF][aA][fF]363[eE][eE]8379[fF]78|370[dD][eE]27[fF][dD][bB]7[dD]1[fF][fF]1[eE]1[bB][aA][aA]7[dD]11[cC]5820[aA]324[cC][fF]623[cC])$' "That isn't a Destination ID for USDC or USDT on the Sepolia practice network. Copy all of it, and check the network is Sepolia."
fi
destination="$ANSWER"

if [[ "$WHERE" != mac ]]; then
  cd "${0:A:h}/../server/cloudflare" || exit 1
  # Both at once, because the server won't start with only one of them.
  if printf '{"RN_CLIENT_ID":"%s","RN_DESTINATION":"%s"}' "$client" "$destination" | "$WRANGLER" secret bulk -c "wrangler.$WHERE.jsonc" >/dev/null 2>&1; then
    tell "Connected. Go back to Claude."; print "Saved to the $WHERE copy."; exit 0
  fi
  tell "That didn't save. Ask Claude to try again."; print "It didn't save."; exit 1
fi

[[ -f "$FILE" ]] || cp "${FILE:h}/.dev.vars.example" "$FILE" || exit 1
kept="$(grep -vE '^RN_(CLIENT_ID|DESTINATION)=' "$FILE")"
# In quotes, or everything after the # would be lost.
printf '%s\nRN_CLIENT_ID="%s"\nRN_DESTINATION="%s"\n' "$kept" "$client" "$destination" > "$FILE" || exit 1
print "Saved."
