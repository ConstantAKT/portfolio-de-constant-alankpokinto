#!/usr/bin/env bash
# Récupère la dernière version publiée sur GitHub et l'installe (lancé par portfolio-maj.timer).
# Le contenu modifié dans l'administration et le mot de passe ne sont jamais touchés.
# Rien de ce qui vient du dépôt n'est exécuté en root : le site tourne avec le compte « portfolio ».
set -euo pipefail
umask 022
APP=/opt/portfolio
DIR=/opt/portfolio-maj
CLONE=$DIR/depot
DEPOT="${DEPOT:-https://github.com/ConstantAKT/portfolio-de-constant-alankpokinto.git}"
BRANCHE=vps
exec 9>/run/portfolio-maj.lock; flock -n 9 || exit 0
limite() { (cd "$DIR" && HOME=$DIR/accueil GIT_TERMINAL_PROMPT=0 runuser -u portfolio-maj -- "$@"); }

[ -d "$CLONE" ] || install -d -o portfolio-maj -g portfolio-maj "$CLONE"
[ -d "$CLONE/.git" ] || limite git init -q "$CLONE"
limite git -C "$CLONE" fetch -q --depth 1 "$DEPOT" "$BRANCHE"
REV="$(limite git -C "$CLONE" rev-parse FETCH_HEAD)"
[ "$REV" != "$(cat "$DIR/installee" 2>/dev/null || true)" ] || exit 0
[ "$REV" != "$(cat "$DIR/refusee" 2>/dev/null || true)" ] || exit 0

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
refuser() { echo "$REV" > "$DIR/refusee"; echo "Version ${REV:0:7} refusée : $1"; exit 1; }
FICHIERS=(index.html assets server/server.py server/admin.html)
limite git -C "$CLONE" archive "$REV" "${FICHIERS[@]}" | tar -x --no-same-owner -C "$TMP" || refuser "fichiers manquants."
[ -z "$(find "$TMP" ! -type f ! -type d)" ] || refuser "lien ou fichier spécial interdit."
[ -s "$TMP/index.html" ] && [ -s "$TMP/server/admin.html" ] || refuser "page vide."
runuser -u portfolio-maj -- python3 -c 'import ast,sys; ast.parse(sys.stdin.read())' < "$TMP/server/server.py" || refuser "erreur dans server.py."

AVANT="$DIR/precedent"; rm -rf "$AVANT"; mkdir -p "$AVANT/server"
cp "$APP/index.html" "$AVANT/"; cp "$APP/server/server.py" "$APP/server/admin.html" "$AVANT/server/"
poser() { install -m 644 "$1/index.html" "$APP/index.html"; install -m 644 "$1/server/server.py" "$1/server/admin.html" "$APP/server/"; }
PORT="$(sed -n 's/.*--port \([0-9]*\).*/\1/p' /etc/systemd/system/portfolio.service)"
repond() { for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 1; curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/health" && curl -fs -o /dev/null "http://127.0.0.1:$PORT/" && return 0; done; return 1; }

cp -r "$TMP/assets/." "$APP/assets/"; chown -R portfolio:portfolio "$APP/assets"
poser "$TMP"
systemctl restart portfolio 9>&-
if ! repond; then poser "$AVANT"; systemctl restart portfolio 9>&-; refuser "le site ne répondait plus, version précédente remise."; fi
echo "$REV" > "$DIR/installee"
echo "Version ${REV:0:7} installée."
