# Portfolio de Constant Alankpokinto

Salle serveur en 3D, avec les textes affichés dans un terminal façon Kali.

## Ouvrir

Double-cliquer sur `index.html`. Tout est dans ce seul fichier (3D, photo, textes) ; seules les polices viennent d'internet.

Avec le serveur Python : `py server/server.py`, puis <http://localhost:8000>.

## Administration

1. Double-cliquer sur `lancer-admin.bat`.
2. La première fois, choisir un mot de passe. Puis le serveur démarre et la page d'administration s'ouvre. Son adresse est écrite dans la fenêtre noire (port 8010 ou suivant). Laisser la fenêtre noire ouverte.
3. Modifier les textes, la photo, le CV... L'aperçu change pendant la saisie.
4. **Publier** : les visiteurs du site servi par ce serveur voient la nouvelle version en quelques secondes, sans recharger.

Chaque projet et chaque expérience peut avoir des images et des fichiers à télécharger (Packet Tracer, GNS3, PDF, Office, ZIP, configurations ; 50 Mo maximum par fichier). Un fichier retiré du contenu publié n'est plus accessible aux visiteurs.

L'onglet Historique garde les 30 dernières versions. Le contenu est dans `data/portfolio.json`, le mot de passe (chiffré) dans `server/storage/`.
Mot de passe oublié : relancer `choisir-mot-de-passe.bat`, puis redémarrer le serveur.

## Mettre en ligne

**Avec l'administration en ligne (VPS)** : double-cliquer sur `deployer-vps.bat`. Le site arrive sur <https://portfolio.57-131-161-62.sslip.io> et l'administration sur `/admin`, avec son propre mot de passe. Relancer ce fichier met à jour la page et le code, jamais les textes déjà modifiés en ligne.

**Mises à jour automatiques** : le VPS lit la branche `vps` du dépôt GitHub toutes les 3 minutes. Si une nouvelle version ne démarre pas, il remet la précédente. Seuls la page, le code et les images de base sont mis à jour ; le contenu de l'administration reste tel quel. Une modification de `deploiement/` demande de relancer l'installation.

- Voir les dernières mises à jour : `journalctl -u portfolio-maj -n 20`
- Les arrêter : `sudo systemctl disable --now portfolio-maj.timer`

Pour passer sur un domaine qui pointe déjà vers le VPS : `sudo bash deploiement/installer.sh biosse.fr www.biosse.fr`. L'ancienne adresse y renvoie ensuite.

**Hébergement web simple** : déposer `index.html`, `assets/`, `documents/` (s'il existe) et seulement `data/portfolio.json` du dossier `data/`. L'administration ne marche pas en ligne dans ce cas : modifier sur le PC, publier, puis renvoyer ces fichiers.

Tant que le CV et la lettre ne sont pas envoyés depuis l'administration, leurs boutons ouvrent les fichiers de `https://biosse.fr/documents/` : garder ce dossier en ligne.

## Modifier le style ou la salle 3D

Ne pas modifier `index.html` directement : il est généré depuis `source/`.

| Fichier | Contenu |
|---|---|
| `source/page.html` | Structure et style |
| `source/render.js` | Affichage des rubriques |
| `source/main.js` | Salle 3D, caméra, commandes du terminal |

Puis, avec Node.js installé :

```powershell
cd source
npm install
npm run build
```

## Ancienne version

Copie complète dans `_ancienne-version-2026-12-16/`. Les dossiers `css/` et `js/` et le fichier `data/projects.json` viennent de cette version ; la nouvelle page ne les utilise pas.
