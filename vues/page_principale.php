<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="theme-color" content="#ffffff" />
  <meta name="description" content="Extracteur de métadonnées Audiomack, lecteur à forme d'onde interactive et téléchargeur audio." />
  <meta property="og:title" content="AM Scraper - Extracteur de métadonnées et audio Audiomack" />
  <meta property="og:description" content="Recherchez n'importe quel morceau, album ou artiste Audiomack pour voir ses statistiques, métadonnées d'éditeur, lire la forme d'onde et télécharger l'audio." />
  <title>AM Scraper - Extracteur de métadonnées et audio Audiomack</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Hanken+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="./ressources/styles/base.css" />
  <link rel="stylesheet" href="./ressources/styles/cartes_et_details.css" />
  <link rel="stylesheet" href="./ressources/styles/lecteur_onde.css" />
  <link rel="stylesheet" href="./ressources/styles/page_artiste.css" />
</head>
<body>
  <div class="page" id="page">
    <?php require dirname(__DIR__) . '/composants/entete.php'; ?>

    <main class="hero">
      <div class="intro">
        <div class="intro-contenu">
          <h1 class="titre-principal">Recherchez n'importe quel titre Audiomack, obtenez chaque détail.</h1>
          <p class="sous-titre">Tapez un titre ou un nom d'artiste, ou collez un lien Audiomack : lecture par forme d'onde, statistiques d'écoute, métadonnées éditeur et téléchargement audio.</p>
        </div>
      </div>

      <?php require dirname(__DIR__) . '/composants/barre_recherche.php'; ?>

      <div class="ondes" id="ondes" aria-hidden="true"></div>

      <div class="statut" id="zone-statut" hidden>
        <div class="chargement" id="boite-chargement" role="status" hidden>
          <span class="spinner"></span><span id="message-chargement">Récupération des données...</span>
        </div>
        <div class="erreur" id="boite-erreur" role="alert" hidden></div>
      </div>

      <section class="resultats" id="resultats-recherche" aria-label="Résultats de recherche" hidden></section>
      <div class="resultats" id="resultats" hidden></div>
    </main>
  </div>

  <?php require dirname(__DIR__) . '/composants/pied_lecteur.php'; ?>

  <script src="./ressources/js/utilitaires_ui.js"></script>
  <script src="./ressources/js/dessin_onde.js"></script>
  <script src="./ressources/js/lecteur_onde.js"></script>
  <script src="./ressources/js/lecteur_dock.js"></script>
  <script src="./ressources/js/telechargement_audio.js"></script>
  <script src="./ressources/js/rendu_resultats.js"></script>
  <script src="./ressources/js/rendu_page_artiste.js"></script>
  <script src="./ressources/js/page_artiste.js"></script>
  <script src="./ressources/js/pagination_recherche.js"></script>
  <script src="./ressources/js/suggestions_recherche.js"></script>
  <script src="./ressources/js/application.js"></script>
</body>
</html>
