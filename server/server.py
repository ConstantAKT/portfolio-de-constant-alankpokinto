"""Serveur du portfolio : fichiers statiques, administration, API commentaires / contact.

    py server/server.py            -> http://localhost:8000
    py server/server.py --mot-de-passe   -> choisir le mot de passe de /admin
    py server/server.py --port 3000 --host 0.0.0.0

Aucune dépendance. Les données sont écrites dans server/storage/*.json.
"""
import argparse
import getpass
import html
import hashlib
import hmac
import json
import re
import secrets
import socket
import sys
import threading
import time
import urllib.request
import uuid
import webbrowser
from datetime import datetime, timezone
from http import HTTPStatus
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
STORAGE = Path(__file__).resolve().parent / "storage"
PUBLIC_DIRS = {"css", "js", "data", "assets", "documents"}
CONTENT = ROOT / "data" / "portfolio.json"
HISTORY = STORAGE / "historique"
HISTORY_MAX = 30

SESSION_SECONDS = 8 * 3600
PASSWORD_MIN = 10
PBKDF2_ROUNDS = 600_000
MAX_CONTENT = 200_000
# type de fichier envoyé -> (dossier, extensions, taille maximale)
UPLOADS = {
    "photo": ("assets", {"jpg", "png", "webp"}, 3_000_000),
    "tasse": ("assets", {"jpg", "png", "webp"}, 3_000_000),
    "cv": ("documents", {"pdf"}, 10_000_000),
    "lettre": ("documents", {"pdf"}, 10_000_000),
    "image": ("assets", {"jpg", "png", "webp"}, 8_000_000),
}
# Fichiers de projet : seules ces extensions sont acceptées (rien qu'un navigateur puisse exécuter).
PROJECT_FILES = set(
    "pkt pka pkz gns3 gns3project gns3p net unl vsdx drawio pcap pcapng "
    "zip 7z rar gz tgz pdf doc docx odt xls xlsx ods csv ppt pptx odp txt md log "
    "cfg conf ini json yml yaml tf sql py c h java dart php sh ps1 ino".split())
PROJECT_FILE_MAX = 50_000_000
UPLOADED = re.compile(r"(assets|documents)/(photo|tasse|cv|lettre|image|fichier)-[0-9a-f]{12}\.[a-z0-9]+")
PICTURES = [{"src": "local", "legende": 200}]
FILES = [{"src": "local", "nom": 120, "taille": 20}]
# Forme de data/portfolio.json : nombre = longueur maximale, "lien" = adresse web ou fichier du site
SCHEMA = {
    "nom": 80, "recherche": 600, "ecole": 20, "campus": 40, "badge": 60, "motsCles": 80,
    "photo": "lien", "tasse": "lien", "apropos": 2000, "biographie": 3000,
    "formations": [{"periode": 60, "titre": 120, "lieu": 160}],
    "infos": [{"nom": 40, "valeur": 160}],
    "competences": [{"titre": 120, "texte": 600}],
    "projets": [{"periode": 80, "titre": 120, "texte": 1500, "technos": 300, "lien": "lien", "images": PICTURES, "fichiers": FILES}],
    "experiences": [{"periode": 80, "titre": 120, "lieu": 160, "missions": 2000, "images": PICTURES, "fichiers": FILES}],
    "contact": 600, "email": 120, "telephone": 40,
    "linkedin": "lien", "github": "lien", "site": "lien", "cv": "lien", "lettre": "lien",
}
REQUIRED = {"nom", "titre", "photo", "tasse", "src"}
LINK = re.compile(r"(https?://\S{3,500}|(assets|documents)/[\w-]+\.(jpg|png|webp|pdf))", re.A)
sessions: dict[str, float] = {}
# Clé IndexNow : publique par principe, elle prouve seulement que le site est bien à nous.
INDEXNOW_KEY = "07a9e150659d095d95f6a4b52860f165"
INDEXNOW_URL = "https://api.indexnow.org/indexnow"

MAX_BODY = 16_000
MAX_LINKS = 2
MIN_FILL_MS = 3000
# (nombre d'envois autorisés, fenêtre en secondes) par adresse IP
RATE_LIMITS = {"comment": (5, 600), "contact": (3, 600)}
# champ -> (libellé, min, max) ; à garder aligné avec js/services/validation.js
RULES = {
    "comment": {"name": ("Pseudo", 2, 40), "message": ("Message", 3, 1000)},
    "contact": {
        "name": ("Nom", 2, 80),
        "email": ("Adresse e-mail", 5, 120),
        "subject": ("Sujet", 3, 120),
        "message": ("Message", 10, 4000),
    },
}
EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
COMMENTS_ROUTE = re.compile(r"^/api/projects/([\w-]+)/comments$")

lock = threading.Lock()
hits: dict[tuple[str, str], list[float]] = {}


class ApiError(Exception):
    def __init__(self, message, status=HTTPStatus.BAD_REQUEST):
        super().__init__(message)
        self.status = status


def load(name, default):
    path = STORAGE / name
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def save(name, value):
    STORAGE.mkdir(exist_ok=True)
    temp = STORAGE / f"{name}.tmp"
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(STORAGE / name)  # écriture atomique


HOST = re.compile(r"[a-z0-9.-]{1,120}(:\d{1,5})?", re.A)


def bio_parts(c):
    """Biographie en texte simple : [(titre, [lignes])], une ligne = (texte fort, texte)."""
    def lines(items, *keys):
        return [(i["titre"], ". ".join(" ".join(i[k].replace("\n", " ; ").split()).rstrip(".") for k in keys if i.get(k))) for i in items]
    links = [("E-mail", c["email"]), ("LinkedIn", c["linkedin"]), ("GitHub", c["github"]), ("CV", c["cv"])]
    parts = [
        ("Biographie", [("", p) for p in (c.get("biographie") or c["apropos"]).split("\n") if p.strip()]),
        ("En bref", [("Recherche", c["recherche"])] + [(i["nom"], i["valeur"]) for i in c["infos"]]),
        ("Formation", lines(c["formations"], "lieu", "periode")),
        ("Expériences", lines(c["experiences"], "lieu", "periode", "missions")),
        ("Projets", lines(c["projets"], "periode", "texte", "technos")),
        ("Compétences", lines(c["competences"], "texte")),
        ("Contact", [(k, v) for k, v in links if v]),
    ]
    return [(title, rows) for title, rows in parts if rows]


def bio_markdown(c, origin):
    out = [f"# {c['nom']}", "", f"> {' '.join(c['recherche'].split())}", "", f"Portfolio : {origin}/", f"Biographie : {origin}/biographie", ""]
    for title, rows in bio_parts(c):
        out += [f"## {title}", ""]
        for strong, text in rows:
            text = f"{origin}/{text}" if text.startswith("documents/") else text
            out.append(f"- **{strong}** : {text}" if strong else text + "\n")
        out.append("")
    return "\n".join(out)


BIO_STYLE = ("body{margin:0;background:#1b1d26;color:#eceef4;font:17px/1.6 Barlow,Arial,sans-serif}main{max-width:760px;margin:auto;padding:32px 18px 64px}"
             "img{width:140px;height:auto;border-radius:6px}h1{font-size:36px;line-height:1.1;margin:16px 0 8px}h2{font-size:23px;margin:34px 0 8px;color:#5fd7a7}"
             "ul{padding-left:20px;margin:0}li{margin-bottom:10px;overflow-wrap:anywhere}b{color:#f2cc60}a{color:#55d3e6}")


def bio_html(c, origin):
    esc = html.escape
    def cell(text):
        url = f"{origin}/{text}" if text.startswith("documents/") else text
        return f'<a href="{esc(url)}">{esc(url)}</a>' if url.startswith(("http://", "https://")) else esc(text)
    title = f"Biographie de {c['nom']}, {c['ecole']} {c['campus']}"
    text = " ".join(c["recherche"].split())
    body = "".join(
        f"<h2>{esc(t)}</h2>" + ("".join(f"<p>{esc(x)}</p>" for _, x in rows) if not rows[0][0]
                               else "<ul>" + "".join(f"<li><b>{esc(s)}</b> : {cell(x)}</li>" for s, x in rows) + "</ul>")
        for t, rows in bio_parts(c))
    data = json.dumps({"@context": "https://schema.org", **person_data(c, origin)}, ensure_ascii=False).replace("<", "\\u003c")
    return (f'<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{esc(title)}</title><meta name="description" content="{esc(text)}"><link rel="canonical" href="{esc(origin)}/biographie">'
            f'<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><style>{BIO_STYLE}</style><script type="application/ld+json">{data}</script></head>'
            f'<body><main><img src="/{esc(c["photo"])}" alt="Portrait de {esc(c["nom"])}"><h1>{esc(c["nom"])}</h1><p><a href="/">Voir le portfolio en 3D</a></p>{body}</main></body></html>')


def person_data(content, origin):
    return {
        "@type": "Person", "name": content["nom"], "url": f"{origin}/", "image": f"{origin}/{content['photo']}",
        "description": " ".join((content.get("biographie") or content["recherche"]).split()),
        "sameAs": [content[k] for k in ("linkedin", "github", "site") if content[k].startswith("http")],
        "affiliation": {"@type": "CollegeOrUniversity", "name": f"{content['ecole']} {content['campus']}".strip()},
        "knowsAbout": [c["titre"] for c in content["competences"]],
    }


def search_tags(content, origin):
    """Balises pour les moteurs de recherche et les aperçus de liens, à jour avec le contenu publié."""
    title = f"{content['nom']} - Portfolio, {content['badge']}, {content['ecole']} {content['campus']}"
    text = " ".join(content["recherche"].split())
    image = f"{origin}/{content['photo']}"
    data = {"@context": "https://schema.org", "@type": "ProfilePage", "url": f"{origin}/", "name": title,
            "inLanguage": "fr", "mainEntity": person_data(content, origin)}
    esc = html.escape
    meta = "".join(f'<meta property="{k}" content="{esc(v)}">' for k, v in {
        "og:type": "profile", "og:title": title, "og:description": text, "og:url": f"{origin}/",
        "og:image": image, "og:locale": "fr_FR"}.items())
    script = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    return (f"<title>{esc(title)}</title>", f'<meta name="description" content="{esc(text)}">',
            f'<link rel="canonical" href="{esc(origin)}/"><meta name="author" content="{esc(content["nom"])}">'
            f'<link rel="alternate" type="text/markdown" href="/llms.txt" title="Biographie en texte">'
            f'<meta name="twitter:card" content="summary">{meta}<script type="application/ld+json">{script}</script>')


def clean(value, rule, name=""):
    """Vérifie une valeur reçue et n'en garde que les champs connus."""
    if isinstance(rule, dict):
        if not isinstance(value, dict):
            raise ApiError(f"{name or 'Contenu'} : format invalide.")
        return {key: clean(value.get(key, [] if isinstance(sub, list) else ""), sub, key) for key, sub in rule.items()}
    if isinstance(rule, list):
        if not isinstance(value, list) or len(value) > 40:
            raise ApiError(f"{name} : 40 éléments maximum.")
        return [clean(item, rule[0], name) for item in value]
    if not isinstance(value, str):
        raise ApiError(f"{name} : texte attendu.")
    value = value.replace("\r\n", "\n").strip()
    if name in REQUIRED and not value:
        raise ApiError(f"Le champ « {name} » ne peut pas être vide.")
    if rule == "local":
        if not UPLOADED.fullmatch(value) or not (ROOT / value).is_file():
            raise ApiError("Un fichier joint est introuvable. Retire-le et envoie-le de nouveau.")
    elif rule == "lien":
        if value and not LINK.fullmatch(value):
            raise ApiError(f"{name} : le lien doit commencer par https://")
    elif len(value) > rule:
        raise ApiError(f"{name} : {rule} caractères maximum.")
    return value


def read_content():
    return json.loads(CONTENT.read_text(encoding="utf-8"))


def public_content():
    """Contenu publié ; sans biographie dans l'administration, celle livrée avec le site est utilisée."""
    content, default = read_content(), ROOT / "assets" / "biographie.txt"
    if not content.get("biographie") and default.is_file():
        content["biographie"] = default.read_text(encoding="utf-8").strip()
    return content


def publish(content, rev):
    """Enregistre une nouvelle version et garde l'ancienne dans l'historique."""
    with lock:
        current = read_content()
        if rev != current["rev"]:
            raise ApiError("Le contenu a été modifié ailleurs. Recharge la page d'administration.", HTTPStatus.CONFLICT)
        for key in ("photo", "tasse"):
            if not (ROOT / content[key]).is_file() or not content[key].startswith("assets/"):
                raise ApiError(f"{key} : image introuvable.")
        HISTORY.mkdir(parents=True, exist_ok=True)
        old = HISTORY / f"{current['rev']:06d}_{datetime.now():%Y-%m-%d_%H-%M-%S}.json"
        old.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")
        for extra in sorted(HISTORY.glob("*.json"))[:-HISTORY_MAX]:
            extra.unlink()
        new = {"rev": current["rev"] + 1, **content}
        temp = CONTENT.with_suffix(".tmp")
        temp.write_text(json.dumps(new, ensure_ascii=False, indent=2), encoding="utf-8")
        temp.replace(CONTENT)
    return new


def announce(host):
    """Signale le site à Bing et aux moteurs IndexNow, seulement si les pages publiques ont changé."""
    try:
        seen, mark = STORAGE / "indexnow.txt", hashlib.sha256(bio_markdown(public_content(), host).encode("utf-8")).hexdigest()
        if seen.exists() and seen.read_text() == mark:
            return
        time.sleep(5)  # laisse au site le temps de répondre à la vérification de la clé
        body = {"host": host, "key": INDEXNOW_KEY, "keyLocation": f"https://{host}/{INDEXNOW_KEY}.txt",
                "urlList": [f"https://{host}/", f"https://{host}/biographie"]}
        request = urllib.request.Request(INDEXNOW_URL, json.dumps(body).encode("utf-8"), {"Content-Type": "application/json; charset=utf-8"})
        with urllib.request.urlopen(request, timeout=20) as answer:
            print(f"IndexNow : {answer.status}", flush=True)
        STORAGE.mkdir(exist_ok=True)
        seen.write_text(mark)
    except Exception as error:  # le référencement ne doit jamais gêner le site
        print(f"IndexNow indisponible : {error}", flush=True)


def announce_later(host):
    if host:
        threading.Thread(target=announce, args=(host,), daemon=True).start()


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ROUNDS).hex()


def set_password():
    print("Mot de passe de l'administration (il ne s'affiche pas pendant la saisie).")
    first = getpass.getpass(f"Nouveau mot de passe, {PASSWORD_MIN} caractères minimum : ")
    if len(first) < PASSWORD_MIN:
        raise SystemExit("Trop court. Rien n'a été changé.")
    if first != getpass.getpass("Encore une fois : "):
        raise SystemExit("Les deux saisies sont différentes. Rien n'a été changé.")
    salt = secrets.token_bytes(16)
    save("admin.json", {"salt": salt.hex(), "hash": hash_password(first, salt)})
    print("Mot de passe enregistré. Redémarre le serveur s'il est déjà ouvert.")


def file_type(data):
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return "pdf" if data[:5] == b"%PDF-" else None


def project_ids():
    content = json.loads((ROOT / "data" / "projects.json").read_text(encoding="utf-8"))
    return {project["id"] for project in content["projects"]}


def validate(kind, body):
    if body.get("website"):
        raise ApiError("Envoi refusé.")
    elapsed = body.get("elapsed")
    if not isinstance(elapsed, (int, float)) or elapsed < MIN_FILL_MS:
        raise ApiError("Envoi trop rapide. Réessayez dans quelques secondes.")
    values = {}
    for field, (label, minimum, maximum) in RULES[kind].items():
        value = body.get(field)
        value = value.strip() if isinstance(value, str) else ""
        if not minimum <= len(value) <= maximum:
            raise ApiError(f"{label} : entre {minimum} et {maximum} caractères.")
        values[field] = value
    if "email" in values and not EMAIL.match(values["email"]):
        raise ApiError("Adresse e-mail invalide.")
    if len(re.findall(r"https?://|www\.", values["message"], re.I)) > MAX_LINKS:
        raise ApiError(f"Pas plus de {MAX_LINKS} liens par message.")
    return values


def check_rate(kind, ip):
    limit, window = RATE_LIMITS[kind]
    now = time.time()
    with lock:
        recent = [t for t in hits.get((kind, ip), []) if now - t < window]
        if len(recent) >= limit:
            raise ApiError("Trop d'envois. Réessayez dans quelques minutes.", HTTPStatus.TOO_MANY_REQUESTS)
        hits[(kind, ip)] = recent + [now]


def new_record(values):
    return {
        "id": uuid.uuid4().hex,
        **values,
        "createdAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


class Handler(SimpleHTTPRequestHandler):
    timeout = 60
    behind_proxy = False
    main_host = ""

    def visitor(self):
        """Adresse du visiteur ; X-Real-IP n'est cru que si Nginx est devant (option --proxy)."""
        return (self.behind_proxy and self.headers.get("X-Real-IP")) or self.client_address[0]

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        if re.match(r"/documents/fichier-", getattr(self, "path", "")) and ".pdf" not in self.path:
            self.send_header("Content-Disposition", "attachment")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Portfolio-Live", "1")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_json(self, data, status=HTTPStatus.OK, cookie=None):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(payload)

    def is_public(self, path):
        """Seuls index.html et les dossiers publics sont servis (jamais server/)."""
        decoded = unquote(path)
        if "\\" in decoded or ":" in decoded:
            return False
        parts = [p for p in decoded.split("/") if p]
        if ".." in parts:
            return False
        if not parts or parts == ["index.html"]:
            return True
        # Un fichier envoyé n'est visible que s'il est publié (ou pour l'administrateur connecté).
        name = "/".join(parts)
        if UPLOADED.fullmatch(name) and f'"{name}"' not in CONTENT.read_text(encoding="utf-8"):
            return self.logged_in()
        return parts[0] in PUBLIC_DIRS

    def list_directory(self, path):
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_HEAD(self):
        if self.moved():
            return
        if self.send_generated(urlsplit(self.path).path):
            return
        if self.is_public(urlsplit(self.path).path):
            super().do_HEAD()
        else:
            self.send_error(HTTPStatus.NOT_FOUND)

    def do_GET(self):
        if self.moved():
            return None
        path = urlsplit(self.path).path
        if path in ("/admin", "/admin/"):
            page = (ROOT / "server" / "admin.html").read_bytes()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            return self.wfile.write(page)
        if path.startswith("/api/admin/"):
            return self.guarded(lambda: self.admin_get(path))
        if path == "/api/health":
            return self.send_json({"ok": True})
        if self.send_generated(path):
            return
        match = COMMENTS_ROUTE.match(path)
        if match:
            with lock:
                comments = load("comments.json", {})
            return self.send_json(comments.get(match[1], []))
        if self.is_public(path):
            return super().do_GET()
        self.send_error(HTTPStatus.NOT_FOUND)

    # ---------- moteurs de recherche ----------
    def origin(self):
        host = self.headers.get("Host", "").lower()
        if not HOST.fullmatch(host):
            host = "localhost"
        return ("https" if self.behind_proxy and self.headers.get("X-Forwarded-Proto") == "https" else "http") + "://" + host

    def moved(self):
        """Renvoie vers le domaine principal (option --domaine) depuis www ou l'ancienne adresse."""
        host = self.headers.get("Host", "").lower().split(":")[0]
        target = self.path
        if not self.main_host or host in ("", self.main_host, "localhost", "127.0.0.1") or not re.fullmatch(r"/[!-~]*", target) or target.startswith(("//", "/\\")):
            return False
        self.send_response(HTTPStatus.MOVED_PERMANENTLY)
        self.send_header("Location", f"https://{self.main_host}{target}")
        self.send_header("Content-Length", "0")
        self.end_headers()
        return True

    def send_generated(self, path):
        """Page d'accueil enrichie, robots.txt et sitemap.xml. Renvoie False pour tout autre chemin."""
        origin = self.origin()
        if path in ("/", "/index.html"):
            kind, body = "text/html", (ROOT / "index.html").read_text(encoding="utf-8")
            try:
                title, description, extra = search_tags(public_content(), origin)
                body = re.sub(r"<title>.*?</title>", lambda _: title, body, count=1, flags=re.S)
                body = re.sub(r'<meta name="description"[^>]*>', lambda _: description + extra, body, count=1)
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                self.log_error("Balises de recherche ignorées : %s", error)
        elif path == "/biographie":
            kind, body = "text/html", bio_html(public_content(), origin)
        elif path == "/llms.txt":
            kind, body = "text/plain", bio_markdown(public_content(), origin)
        elif path == f"/{INDEXNOW_KEY}.txt":
            kind, body = "text/plain", INDEXNOW_KEY
        elif path == "/robots.txt":
            kind, body = "text/plain", f"User-agent: *\nDisallow: /api/\n\nSitemap: {origin}/sitemap.xml\n"
        elif path == "/sitemap.xml":
            day = datetime.fromtimestamp(max(CONTENT.stat().st_mtime, (ROOT / "index.html").stat().st_mtime), timezone.utc)
            kind, body = "application/xml", (
                '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                + "".join(f"<url><loc>{html.escape(origin)}/{page}</loc><lastmod>{day:%Y-%m-%d}</lastmod></url>" for page in ("", "biographie"))
                + "</urlset>\n")
        else:
            return False
        payload = body.encode("utf-8")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)
        return True

    # ---------- administration ----------
    def guarded(self, action):
        try:
            action()
        except ApiError as error:
            self.send_json({"error": str(error)}, error.status)
        except (OSError, ValueError, KeyError) as error:
            self.log_error("Erreur d'administration : %s", error)
            self.send_json({"error": "Erreur interne."}, HTTPStatus.INTERNAL_SERVER_ERROR)

    def token(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get("portfolio_admin")
        except CookieError:
            return ""
        return cookie.value if cookie else ""

    def logged_in(self):
        return sessions.get(self.token(), 0) > time.time()

    def require_admin(self):
        if not self.logged_in():
            raise ApiError("Connecte-toi d'abord.", HTTPStatus.UNAUTHORIZED)

    def require_same_site(self):
        """Refuse les requêtes envoyées depuis un autre site."""
        origin = urlsplit(self.headers.get("Origin", "")).netloc
        hosts = {self.headers.get("Host"), self.headers.get("X-Forwarded-Host")}
        if not origin or origin not in hosts or self.headers.get("X-Portfolio") != "1":
            raise ApiError("Requête refusée.", HTTPStatus.FORBIDDEN)

    def cookie(self, value, age):
        secure = "; Secure" if self.headers.get("X-Forwarded-Proto") == "https" else ""
        return f"portfolio_admin={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}{secure}"

    def admin_get(self, path):
        if path == "/api/admin/session":
            return self.send_json({"configured": (STORAGE / "admin.json").exists(), "connected": self.logged_in()})
        self.require_admin()
        if path == "/api/admin/history":
            names = [p.stem for p in sorted(HISTORY.glob("*.json"), reverse=True)] if HISTORY.exists() else []
            return self.send_json(names)
        match = re.fullmatch(r"/api/admin/history/([\w-]+)", path, re.A)
        if match and (HISTORY / f"{match[1]}.json").is_file():
            return self.send_json(json.loads((HISTORY / f"{match[1]}.json").read_text(encoding="utf-8")))
        raise ApiError("Introuvable.", HTTPStatus.NOT_FOUND)

    def admin_post(self, path):
        self.require_same_site()
        if path == "/api/admin/login":
            return self.login()
        self.require_admin()
        if path == "/api/admin/logout":
            sessions.pop(self.token(), None)
            return self.send_json({"ok": True}, cookie=self.cookie("", 0))
        if path == "/api/admin/content":
            body = self.read_body(MAX_CONTENT)
            new = publish(clean(body, SCHEMA), body.get("rev"))
            announce_later(self.main_host)
            return self.send_json(new)
        if path == "/api/admin/upload":
            return self.upload()
        raise ApiError("Route inconnue.", HTTPStatus.NOT_FOUND)

    def login(self):
        stored = load("admin.json", None)
        if not stored:
            raise ApiError("Aucun mot de passe n'est encore choisi.", HTTPStatus.CONFLICT)
        password = self.read_body().get("password")
        key, now = ("login", self.visitor()), time.time()
        with lock:
            # La tentative est comptée avant la vérification, puis oubliée si elle réussit.
            recent = [t for t in hits.get(key, []) if now - t < 600]
            if len(recent) >= 5:
                raise ApiError("Trop d'essais. Réessaie dans 10 minutes.", HTTPStatus.TOO_MANY_REQUESTS)
            hits[key] = recent + [now]
        good = isinstance(password, str) and len(password) <= 200 and hmac.compare_digest(
            hash_password(password, bytes.fromhex(stored["salt"])), stored["hash"])
        if not good:
            raise ApiError("Mot de passe incorrect.", HTTPStatus.UNAUTHORIZED)
        token = secrets.token_urlsafe(32)
        with lock:
            hits.pop(key, None)
            for old in [k for k, end in sessions.items() if end < now]:
                del sessions[old]
            sessions[token] = now + SESSION_SECONDS
        self.send_json({"ok": True}, cookie=self.cookie(token, SESSION_SECONDS))

    def upload(self):
        query = parse_qs(urlsplit(self.path).query)
        kind = query.get("type", [""])[0]
        if kind == "fichier":
            folder, types, limit = "documents", PROJECT_FILES, PROJECT_FILE_MAX
        elif kind in UPLOADS:
            folder, types, limit = UPLOADS[kind]
        else:
            raise ApiError("Type de fichier inconnu.")
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            raise ApiError("Requête invalide.")
        if not 0 < length <= limit:
            self.close_connection = True
            raise ApiError(f"Fichier vide ou trop lourd ({limit // 1_000_000} Mo maximum).", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        data = self.rfile.read(length)
        extension = file_type(data)
        if kind == "fichier":
            extension = query.get("nom", [""])[0].rpartition(".")[2].lower()
            if extension not in types:
                raise ApiError("Ce format n'est pas accepté. Mets le fichier dans un .zip.")
        elif extension not in types:
            raise ApiError("Format refusé : " + ", ".join(sorted(types)) + " seulement.")
        name = f"{folder}/{kind}-{hashlib.sha256(data).hexdigest()[:12]}.{extension}"
        (ROOT / folder).mkdir(exist_ok=True)
        (ROOT / name).write_bytes(data)
        self.send_json({"path": name}, HTTPStatus.CREATED)

    def read_body(self, limit=MAX_BODY):
        # Exiger du JSON bloque les formulaires envoyés depuis un autre site.
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            raise ApiError("JSON attendu.", HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            raise ApiError("Requête invalide.")
        if not 0 < length <= limit:
            raise ApiError("Contenu vide ou trop volumineux.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        try:
            body = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ApiError("JSON invalide.")
        if not isinstance(body, dict):
            raise ApiError("JSON invalide.")
        return body

    def do_POST(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/admin/"):
            return self.guarded(lambda: self.admin_post(path))
        try:
            match = COMMENTS_ROUTE.match(path)
            if match:
                return self.post_comment(match[1])
            if path == "/api/contact":
                return self.post_contact()
            raise ApiError("Route inconnue.", HTTPStatus.NOT_FOUND)
        except ApiError as error:
            self.send_json({"error": str(error)}, error.status)
        except (OSError, ValueError) as error:
            self.log_error("Erreur de stockage : %s", error)
            self.send_json({"error": "Erreur interne."}, HTTPStatus.INTERNAL_SERVER_ERROR)

    def post_comment(self, project_id):
        body = self.read_body()
        if project_id not in project_ids():
            raise ApiError("Projet inconnu.", HTTPStatus.NOT_FOUND)
        values = validate("comment", body)
        check_rate("comment", self.visitor())
        with lock:
            comments = load("comments.json", {})
            existing = comments.setdefault(project_id, [])
            if any(c["name"] == values["name"] and c["message"] == values["message"] for c in existing):
                raise ApiError("Ce commentaire a déjà été publié.", HTTPStatus.CONFLICT)
            record = new_record(values)
            existing.append(record)
            save("comments.json", comments)
        self.send_json(record, HTTPStatus.CREATED)

    def post_contact(self):
        values = validate("contact", self.read_body())
        check_rate("contact", self.visitor())
        with lock:
            messages = load("messages.json", [])
            messages.append(new_record(values))
            save("messages.json", messages)
        self.send_json({"ok": True}, HTTPStatus.CREATED)


class Server(ThreadingHTTPServer):
    # Sous Windows, cette option laisse deux serveurs partager le même port : l'ancien continuerait à répondre.
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def open_server(host, port, attempts):
    for candidate in range(port, port + attempts):
        try:
            return Server((host, candidate), Handler)
        except OSError:
            print(f"Le port {candidate} est déjà utilisé par un autre programme.")
    raise SystemExit("Aucun port libre. Ferme l'autre serveur, ou choisis un port avec --port.")


def main():
    parser = argparse.ArgumentParser(description="Serveur du portfolio")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--mot-de-passe", action="store_true", help="choisir le mot de passe de l'administration")
    parser.add_argument("--admin", action="store_true", help="prendre un port libre et ouvrir l'administration")
    parser.add_argument("--proxy", action="store_true", help="le serveur est derrière Nginx")
    parser.add_argument("--domaine", default="", help="domaine principal : les autres adresses y renvoient")
    args = parser.parse_args()
    Handler.behind_proxy = args.proxy
    Handler.main_host = args.domaine.lower()
    if args.mot_de_passe:
        return set_password()
    if args.admin and not (STORAGE / "admin.json").exists():
        set_password()
    server = open_server(args.host, args.port, 20 if args.admin else 1)
    port = server.server_port
    print(f"Portfolio disponible sur http://localhost:{port}  (Ctrl+C pour arrêter)")
    print(f"Administration : http://localhost:{port}/admin")
    if not (STORAGE / "admin.json").exists():
        print("  Aucun mot de passe choisi : lance « py server/server.py --mot-de-passe ».")
    announce_later(Handler.main_host)
    if args.admin:
        webbrowser.open(f"http://localhost:{port}/admin")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt.")


if __name__ == "__main__":
    main()
