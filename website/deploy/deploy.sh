#!/usr/bin/env bash
# Puts the website (and the studio, at /studio) live on the granients.art server. GitHub Actions runs this on every push to
# main (see .github/workflows/ci.yml); you can also run it by hand:
#
#   website/deploy/deploy.sh                 build, upload, apply the Caddy config, check the site
#   SKIP_BUILD=1 website/deploy/deploy.sh    upload the existing website/dist
#
# DEPLOY_HOST and DEPLOY_KEY override the server and the SSH key. The server's `deploy` user owns
# /var/www/granients and may run only /usr/local/sbin/granients-apply-caddy with sudo.
set -euo pipefail

HOST="${DEPLOY_HOST:-deploy@54.254.124.121}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/id_ed25519_personal}"
WEBROOT=/var/www/granients
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes)
RSYNC=(rsync -rlt -e "${SSH[*]}")
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [[ -z "${SKIP_BUILD:-}" ]]; then
  pnpm site:build
fi
[[ -f website/dist/index.html ]] || { echo "website/dist is empty; build first" >&2; exit 1; }
[[ -f website/dist/studio/index.html ]] || { echo "website/dist/studio is missing; pnpm site:build builds it" >&2; exit 1; }

# New hashed assets (the site's and the studio's) go up first and old ones stay for two weeks, so
# a visitor whose page is already open can still load the chunks it asks for. Then the pages,
# which now point at them.
echo "Uploading the site to $HOST"
"${SSH[@]}" -n "$HOST" "mkdir -p $WEBROOT/assets $WEBROOT/studio/assets"
"${RSYNC[@]}" website/dist/assets/ "$HOST:$WEBROOT/assets/"
"${RSYNC[@]}" website/dist/studio/assets/ "$HOST:$WEBROOT/studio/assets/"
"${RSYNC[@]}" --delete --exclude=/assets/ --exclude=/studio/assets/ website/dist/ "$HOST:$WEBROOT/"
"${SSH[@]}" -n "$HOST" "find $WEBROOT/assets $WEBROOT/studio/assets -type f -mtime +14 -delete; chmod -R u=rwX,go=rX $WEBROOT"

echo "Applying the Caddy config"
"${SSH[@]}" "$HOST" 'sudo /usr/local/sbin/granients-apply-caddy' < website/deploy/Caddyfile

CHECK_URL="${CHECK_URL:-https://granients.art/}"
for url in "$CHECK_URL" "${CHECK_URL%/}/studio/"; do
  echo "Checking $url"
  curl -fsSL --retry 3 --retry-delay 2 -o /dev/null -w '%{http_code} from %{url_effective}\n' "$url"
done
