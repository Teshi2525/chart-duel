#!/bin/zsh
# Asks for the two things Request Network gives you, in pop-up boxes, and saves them
# for trying the checkout on this Mac. Run with: zsh tools/connect-request.sh
#
# They go in server/cloudflare/.dev.vars, which is never committed. Nothing is
# printed or sent anywhere. Only the Sepolia practice network is accepted.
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

ask "Paste your Client ID. Make it with no allowed domains." hidden '^[A-Za-z0-9_-]{8,200}$' "That doesn't look like a Client ID."
client="$ANSWER"
ask "Paste your Destination ID. It starts with 0x and has your wallet, the network and the coin in it." shown '^0x[0-9a-fA-F]{40}@eip155:11155111#[0-9A-Fa-f]{8}:0x[0-9a-fA-F]{40}$' "That isn't a Destination ID on the Sepolia practice network. Copy all of it, and check the network is Sepolia."
destination="$ANSWER"

[[ -f "$FILE" ]] || cp "${FILE:h}/.dev.vars.example" "$FILE" || exit 1
kept="$(grep -vE '^RN_(CLIENT_ID|DESTINATION)=' "$FILE")"
# In quotes, or everything after the # would be lost.
printf '%s\nRN_CLIENT_ID="%s"\nRN_DESTINATION="%s"\n' "$kept" "$client" "$destination" > "$FILE" || exit 1
print "Saved."
