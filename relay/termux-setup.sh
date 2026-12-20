#!/data/data/com.termux/files/usr/bin/bash
# One-time setup on the phone (Termux from F-Droid, not the Play Store build).
#   pkg install -y git && git clone <your repo> && cd trmnl-cloudflare && bash relay/termux-setup.sh
set -e
pkg update -y && pkg install -y nodejs termux-api
cd "$(dirname "$0")"
[ -f config.json ] || { cp config.example.json config.json; echo "Edit relay/config.json (nano config.json) and paste your DEVICE_API_TOKEN."; }
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/nook-relay.sh <<BOOT
#!/data/data/com.termux/files/usr/bin/bash
termux-wake-lock
cd "$(pwd)"
while true; do node server.mjs >> relay.log 2>&1; sleep 5; done
BOOT
chmod +x ~/.termux/boot/nook-relay.sh
echo
echo "Next: 1) install Termux:Boot from F-Droid and open it once"
echo "      2) phone Settings > Apps > Termux > Battery > Unrestricted"
echo "      3) start now: termux-wake-lock; node server.mjs"
echo "      4) reserve this phone's IP in your router so the Nook address never changes"
