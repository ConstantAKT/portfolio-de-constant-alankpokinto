#!/usr/bin/env bash
# Installe ou met à jour le portfolio sur un VPS Debian/Ubuntu.
# Usage : sudo bash installer.sh [domaine [www.domaine]]
# Le premier domaine donné devient l'adresse principale ; les autres y renvoient.
# Ne modifie que /opt/portfolio, /opt/portfolio-maj, les services « portfolio » et « portfolio-maj », et son propre fichier Nginx.
set -euo pipefail
PROVISOIRE=portfolio.57-131-161-62.sslip.io
DOMAINES=("$@"); [ ${#DOMAINES[@]} -gt 0 ] || DOMAINES=("$PROVISOIRE")
APP=/opt/portfolio
SRC="$(cd "$(dirname "$0")/.." && pwd)"
UNIT=/etc/systemd/system/portfolio.service

[ "$(id -u)" = 0 ] || { echo "Lance ce script avec sudo."; exit 1; }
for d in "${DOMAINES[@]}"; do [[ "$d" =~ ^[a-z0-9][a-z0-9.-]+$ ]] || { echo "Nom de domaine invalide : $d"; exit 1; }; done
# Un domaine qui pointe ailleurs ferait échouer le HTTPS : on s'arrête avant de toucher à quoi que ce soit.
pointe_ici() {
  local a moi; moi=" $(hostname -I) "
  [ -n "$(getent ahostsv4 "$1")" ] || { echo "$1 n'existe pas encore dans le DNS."; return 1; }
  for a in $(getent ahostsv4 "$1" | awk '{print $1}' | sort -u) $(getent ahostsv6 "$1" | awk '{print $1}' | grep -v '^::ffff:' | sort -u); do
    [[ "$moi" == *" $a "* ]] || { echo "$1 pointe vers $a, qui n'est pas ce serveur."; return 1; }
  done
}
if [ "${SANS_VERIFIER_DNS:-}" != 1 ] && ! pointe_ici "${DOMAINES[0]}"; then echo "Corrige la zone DNS ou attends sa mise à jour (jusqu'à quelques heures), puis relance. Rien n'a été modifié."; exit 1; fi
[ -f "$SRC/index.html" ] && [ -f "$SRC/server/server.py" ] || { echo "Fichiers du portfolio introuvables."; exit 1; }

echo "==> 1/6 Programmes nécessaires"
MANQUE=()
for p in python3 nginx certbot python3-certbot-nginx curl git; do dpkg -s "$p" >/dev/null 2>&1 || MANQUE+=("$p"); done
if [ ${#MANQUE[@]} -gt 0 ]; then apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y "${MANQUE[@]}"; fi

echo "==> 2/6 Fichiers dans $APP"
id portfolio >/dev/null 2>&1 || useradd --system --home-dir "$APP" --no-create-home --shell /usr/sbin/nologin portfolio
mkdir -p "$APP"/{assets,data,documents,server/storage}
install -m 644 "$SRC/index.html" "$APP/index.html"
install -m 644 "$SRC/server/server.py" "$SRC/server/admin.html" "$APP/server/"
cp -r "$SRC/assets/." "$APP/assets/"
if [ -d "$SRC/documents" ]; then cp -r "$SRC/documents/." "$APP/documents/"; fi
# Le contenu déjà modifié en ligne n'est jamais écrasé.
if [ -f "$APP/data/portfolio.json" ]; then echo "    Contenu en ligne conservé."; else install -m 644 "$SRC/data/portfolio.json" "$APP/data/portfolio.json"; fi
chown -R portfolio:portfolio "$APP"/{assets,data,documents,server/storage}
chmod 700 "$APP/server/storage"

echo "==> 3/6 Mot de passe de l'administration en ligne"
if [ ! -f "$APP/server/storage/admin.json" ]; then runuser -u portfolio -- python3 -B "$APP/server/server.py" --mot-de-passe; else echo "    Déjà choisi."; fi

echo "==> 4/6 Service"
PORT=""; PRINCIPAL=""
if [ -f "$UNIT" ]; then PRINCIPAL="$(sed -n 's/.*--domaine \([a-z0-9.-]*\).*/\1/p' "$UNIT")"; PORT="$(sed -n 's/.*--port \([0-9]*\).*/\1/p' "$UNIT")"; fi
if [ -z "$PORT" ]; then
  for n in $(seq 8010 8040); do if ! (exec 3<>"/dev/tcp/127.0.0.1/$n") 2>/dev/null; then PORT=$n; break; fi; done
fi
[ -n "$PORT" ] || { echo "Aucun port libre."; exit 1; }
ecrire_service() { cat > "$UNIT" <<EOF
[Unit]
Description=Portfolio et administration
After=network.target

[Service]
User=portfolio
WorkingDirectory=$APP
ExecStart=/usr/bin/python3 -B $APP/server/server.py --proxy --port $PORT${PRINCIPAL:+ --domaine $PRINCIPAL}
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=$APP/assets $APP/data $APP/documents $APP/server/storage

[Install]
WantedBy=multi-user.target
EOF
}
ecrire_service
systemctl daemon-reload
systemctl enable portfolio >/dev/null 2>&1
systemctl restart portfolio
for _ in 1 2 3 4 5 6 7 8 9 10; do curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 1; done
curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null || { echo "Le portfolio ne démarre pas :"; journalctl -u portfolio -n 20 --no-pager; exit 1; }

echo "==> 5/6 Nginx et HTTPS"
publier() {
DOMAINE="$1"; echo "    $DOMAINE"
SITE="/etc/nginx/sites-available/portfolio-$DOMAINE"; LIEN="/etc/nginx/sites-enabled/portfolio-$DOMAINE"
IPV6=""; [ -s /proc/net/if_inet6 ] && IPV6="listen [::]:80;"
if ! grep -qs "ssl_certificate " "$SITE"; then
  cat > "$SITE" <<EOF
server {
    listen 80;
    $IPV6
    server_name $DOMAINE;
    client_max_body_size 60m;
    gzip on;
    gzip_types application/json text/css application/javascript;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
fi
sed -i 's/client_max_body_size 12m;/client_max_body_size 60m;/' "$SITE"
ln -sf "$SITE" "$LIEN"
if ! nginx -t 2>/tmp/portfolio-nginx.log; then cat /tmp/portfolio-nginx.log; rm -f "$LIEN"; echo "Configuration Nginx refusée : elle a été retirée, tes autres sites ne changent pas."; return 1; fi
systemctl reload nginx
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 'Nginx Full' >/dev/null; fi
if ! grep -q "ssl_certificate " "$SITE"; then
  COMPTE=(); [ -n "$(ls -A /etc/letsencrypt/accounts 2>/dev/null || true)" ] || COMPTE=(--register-unsafely-without-email)
  # Sans HTTPS, le mot de passe circulerait en clair : le site est alors désactivé.
  if ! certbot --nginx -d "$DOMAINE" --non-interactive --agree-tos "${COMPTE[@]}" --redirect; then
    rm -f "$LIEN"; systemctl reload nginx
    echo "HTTPS impossible pour $DOMAINE. Vérifie que ce nom pointe vers ce serveur et que les ports 80 et 443 sont ouverts, puis relance."; return 1
  fi
fi
}
publier "${DOMAINES[0]}" || exit 1
for d in "${DOMAINES[@]:1}"; do
  if [ "${SANS_VERIFIER_DNS:-}" = 1 ] || pointe_ici "$d"; then publier "$d" || true; else echo "    $d ignoré pour l'instant."; fi
done
# L'adresse principale ne change qu'une fois son HTTPS en place.
if [ "${DOMAINES[0]}" != "$PROVISOIRE" ] && [ "$PRINCIPAL" != "${DOMAINES[0]}" ]; then
  PRINCIPAL="${DOMAINES[0]}"; ecrire_service; systemctl daemon-reload; systemctl restart portfolio; sleep 2
fi
ADRESSE="${PRINCIPAL:-${DOMAINES[0]}}"

echo "==> 6/6 Mises à jour automatiques depuis GitHub"
id portfolio-maj >/dev/null 2>&1 || useradd --system --home-dir /opt/portfolio-maj --no-create-home --shell /usr/sbin/nologin portfolio-maj
mkdir -p /opt/portfolio-maj
install -d -o portfolio-maj -g portfolio-maj /opt/portfolio-maj/accueil
install -m 755 "$SRC/deploiement/maj.sh" /opt/portfolio-maj/maj.sh
rm -f /opt/portfolio-maj/installee /opt/portfolio-maj/refusee
cat > /etc/systemd/system/portfolio-maj.service <<EOF
[Unit]
Description=Mise à jour du portfolio depuis GitHub
After=network-online.target portfolio.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/opt/portfolio-maj/maj.sh
TimeoutStartSec=180
EOF
cat > /etc/systemd/system/portfolio-maj.timer <<EOF
[Unit]
Description=Cherche une nouvelle version du portfolio toutes les 3 minutes

[Timer]
OnBootSec=2min
OnUnitInactiveSec=3min

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now portfolio-maj.timer >/dev/null 2>&1
if systemctl start portfolio-maj.service; then echo "    Actives."; else echo "    Première vérification impossible : journalctl -u portfolio-maj -n 20"; fi

echo
echo "==============================================="
echo " Portfolio en ligne : https://$ADRESSE"
echo " Administration     : https://$ADRESSE/admin"
echo "==============================================="
