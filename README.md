# AM Scraper

**AM Scraper** est une application web écrite en **PHP**, **HTML**, **CSS** et **JavaScript** (sans framework lourd). Elle permet de rechercher des morceaux, des albums, des playlists ou des artistes sur **Audiomack**, d'afficher leurs métadonnées détaillées, d'écouter la musique avec une forme d'onde interactive et de télécharger les fichiers audio.

---

## Aperçu de l'application

### Page d'accueil

![Page d'accueil AM Scraper](./CAPTURES/page_initiale.png)

*Page initiale avec la barre de recherche (titre, artiste ou URL Audiomack) et la forme d'onde.*

### Résultats de recherche

![Résultats de recherche AM Scraper](./CAPTURES/les_resultats_de_recherche.png)

*Grille des résultats avec filtres (`Tout`, `Titres`, `Albums`), tri (`Populaires`, `Récents`), nombre d'écoutes et actions `Analyser` / `Écouter`.*

### Lecture depuis les résultats

![Lecteur dock en bas d'écran pendant la lecture](./CAPTURES/lecture_dans_les_recherches.png)

*Lecture directe d'un titre depuis la recherche avec le lecteur persistant en bas d'écran (forme d'onde interactive, vitesse, volume et téléchargement).*

### Page d'analyse d'un morceau

![Fiche détaillée d'un morceau](./CAPTURES/page_track.png)

*Fiche complète d'un morceau analysé par URL : pochette, statistiques d'écoute, téléchargement audio, lien Audiomack et lecteur à forme d'onde.*

---

## Fonctionnalités principales

- **Recherche et suggestions en direct** : tapez le nom d'un artiste ou d'un morceau pour obtenir des suggestions automatiques et parcourir les résultats page par page (avec filtres `Tout`, `Titres`, `Albums` et tri `Populaires`, `Récents`).
- **Analyse d'URL ou d'identifiant** : collez directement un lien `audiomack.com` (morceau, album, playlist ou profil artiste) ou un identifiant numérique de piste (ex. `24088244`).
- **Métadonnées détaillées** : pochette, durée, statistiques (écoutes, favoris, reposts, playlists, commentaires, téléchargements), genre, date de sortie, label, ISRC, UPC/EAN, producteur, mentions P/C, etc.
- **Page artiste complète** : affiche le profil, les publications épinglées, les meilleurs titres, les albums, les playlists, les favoris, les reups, l'accès anticipé, les principaux soutiens (donateurs) et les apparitions en playlists.
- **Lecteur audio interactif** : forme d'onde cliquable pour avancer/reculer dans le morceau et lecteur persistant en bas d'écran (**dock**).
- **Vérification, sauvegarde et téléchargement audio** : inspecte le format du flux (M4A/AAC ou MP3), sauvegarde localement le fichier dans le dossier `musiques/` et permet de le télécharger dans le navigateur.
- **Interface entièrement en français** : libellés, lecteur, dates, nombres et messages d'erreur en français.

---

## Prérequis

Pour lancer le projet sur votre ordinateur, vous avez besoin de l'un des deux environnements suivants :

- **PHP 8.0 ou supérieur** (recommandé : PHP 8.1+) avec les extensions :
  - `curl` (pour contacter l'API Audiomack et relayer les flux audio)
  - `mbstring` (pour gérer correctement les textes UTF-8)
- **Ou Node.js 18+** (recommandé : Node.js 22) : si PHP n'est pas installé, `npm run dev` démarre automatiquement un serveur Node.js compatible sur le port `3000`.

Pour vérifier que PHP et ses extensions sont bien présents dans votre terminal :

```bash
php -v
php -m | grep -E "curl|mbstring"
```

---

## Installation et démarrage pas à pas

### 1. Récupérer le projet

Placez-vous dans le dossier du projet avec votre terminal :

```bash
cd audiomack-scra
```

### 2. Configurer l'environnement (optionnel)

Le projet fonctionne déjà sans fichier `.env` grâce aux valeurs par défaut définies dans `configuration/configuration_api.php`.

Si vous souhaitez personnaliser la configuration, copiez le fichier d'exemple :

```bash
cp .env.example .env
```

Variables disponibles dans `.env` :

| Variable | Rôle |
| --- | --- |
| `AUDIOMACK_API_URL` | URL de base de l'API Audiomack (par défaut : `https://api.audiomack.com/v1`) |
| `AUDIOMACK_CONSUMER_KEY` | Clé consommateur OAuth 1.0a |
| `AUDIOMACK_CONSUMER_SECRET` | Secret consommateur OAuth 1.0a |
| `AUDIOMACK_JOURNAL_NIVEAU` | Variable réservée pour le niveau de journalisation |

> Ne publiez jamais votre fichier `.env` (il est déjà ignoré par `.gitignore`).

### 3. Lancer l'application

**Méthode recommandée (directement avec PHP)** :

```bash
php -S 0.0.0.0:3000 routeur.php
```

**Méthode alternative (via Node.js)** :

```bash
npm run dev
```

*(Cette commande exécute `demarrage.mjs`, qui lance `php -S 0.0.0.0:3000 routeur.php` si PHP est installé, ou bascule automatiquement sur un serveur Node.js intégré sur le port `3000` sinon.)*

### 4. Ouvrir dans le navigateur

Ouvrez l'adresse suivante dans votre navigateur :

```text
http://localhost:3000
```

Pour arrêter le serveur, appuyez sur `Ctrl + C` dans le terminal.

---

## Comment utiliser l'interface

1. **Rechercher une musique ou un artiste**
   - Saisissez un mot-clé (ex. `amapiano`) dans la barre de recherche.
   - Choisissez éventuellement une suggestion dans la liste déroulante, puis cliquez sur **Rechercher** (ou appuyez sur `Entrée`).
   - Parcourez les résultats, changez de page ou cliquez sur un nom d'artiste pour ouvrir sa fiche complète.

2. **Analyser un lien ou un identifiant Audiomack**
   - Collez un lien complet, par exemple :
     - Morceau : `https://audiomack.com/artiste/song/titre`
     - Album : `https://audiomack.com/artiste/album/nom-album`
     - Playlist : `https://audiomack.com/artiste/playlist/nom-playlist`
     - Artiste : `https://audiomack.com/nom-artiste`
     - Identifiant numérique de morceau : `24088244`
   - Le bouton passe automatiquement à **Analyser** : cliquez dessus pour charger toutes les informations.

3. **Écouter et naviguer**
   - Cliquez sur la pochette ou le bouton lecture d'une carte pour lancer le morceau dans le **lecteur dock** en bas de page.
   - Sur la fiche d'un morceau, cliquez directement sur la **forme d'onde** pour vous déplacer dans la lecture.

4. **Télécharger un morceau**
   - Ouvrez la fiche d'un morceau puis utilisez l'option de téléchargement.
   - L'application vérifie le flux disponible, enregistre une copie locale dans le dossier `musiques/` (créé automatiquement) et propose le téléchargement du fichier.

---

## Organisation du projet

```text
.
├── index.php                       # Point d'entrée HTML (charge la configuration et la vue)
├── routeur.php                     # Routeur pour le serveur PHP intégré (protège les fichiers .php)
├── api.php                         # Point d'entrée unique de l'API JSON et du streaming audio
├── demarrage.mjs                   # Script de démarrage (PHP si présent, sinon serveur Node.js sur le port 3000)
├── package.json                    # Scripts pratiques : dev, build, lint
├── .env.example                    # Exemple de variables d'environnement
├── configuration/
│   └── configuration_api.php       # Chargement du .env et constantes globales
├── controleurs/
│   └── controleur_audiomack.php    # Orchestration des actions demandées à api.php
├── services/
│   ├── service_oauth.php           # Signature OAuth 1.0a (HMAC-SHA1)
│   ├── service_har.php             # Lecture optionnelle de fichiers .har locaux (ignorés s'ils sont absents)
│   ├── service_client_audiomack.php# Appels HTTP (cURL) simples et parallèles vers l'API Audiomack
│   ├── service_donnees_artiste.php # Agrégation et pagination des données d'un artiste
│   ├── service_analyse_url.php     # Validation et résolution des URL Audiomack
│   ├── service_stockage_audio.php  # Gestion du dossier local musiques/
│   └── service_flux_audio.php      # Vérification, sauvegarde et proxy/streaming audio (support Range)
├── modeles/
│   ├── modele_artiste.php          # Normalisation d'un profil artiste
│   ├── modele_piste.php            # Normalisation d'une piste et des cartes de recherche
│   ├── modele_collection.php       # Normalisation d'un album ou d'une playlist
│   └── modele_donnees_artiste.php  # Normalisation des onglets artiste, playlists et soutiens
├── utilitaires/
│   ├── formatage.php               # Durées, dates ISO, waveform, nettoyage des noms de fichiers
│   ├── journalisation.php          # Écriture des logs dans donnees/journaux.log
│   └── reponse_http.php            # Réponses JSON standardisées et lecture sécurisée des paramètres
├── composants/                     # Blocs HTML réutilisables (en-tête, barre de recherche, lecteur dock)
├── vues/
│   └── page_principale.php         # Page HTML principale
├── ressources/
│   ├── js/                         # Logique côté navigateur (recherche, lecteur, onde, artistes, etc.)
│   └── styles/                     # Feuilles de style CSS modulaires
├── CAPTURES/                       # Captures d'écran illustrant les pages de l'application
└── tests/
    └── tests_unitaires.php         # Tests unitaires PHP (les vérifications HAR nécessitent des captures locales)
```

Les dossiers `musiques/` (fichiers audio téléchargés) et `donnees/journaux.log` (journaux d'activité) sont créés automatiquement à l'usage et ignorés par Git.

---

## Endpoints disponibles (`api.php`)

Toutes les requêtes passent par `/api.php?action=...` :

| Action | Paramètres principaux | Description |
| --- | --- | --- |
| `analyser` | `url` | Analyse une URL Audiomack (piste, album, playlist, artiste) ou un ID de piste |
| `artiste` | `slug` | Charge la page complète d'un artiste et toutes ses sections |
| `contenu_artiste` | `slug`, `id`, `onglet`, `page` | Charge la page suivante d'un onglet artiste |
| `rechercher` | `q`, `page`, `show`, `sort` | Recherche paginée (`show`: `music`, `songs`, `albums` ; `sort`: `popular`, `recent`) |
| `suggestions` | `q` | Retourne jusqu'à 6 suggestions d'autocomplétion |
| `verifier_flux` | `id`, `titre` | Inspecte le format, le type MIME, la taille et l'existence locale du fichier |
| `sauvegarder` | `id`, `titre` | Télécharge et sauvegarde la piste dans `musiques/` |
| `flux` | `id`, `titre` | Diffuse l'audio en streaming HTTP (compatible `Range`) |
| `telecharger` | `id`, `titre` | Sauvegarde la piste si nécessaire puis l'envoie en pièce jointe |

---

## Tests et vérification du code

- **Lancer les tests unitaires** :

  ```bash
  php tests/tests_unitaires.php
  ```

  Ce script vérifie la signature OAuth 1.0a, le formatage des durées/ondes, la normalisation des modèles et le stockage local. *(Remarque : les fichiers `.har` ayant été supprimés de la racine, les assertions qui lisent ces captures nécessitent des fichiers `.har` locaux pour passer.)*

- **Vérifier la syntaxe du projet** :

  ```bash
  npm run lint
  ```

  *(Vérifie `demarrage.mjs` avec Node.js et exécute aussi `php -l` sur tous les fichiers PHP si PHP est installé.)*

---

## Dépannage rapide

- **`php: command not found`** : installez `php-cli`, `php-curl` et `php-mbstring` (sur Ubuntu/Debian : `sudo apt install php-cli php-curl php-mbstring`), ou lancez l'application avec `npm run dev` si vous avez Node.js.
- **Erreur réseau lors d'une recherche ou d'une analyse** : l'application contacte directement l'API Audiomack en ligne (les anciens fichiers `.har` de secours ont été supprimés). Vérifiez votre connexion Internet et la configuration de `.env`.
- **Erreur d'écriture dans `musiques/` ou `donnees/`** : assurez-vous que l'utilisateur qui lance le serveur possède les droits d'écriture sur le dossier du projet.
- **Le port `3000` est déjà utilisé** : arrêtez le programme qui occupe ce port ou lancez PHP sur un autre port, par exemple `php -S 0.0.0.0:8080 routeur.php`.
