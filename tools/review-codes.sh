#!/bin/zsh
# Asks for the review copy's two codes in pop-up boxes, and gives them to Cloudflare.
# Run with: zsh tools/review-codes.sh
#
# They go straight to Cloudflare, which keeps them secret. They're never printed or
# saved here. Set WRANGLER if wrangler isn't installed the usual way.
WRANGLER="${WRANGLER:-wrangler}"
TITLE="DualTrading review copy"
cd "${0:A:h}/../server/cloudflare" || exit 1

box() { # the words, then "hidden" to show dots
  osascript - "$1" "$2" "$TITLE" 2>/dev/null <<'EOF'
on run argv
  activate
  set shy to (item 2 of argv is "hidden")
  return text returned of (display dialog (item 1 of argv) default answer "" hidden answer shy with title (item 3 of argv) buttons {"Cancel", "OK"} default button "OK" cancel button "Cancel")
end run
EOF
}
tell() { osascript -e 'on run argv' -e 'activate' -e 'display dialog (item 1 of argv) with title (item 2 of argv) buttons {"OK"} default button "OK"' -e 'end run' "$1" "$TITLE" >/dev/null 2>&1; }
ask() { # the words, hidden or shown
  local told note=""
  while true; do
    told="$(box "$note$1" "$2")" || { print "Cancelled. Nothing was changed."; exit 2; }
    told="${told##[[:space:]]#}"; told="${told%%[[:space:]]#}"
    if (( ${#told} >= 12 )) && [[ "$told" != "$3" ]]; then ANSWER="$told"; return; fi
    note="Use at least 12 characters, and don't use the same code twice."$'\n\n'
  done
}
setopt extended_glob

ask "1 of 2. Choose YOUR code. It opens the owner's books too, so keep it to yourself and Kanin. At least 12 characters." hidden ""
owner="$ANSWER"
while again="$(box "Type your code once more, to be sure." hidden)" || { print "Cancelled. Nothing was changed."; exit 2; }; do
  [[ "${${again##[[:space:]]#}%%[[:space:]]#}" == "$owner" ]] && break
  ask "Those two didn't match. Choose YOUR code again. At least 12 characters." hidden ""
  owner="$ANSWER"
done
ask "2 of 2. Choose the code for your LAWYER. You'll send them this one, so write it down. At least 12 characters." shown "$owner"
visitor="$ANSWER"

print -rn -- "$owner" | "$WRANGLER" secret put OWNER_CODE -c wrangler.review.jsonc >/dev/null 2>&1 || { tell "That didn't save. Nothing is open. Ask Claude to try again."; print "OWNER_CODE didn't save."; exit 1; }
print -rn -- "$visitor" | "$WRANGLER" secret put CASH_CODE -c wrangler.review.jsonc >/dev/null 2>&1 || { tell "Your code saved, but your lawyer's didn't. Ask Claude to try again."; print "CASH_CODE didn't save."; exit 1; }
tell "Both codes are set."
print "Both codes are set."
