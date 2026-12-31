# Only looks, changes nothing. No passwords, keys or variables are printed.
s() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo -n "$@" 2>/dev/null || "$@"; fi; }
echo "== machine"; . /etc/os-release; echo "$PRETTY_NAME, $(nproc) cores"; free -m | sed -n 2p; df -h / | tail -1
echo "== programs"; for p in docker node nginx caddy pm2 git; do command -v $p; done; node -v 2>/dev/null
echo "== containers"; s docker ps --format '{{.Names}} | {{.Image}} | {{.Ports}}' 2>/dev/null
echo "== ports"; s ss -ltnp | awk '{print $4, $6}'
echo "== services"; systemctl list-units --type=service --state=running --no-legend --plain | awk '{print $1}' | tr '\n' ' '; echo
echo "== who answers for the game"; s grep -rnE -A6 'rally|leonida' /etc/nginx/sites-enabled /etc/nginx/conf.d /etc/nginx/nginx.conf /etc/caddy 2>/dev/null | grep -vi 'secret\|token\|password' | head -60
