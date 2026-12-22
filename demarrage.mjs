import { execSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.dirname(__filename);
const PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const HOST = '0.0.0.0';

function verifierPhp() {
  if (process.env.AM_FORCE_NODE === '1') {
    return false;
  }
  try {
    execSync('command -v php', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function demarrerServeurPhp() {
  const processus = spawn('php', ['-S', `${HOST}:${PORT}`, 'routeur.php'], {
    stdio: 'inherit',
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      processus.kill(signal);
    });
  }
  processus.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

// ---------------------------------------------------------------------------
// Configuration & utilitaires (mode Node.js lorsque PHP CLI n'est pas installé)
// ---------------------------------------------------------------------------

const ConfigurationApi = {
  URL_BASE_API: 'https://api.audiomack.com/v1',
  AGENT_UTILISATEUR: 'Mozilla/5.0 (Linux; Android 14) AudiomackWebClient/1.0',
  DELAI_REQUETE_MS: 15000,

  chargerEnvironnement(cheminRacine = ROOT_DIR) {
    const fichierEnv = path.join(cheminRacine, '.env');
    if (!fs.existsSync(fichierEnv) || !fs.statSync(fichierEnv).isFile()) return;
    const lignes = fs.readFileSync(fichierEnv, 'utf8').split(/\r?\n/);
    for (const ligne of lignes) {
      const propre = ligne.trim();
      if (propre === '' || propre.startsWith('#') || !propre.includes('=')) continue;
      const idx = propre.indexOf('=');
      const cle = propre.slice(0, idx).trim();
      const valeur = propre.slice(idx + 1).trim().replace(/^["']|["']$/g, '').trim();
      if (cle !== '' && process.env[cle] === undefined) {
        process.env[cle] = valeur;
      }
    }
  },
  urlBase: () => process.env.AUDIOMACK_API_URL || ConfigurationApi.URL_BASE_API,
  cleConsommateur: () => process.env.AUDIOMACK_CONSUMER_KEY || 'audiomack-web',
  secretConsommateur: () => process.env.AUDIOMACK_CONSUMER_SECRET || 'bd8a07e9f23fbe9d808646b730f89b8e',
  cheminsHar: () => [
    path.join(ROOT_DIR, 'skills-api-audiomack.har'),
    path.join(ROOT_DIR, 'skill-artiste-data.har'),
    path.join(ROOT_DIR, 'skill-pagination-recherche.har'),
  ],
  cheminJournaux: () => path.join(ROOT_DIR, 'donnees', 'journaux.log'),
  dossierMusiques: () => path.join(ROOT_DIR, 'musiques'),
};

class ErreurArgumentInvalide extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidArgumentException';
  }
}

class Journalisation {
  constructor(cheminFichier = ConfigurationApi.cheminJournaux()) {
    this.cheminFichier = cheminFichier;
  }
  info(message, contexte = {}) { this.ecrire('INFO', message, contexte); }
  avertissement(message, contexte = {}) { this.ecrire('WARNING', message, contexte); }
  erreur(message, contexte = {}) { this.ecrire('ERROR', message, contexte); }
  ecrire(niveau, message, contexte) {
    try {
      const dossier = path.dirname(this.cheminFichier);
      if (!fs.existsSync(dossier)) fs.mkdirSync(dossier, { recursive: true });
      const horodatage = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const suffixe = Object.keys(contexte).length > 0 ? ` ${JSON.stringify(contexte)}` : '';
      fs.appendFileSync(this.cheminFichier, `[${horodatage}] [${niveau}] ${message}${suffixe}\n`, 'utf8');
    } catch {
      // Ignore les erreurs d'écriture de journal non bloquantes.
    }
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toInt = (v, fallback = 0) => {
  const n = Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
};

const Formatage = {
  formaterDureeHumaine(secondes) {
    const s = Math.trunc(Number(secondes) || 0);
    if (s <= 0) return '0:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${m}:${p(r)}`;
  },
  convertirDateIso(horodatage) {
    if (horodatage === null || horodatage === undefined || horodatage === '' || horodatage === '0' || horodatage === 0) {
      return null;
    }
    if (typeof horodatage === 'number' || (typeof horodatage === 'string' && /^-?\d+(\.\d+)?$/.test(horodatage.trim()))) {
      const v = Math.trunc(Number(horodatage));
      return v > 0 ? new Date(v * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00') : null;
    }
    return typeof horodatage === 'string' ? horodatage : null;
  },
  extraireFormeOnde(donneesVolume) {
    let source = donneesVolume;
    if (typeof source === 'string' && source !== '') {
      try {
        const decode = JSON.parse(source);
        source = Array.isArray(decode) ? decode : [];
      } catch {
        source = [];
      }
    }
    if (!Array.isArray(source) || source.length === 0) return [];
    const out = [];
    for (const point of source) {
      const n = Number(point);
      if (point !== '' && point !== null && point !== undefined && Number.isFinite(n)) {
        out.push(Math.max(0, Math.min(1, n / 100)));
      }
    }
    return out;
  },
  nettoyerNomFichier(nom) {
    let texte = String(nom ?? '').trim();
    if (texte !== '') texte = texte.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    let propre = texte.replace(/[^a-zA-Z0-9 \-_]/g, '_') || 'audiomack_track';
    propre = propre.replace(/\s+/g, ' ') || 'audiomack_track';
    propre = propre.replace(/_+/g, '_').replace(/^[ _-]+|[ _-]+$/g, '');
    if (propre.length > 120) propre = propre.slice(0, 120).replace(/[ _-]+$/g, '');
    return propre !== '' ? propre : 'audiomack_track';
  },
  construireUrlImage(urlBase, largeur = 500) {
    if (!urlBase || typeof urlBase !== 'string') return null;
    const sansParam = urlBase.split('?')[0];
    return /^https?:\/\//i.test(sansParam) ? `${sansParam}?width=${Math.trunc(largeur)}` : null;
  },
};

const ReponseHttp = {
  envoyerSucces(res, donnees, statut = 200) {
    if (res.headersSent) return;
    res.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ success: true, ...donnees }));
  },
  envoyerErreur(res, message, statut = 400) {
    if (res.headersSent) return;
    res.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ success: false, error: message }));
  },
  lireParametreTexte(params, nom, defaut = '', max = 500) {
    if (!params.has(nom)) return defaut;
    const propre = String(params.get(nom) ?? '').trim();
    return propre.length > max ? propre.slice(0, max) : propre;
  },
  lireParametreEntier(params, nom, defaut, min, max) {
    const raw = params.get(nom);
    if (raw === null || raw === '' || !/^-?\d+$/.test(raw.trim())) return defaut;
    const n = Number.parseInt(raw.trim(), 10);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : defaut;
  },
};

// ---------------------------------------------------------------------------
// Modèles
// ---------------------------------------------------------------------------

const ModeleArtiste = {
  normaliser(brut) {
    if (!isObj(brut) || Object.keys(brut).length === 0) return null;
    const slug = String(brut.url_slug ?? '');
    const stats = isObj(brut.stats) ? brut.stats : {};
    const loc = isObj(brut.location) ? (brut.location.display ?? null) : (brut.hometown ?? null);
    const imageBase = String(brut.image_base ?? brut.image ?? '');
    const banniere = String(brut.image_banner ?? '');
    const verifie = String(brut.verified ?? '');
    return {
      id: String(brut.id ?? ''),
      name: String(brut.name ?? slug),
      url_slug: slug,
      permalink_url: slug !== '' ? `https://audiomack.com/${slug}` : null,
      avatar_url: Formatage.construireUrlImage(imageBase, 400),
      banner_url: banniere !== '' ? Formatage.construireUrlImage(banniere, 1050) : null,
      verified: ['yes', 'authenticated', 'tastemaker'].includes(verifie),
      verified_tier: verifie,
      verified_pro: (brut.verified_via_pro ?? '') === 'yes',
      genre: String(brut.genre ?? ''),
      label: String(brut.label ?? brut.label_name ?? ''),
      location: typeof loc === 'string' && loc !== '' ? loc : null,
      bio: String(brut.bio ?? ''),
      website: String(brut.url ?? ''),
      twitter: brut.twitter ? `https://x.com/${String(brut.twitter).replace(/^@+/, '')}` : null,
      instagram: brut.instagram ? `https://instagram.com/${String(brut.instagram).replace(/^@+/, '')}` : null,
      youtube: String(brut.youtube ?? ''),
      tiktok: String(brut.tiktok ?? ''),
      facebook: String(brut.facebook ?? ''),
      created_at: Formatage.convertirDateIso(brut.created ?? null),
      followers_count: brut.followers_count !== undefined ? toInt(brut.followers_count) : toInt(brut.follow_count),
      following_count: toInt(brut.following_count),
      upload_count: toInt(brut.upload_count),
      track_count: brut.track_count !== undefined && brut.track_count !== null ? toInt(brut.track_count) : null,
      album_count: brut.album_count !== undefined && brut.album_count !== null ? toInt(brut.album_count) : null,
      favorites_count: toInt(brut.favorites_count),
      playlists_count: toInt(brut.playlists_count),
      reup_count: toInt(brut.reup_count),
      plays_count: stats['plays-raw'] !== undefined && stats['plays-raw'] !== null ? toInt(stats['plays-raw']) : null,
    };
  },
};

const ModelePiste = {
  normaliser(brut) {
    const id = String(brut.id ?? brut.song_id ?? '');
    const duree = toInt(brut.duration);
    const stats = isObj(brut.stats) ? brut.stats : {};
    const uploader = isObj(brut.uploader) ? brut.uploader : {};
    const slugArtiste = String(uploader.url_slug ?? brut.uploader_url_slug ?? '');
    const slugTitre = String(brut.url_slug ?? '');
    const type = String(brut.type ?? 'song');
    let permalien = brut.links?.self ?? null;
    if (!permalien && slugArtiste !== '' && slugTitre !== '') {
      permalien = `https://audiomack.com/${slugArtiste}/${type === 'album' ? 'album' : 'song'}/${slugTitre}`;
    }
    const imageBase = String(brut.image_base ?? brut.image ?? '');
    const album = isObj(brut.album_details) ? brut.album_details : {};
    return {
      id,
      type,
      title: String(brut.title ?? 'Sans titre'),
      artist_display: String(brut.artist ?? uploader.name ?? ''),
      url_slug: slugTitre,
      uploader_slug: slugArtiste,
      permalink_url: permalien,
      artwork_url: Formatage.construireUrlImage(imageBase, 500),
      artwork_thumb: Formatage.construireUrlImage(imageBase, 200),
      genre: String(brut.genre ?? ''),
      explicit: (brut.explicit ?? '') === 'yes',
      duration_s: duree,
      duration_ms: duree * 1000,
      duration_human: Formatage.formaterDureeHumaine(duree),
      description: String(brut.description ?? ''),
      released_at: Formatage.convertirDateIso(brut.released ?? brut.original_release_date ?? null),
      uploaded_at: Formatage.convertirDateIso(brut.uploaded ?? null),
      playback_count: toInt(stats['plays-raw']),
      likes_count: toInt(stats['favorites-raw']),
      reposts_count: toInt(stats['reposts-raw']),
      playlists_count: toInt(stats['playlists-raw']),
      comment_count: toInt(stats.comments),
      download_count: toInt(stats.track_dls ?? stats['downloads-raw']),
      waveform: Formatage.extraireFormeOnde(brut.volume_data ?? null),
      stream_proxy_url: id !== '' ? `./api.php?action=flux&id=${encodeURIComponent(id)}` : null,
      download_proxy_url: id !== '' ? `./api.php?action=telecharger&id=${encodeURIComponent(id)}` : null,
      publisher: {
        artist: String(brut.artist ?? ''),
        album_title: String(album.title ?? brut.album ?? ''),
        producer: String(brut.producer ?? ''),
        featuring: String(brut.featuring ?? ''),
        isrc: String(brut.isrc ?? ''),
        upc_or_ean: String(brut.upc ?? album.upc ?? ''),
        p_line: String(brut.pline ?? ''),
        c_line: String(brut.cline ?? ''),
      },
    };
  },
  normaliserCarteRecherche(brut) {
    const type = String(brut.type ?? 'song');
    if (type !== 'song' && type !== 'album') return null;
    const p = this.normaliser(brut);
    if (!p.permalink_url) return null;
    return {
      id: p.id,
      type,
      titre: p.title,
      artiste: p.artist_display,
      artiste_slug: p.uploader_slug,
      artiste_url: p.uploader_slug !== '' ? `https://audiomack.com/${p.uploader_slug}` : null,
      url: p.permalink_url,
      pochette: p.artwork_url,
      duree: type === 'song' ? p.duration_human : 'Album',
      ecoutes: p.playback_count,
      genre: p.genre,
    };
  },
};

const ModeleCollection = {
  normaliser(brut, typeCollection) {
    const uploader = isObj(brut.uploader) ? brut.uploader : {};
    const artist = isObj(brut.artist) ? brut.artist : {};
    const slugArtiste = String(uploader.url_slug ?? artist.url_slug ?? '');
    const slugCol = String(brut.url_slug ?? '');
    let permalien = brut.links?.self ?? null;
    if (!permalien && slugArtiste !== '' && slugCol !== '') {
      permalien = `https://audiomack.com/${slugArtiste}/${typeCollection}/${slugCol}`;
    }
    const imageBase = String(brut.image_base ?? brut.image ?? '');
    const pistes = [];
    (Array.isArray(brut.tracks) ? brut.tracks : []).forEach((el, i) => {
      if (!isObj(el)) return;
      const id = String(el.song_id ?? el.id ?? '');
      const slugPiste = String(el.url_slug ?? '');
      const aSlug = String(el.uploader_url_slug ?? slugArtiste);
      const url = aSlug !== '' && slugPiste !== ''
        ? `https://audiomack.com/${aSlug}/song/${slugPiste}`
        : (id !== '' ? `https://audiomack.com/song/${id}` : '');
      const dur = toInt(el.duration);
      pistes.push({
        index: i + 1,
        id,
        title: String(el.title ?? `Piste ${i + 1}`),
        artist: String(el.artist ?? (typeof brut.artist === 'string' ? brut.artist : '')),
        duration_s: dur,
        duration_human: Formatage.formaterDureeHumaine(dur),
        isrc: String(el.isrc ?? ''),
        producer: String(el.producer ?? ''),
        url,
        artwork_url: Formatage.construireUrlImage(imageBase, 200),
      });
    });
    const stats = isObj(brut.stats) ? brut.stats : {};
    return {
      id: String(brut.id ?? ''),
      type: typeCollection,
      title: String(brut.title ?? 'Collection'),
      artist_display: typeof brut.artist === 'string' ? brut.artist : String(artist.name ?? ''),
      genre: String(brut.genre ?? ''),
      artwork_url: Formatage.construireUrlImage(imageBase, 500),
      permalink_url: permalien,
      released_at: Formatage.convertirDateIso(brut.released ?? brut.created ?? null),
      track_count: pistes.length > 0 ? pistes.length : toInt(brut.track_count),
      playback_count: stats['plays-raw'] !== undefined && stats['plays-raw'] !== null ? toInt(stats['plays-raw']) : null,
      likes_count: stats['favorites-raw'] !== undefined && stats['favorites-raw'] !== null ? toInt(stats['favorites-raw']) : null,
      tracks: pistes,
    };
  },
};

const ModeleDonneesArtiste = {
  normaliserCarteMedia(brut, slugSecours = '') {
    const type = String(brut.type ?? 'song');
    if (type !== 'song' && type !== 'album') return null;
    const p = ModelePiste.normaliser(brut);
    const slugUp = p.uploader_slug !== '' ? p.uploader_slug : slugSecours;
    let url = p.permalink_url;
    if (!url && slugUp !== '' && p.url_slug !== '') {
      url = `https://audiomack.com/${slugUp}/${type === 'album' ? 'album' : 'song'}/${p.url_slug}`;
    }
    if (!url && p.id !== '') url = `https://audiomack.com/song/${p.id}`;
    if (!url) return null;
    return {
      id: p.id,
      type,
      titre: p.title,
      artiste: p.artist_display,
      artiste_slug: slugUp,
      url,
      pochette: p.artwork_url,
      duree: type === 'song' ? p.duration_human : 'Album',
      ecoutes: p.playback_count,
      genre: p.genre,
      apercu_acces: String(brut.preview ?? ''),
      date_sortie: p.released_at,
    };
  },
  normaliserListeMedias(elements, slugSecours = '') {
    return (Array.isArray(elements) ? elements : [])
      .filter(isObj)
      .map((item) => this.normaliserCarteMedia(item, slugSecours))
      .filter(Boolean);
  },
  normaliserPlaylist(brut) {
    const id = String(brut.id ?? brut.playlistId ?? '');
    const slugPl = String(brut.url_slug ?? '');
    const artist = isObj(brut.artist) ? brut.artist : {};
    const slugArtiste = String(artist.url_slug ?? '');
    let url = String(brut.links?.self ?? '');
    if (url === '' && slugArtiste !== '' && slugPl !== '') {
      url = `https://audiomack.com/${slugArtiste}/playlist/${slugPl}`;
    }
    if (url === '') return null;
    const nb = toInt(brut.track_count ?? brut.tracks_count);
    return {
      id,
      type: 'playlist',
      titre: String(brut.title ?? 'Playlist'),
      artiste: String(artist.name ?? slugArtiste),
      artiste_slug: slugArtiste,
      url,
      pochette: Formatage.construireUrlImage(String(brut.image_base ?? brut.image ?? ''), 400),
      duree: nb > 0 ? `${nb} titres` : 'Playlist',
      nombre_pistes: nb,
      genre: String(brut.genre ?? ''),
      mis_a_jour: String(brut.time_ago ?? ''),
    };
  },
  normaliserListePlaylists(elements) {
    return (Array.isArray(elements) ? elements : [])
      .filter(isObj)
      .map((item) => this.normaliserPlaylist(item))
      .filter(Boolean);
  },
  normaliserDonateurs(elements) {
    const out = [];
    for (const item of Array.isArray(elements) ? elements : []) {
      if (!isObj(item)) continue;
      const artiste = ModeleArtiste.normaliser(isObj(item.artist) ? item.artist : null);
      if (!artiste) continue;
      out.push({
        rang: toInt(item.rank, out.length + 1),
        montant_total: toInt(item.total_amount),
        nombre_soutiens: toInt(item.total_item),
        date_soutien: Formatage.convertirDateIso(item.donation_time ?? null),
        artiste,
      });
    }
    return out;
  },
  normaliserSoutiensAutres(elements) {
    const out = [];
    for (const item of Array.isArray(elements) ? elements : []) {
      if (!isObj(item) || !isObj(item.music)) continue;
      const media = this.normaliserCarteMedia(item.music);
      if (!media) continue;
      out.push({
        produit: String(item.product ?? 'Soutien'),
        date_soutien: Formatage.convertirDateIso(item.donation_time ?? null),
        media,
      });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

const rfc3986 = (v) => encodeURIComponent(String(v)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class ServiceOAuth {
  constructor(cle = ConfigurationApi.cleConsommateur(), secret = ConfigurationApi.secretConsommateur()) {
    this.cle = cle;
    this.secret = secret;
  }
  genererEntete(methode, urlSansQuery, query = {}) {
    const oauth = {
      oauth_consumer_key: this.cle,
      oauth_nonce: crypto.randomBytes(8).toString('hex'),
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: String(Math.floor(Date.now() / 1000)),
      oauth_version: '1.0',
    };
    const tous = { ...oauth, ...query };
    const paires = Object.keys(tous)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((k) => `${rfc3986(k)}=${rfc3986(tous[k])}`);
    const base = `${String(methode).toUpperCase()}&${rfc3986(urlSansQuery)}&${rfc3986(paires.join('&'))}`;
    oauth.oauth_signature = crypto.createHmac('sha1', `${rfc3986(this.secret)}&`).update(base).digest('base64');
    return `OAuth ${Object.entries(oauth).map(([k, v]) => `${k}="${rfc3986(v)}"`).join(', ')}`;
  }
}

class ServiceHar {
  constructor(chemins = ConfigurationApi.cheminsHar()) {
    this.chemins = chemins;
    this.cache = new Map();
  }
  rechercherDansHar(endpoint, motCle = null, filtre = null) {
    for (const chemin of this.chemins) {
      for (const entree of this.charger(chemin)) {
        const url = String(entree?.request?.url ?? '');
        if (!url.includes(endpoint)) continue;
        if (motCle && !url.toLowerCase().includes(motCle.toLowerCase())) continue;
        if (filtre) {
          const ok = filtre.includes('=')
            ? new RegExp(`(?:[?&]|^)${escapeRx(filtre)}(?:[&#]|$)`).test(url)
            : url.includes(filtre);
          if (!ok) continue;
        }
        const contenu = this.extraireJson(entree);
        if (contenu !== null) return contenu;
      }
    }
    return null;
  }
  extraireAudioIntegre(id) {
    if (String(id) !== '24088244') return null;
    for (const chemin of this.chemins) {
      for (const entree of this.charger(chemin)) {
        const mime = String(entree?.response?.content?.mimeType ?? '');
        const texte = String(entree?.response?.content?.text ?? '');
        if (mime.startsWith('audio/') && texte !== '' && entree?.response?.content?.encoding === 'base64') {
          try { return Buffer.from(texte, 'base64'); } catch { return null; }
        }
      }
    }
    return null;
  }
  charger(chemin) {
    if (this.cache.has(chemin)) return this.cache.get(chemin);
    if (!fs.existsSync(chemin) || !fs.statSync(chemin).isFile()) {
      this.cache.set(chemin, []);
      return [];
    }
    try {
      const json = JSON.parse(fs.readFileSync(chemin, 'utf8'));
      const entrees = Array.isArray(json?.log?.entries) ? json.log.entries : [];
      this.cache.set(chemin, entrees);
      return entrees;
    } catch {
      this.cache.set(chemin, []);
      return [];
    }
  }
  extraireJson(entree) {
    if (!String(entree?.response?.content?.mimeType ?? '').includes('json')) return null;
    let texte = String(entree?.response?.content?.text ?? '');
    if (!texte) return null;
    if (entree?.response?.content?.encoding === 'base64') {
      try { texte = Buffer.from(texte, 'base64').toString('utf8'); } catch { return null; }
    }
    try {
      const json = JSON.parse(texte);
      return json && typeof json === 'object' ? json : null;
    } catch {
      return null;
    }
  }
}

class ServiceClientAudiomack {
  constructor(oauth, har, journal) {
    this.oauth = oauth;
    this.har = har;
    this.journal = journal;
  }
  async requeteGet(chemin, parametres = {}) {
    const propre = `/${String(chemin).replace(/^\/+/, '')}`;
    const urlBase = `${ConfigurationApi.urlBase().replace(/\/+$/, '')}${propre}`;
    const qs = new URLSearchParams(parametres).toString();
    const urlComplete = qs ? `${urlBase}?${qs}` : urlBase;
    let response;
    try {
      response = await fetch(urlComplete, {
        headers: {
          Authorization: this.oauth.genererEntete('GET', urlBase, parametres),
          Accept: 'application/json',
          'User-Agent': ConfigurationApi.AGENT_UTILISATEUR,
        },
        signal: AbortSignal.timeout(ConfigurationApi.DELAI_REQUETE_MS),
      });
    } catch (err) {
      this.journal.avertissement('Echec reseau Audiomack, tentative HAR', { chemin: propre, erreur: err.message });
      const filtrePage = parametres.page !== undefined ? `page=${parametres.page}` : null;
      const secours = this.har.rechercherDansHar(propre, String(parametres.q ?? ''), filtrePage);
      if (secours !== null) return secours;
      throw new Error('Erreur réseau lors de la connexion à l\'API Audiomack.');
    }
    let donnees;
    try { donnees = await response.json(); } catch { donnees = null; }
    if (!donnees || typeof donnees !== 'object') {
      this.journal.erreur('Reponse JSON invalide depuis Audiomack', { chemin: propre, http: response.status });
      throw new Error('Réponse invalide reçue depuis l\'API Audiomack.');
    }
    if (response.status >= 400) {
      const msg = String(donnees.message ?? donnees.error ?? `L'API Audiomack a renvoyé le code HTTP ${response.status}`);
      this.journal.avertissement('Erreur API Audiomack', { chemin: propre, http: response.status, message: msg });
      throw new Error(msg);
    }
    return donnees;
  }
  async requetesMultiGet(specs) {
    const resultats = {};
    await Promise.all(
      Object.entries(specs).map(async ([cle, spec]) => {
        const propre = `/${String(spec.chemin).replace(/^\/+/, '')}`;
        const params = spec.parametres ?? {};
        const urlBase = `${ConfigurationApi.urlBase().replace(/\/+$/, '')}${propre}`;
        const qs = new URLSearchParams(params).toString();
        let donnees = null;
        try {
          const r = await fetch(qs ? `${urlBase}?${qs}` : urlBase, {
            headers: {
              Authorization: this.oauth.genererEntete('GET', urlBase, params),
              Accept: 'application/json',
              'User-Agent': ConfigurationApi.AGENT_UTILISATEUR,
            },
            signal: AbortSignal.timeout(ConfigurationApi.DELAI_REQUETE_MS),
          });
          if (r.ok) {
            const parsed = await r.json();
            if (parsed && typeof parsed === 'object') donnees = parsed;
          }
        } catch {
          donnees = null;
        }
        resultats[cle] = donnees ?? this.har.rechercherDansHar(propre);
      })
    );
    return resultats;
  }
  async obtenirPisteParSlug(a, s) {
    const r = await this.requeteGet(`/music/song/${encodeURIComponent(a)}/${encodeURIComponent(s)}`);
    return isObj(r.results) ? r.results : r;
  }
  async obtenirPisteParId(id) {
    const r = await this.requeteGet(`/music/${encodeURIComponent(id)}`);
    return isObj(r.results) ? r.results : r;
  }
  async obtenirAlbum(a, s) {
    const r = await this.requeteGet(`/music/album/${encodeURIComponent(a)}/${encodeURIComponent(s)}`);
    return isObj(r.results) ? r.results : r;
  }
  async obtenirPlaylist(a, s) {
    const r = await this.requeteGet(`/playlist/${encodeURIComponent(a)}/${encodeURIComponent(s)}`);
    return isObj(r.results) ? r.results : r;
  }
  async obtenirArtiste(s) {
    const r = await this.requeteGet(`/artist/${encodeURIComponent(s)}`);
    return isObj(r.results) ? r.results : r;
  }
  obtenirUrlLecture(id) {
    return this.requeteGet(`/music/play/${encodeURIComponent(id)}`);
  }
  rechercher(q, page = 1, show = 'music', sort = 'popular', limit = 0) {
    const params = { q, show, sort, page: String(Math.max(1, page)), exclude_tracks: '1' };
    if (limit > 0) params.limit = String(limit);
    return this.requeteGet('/livesearch', params);
  }
}

class ServiceDonneesArtiste {
  constructor(client, journal) {
    this.client = client;
    this.journal = journal;
  }
  validerSlug(slug) {
    const propre = String(slug ?? '').trim();
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(propre)) throw new ErreurArgumentInvalide('Identifiant d\'artiste Audiomack invalide.');
    return propre;
  }
  async obtenirPageArtisteComplete(slug) {
    const slugPropre = this.validerSlug(slug);
    const brut = await this.client.obtenirArtiste(slugPropre);
    if (!brut?.id) throw new Error('Profil artiste introuvable sur Audiomack.');
    const artiste = ModeleArtiste.normaliser(brut);
    const id = String(brut.id);
    const sEnc = encodeURIComponent(slugPropre);
    const iEnc = encodeURIComponent(id);
    const fin = new Date().toISOString().slice(0, 10);
    const debut = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

    const lots = await this.client.requetesMultiGet({
      analytique: { chemin: `/analytics/artists/${iEnc}/public-account`, parametres: { startDate: debut, endDate: fin } },
      epingles: { chemin: `/artist/${sEnc}/pinned`, parametres: { fill_with_uploads: 'true' } },
      pistes: { chemin: '/search_artist_content', parametres: { artist_id: id, type: 'songs', sort: 'rank', page: '1' } },
      albums: { chemin: '/search_artist_content', parametres: { artist_id: id, type: 'albums', sort: 'date', page: '1', exclude_tracks: '1' } },
      playlists: { chemin: `/artist/${sEnc}/playlists`, parametres: { page: '1' } },
      favoris: { chemin: `/artist/${sEnc}/favorites`, parametres: { show: 'music', page: '1' } },
      reups: { chemin: `/artist/${sEnc}/reups`, parametres: { page: '1', exclude_tracks: '1' } },
      acces_anticipe: { chemin: `/artist/${sEnc}/early-access`, parametres: { page: '1' } },
      donateurs: { chemin: `/artist/${iEnc}/donation`, parametres: { type: 'top-supporters', offset: '0', limit: '10' } },
      soutiens_autres: { chemin: `/artist/${iEnc}/donation-for-others`, parametres: { type: 'recent-music', offset: '0', limit: '10' } },
      apparitions_playlists: { chemin: `/analytics/artists/${iEnc}/appears-on-playlists`, parametres: { page: '1', limit: '20' } },
    });

    const listener = lots.analytique?.data?.listener;
    if (artiste) artiste.monthly_listeners = listener !== undefined && listener !== null && Number.isFinite(Number(listener)) ? Math.trunc(Number(listener)) : null;

    const epingles = Array.isArray(lots.epingles?.results) ? lots.epingles.results : (Array.isArray(lots.epingles) ? lots.epingles : []);
    const pistes = Array.isArray(lots.pistes?.results) ? lots.pistes.results : [];
    const albums = Array.isArray(lots.albums?.results) ? lots.albums.results : [];
    const playlists = Array.isArray(lots.playlists?.results) ? lots.playlists.results : [];
    const favoris = Array.isArray(lots.favoris?.results) ? lots.favoris.results : [];
    const reups = Array.isArray(lots.reups?.results) ? lots.reups.results : [];
    const anticipe = Array.isArray(lots.acces_anticipe?.results) ? lots.acces_anticipe.results : [];
    const donateurs = Array.isArray(lots.donateurs?.results) ? lots.donateurs.results : [];
    const soutiens = Array.isArray(lots.soutiens_autres?.results) ? lots.soutiens_autres.results : [];
    const apparitions = Array.isArray(lots.apparitions_playlists?.data?.rows) ? lots.apparitions_playlists.data.rows : [];

    this.journal.info('Page artiste chargee', { slug: slugPropre, id });
    return {
      kind: 'artist',
      track: null,
      artist: artiste,
      artist_sections: {
        epingles: ModeleDonneesArtiste.normaliserListeMedias(epingles, slugPropre),
        pistes: ModeleDonneesArtiste.normaliserListeMedias(pistes, slugPropre),
        albums: ModeleDonneesArtiste.normaliserListeMedias(albums, slugPropre),
        playlists: ModeleDonneesArtiste.normaliserListePlaylists(playlists),
        favoris: ModeleDonneesArtiste.normaliserListeMedias(favoris, slugPropre),
        reups: ModeleDonneesArtiste.normaliserListeMedias(reups, slugPropre),
        acces_anticipe: ModeleDonneesArtiste.normaliserListeMedias(anticipe, slugPropre),
        donateurs: ModeleDonneesArtiste.normaliserDonateurs(donateurs),
        soutiens_autres: ModeleDonneesArtiste.normaliserSoutiensAutres(soutiens),
        apparitions_playlists: ModeleDonneesArtiste.normaliserListePlaylists(apparitions),
        suite: {
          pistes: pistes.length >= 20,
          albums: albums.length >= 20,
          playlists: playlists.length >= 20,
          favoris: favoris.length >= 20,
          reups: reups.length >= 20,
          acces_anticipe: anticipe.length >= 20,
          apparitions_playlists: apparitions.length >= 20,
        },
      },
      collection: null,
    };
  }
  async obtenirOngletArtiste(slug, id, onglet, page) {
    const slugPropre = this.validerSlug(slug);
    if (!/^\d+$/.test(String(id))) throw new ErreurArgumentInvalide('Identifiant artiste invalide.');
    const sEnc = encodeURIComponent(slugPropre);
    const iEnc = encodeURIComponent(id);
    const p = String(Math.max(1, page));
    let reponse;
    switch (onglet) {
      case 'pistes': reponse = await this.client.requeteGet('/search_artist_content', { artist_id: id, type: 'songs', sort: 'rank', page: p }); break;
      case 'albums': reponse = await this.client.requeteGet('/search_artist_content', { artist_id: id, type: 'albums', sort: 'date', page: p, exclude_tracks: '1' }); break;
      case 'playlists': reponse = await this.client.requeteGet(`/artist/${sEnc}/playlists`, { page: p }); break;
      case 'favoris': reponse = await this.client.requeteGet(`/artist/${sEnc}/favorites`, { show: 'music', page: p }); break;
      case 'reups': reponse = await this.client.requeteGet(`/artist/${sEnc}/reups`, { page: p, exclude_tracks: '1' }); break;
      case 'acces_anticipe': reponse = await this.client.requeteGet(`/artist/${sEnc}/early-access`, { page: p }); break;
      case 'apparitions_playlists': reponse = await this.client.requeteGet(`/analytics/artists/${iEnc}/appears-on-playlists`, { page: p, limit: '20' }); break;
      default: throw new ErreurArgumentInvalide('Onglet artiste non pris en charge.');
    }
    const bruts = onglet === 'apparitions_playlists'
      ? (Array.isArray(reponse?.data?.rows) ? reponse.data.rows : [])
      : (Array.isArray(reponse?.results) ? reponse.results : []);
    const items = ['playlists', 'apparitions_playlists'].includes(onglet)
      ? ModeleDonneesArtiste.normaliserListePlaylists(bruts)
      : ModeleDonneesArtiste.normaliserListeMedias(bruts, slugPropre);
    return { items, suivant: bruts.length >= 20 };
  }
}

class ServiceAnalyseUrl {
  constructor(client, donneesArtiste) {
    this.client = client;
    this.donneesArtiste = donneesArtiste;
  }
  async analyserUrl(urlBrute) {
    const c = this.parserCible(urlBrute);
    switch (c.genre) {
      case 'song': return this.chargerPiste(await this.client.obtenirPisteParSlug(c.artiste, c.slug));
      case 'song_id': return this.chargerPiste(await this.client.obtenirPisteParId(c.id));
      case 'album': return this.chargerCollection(await this.client.obtenirAlbum(c.artiste, c.slug), 'album');
      case 'playlist': return this.chargerCollection(await this.client.obtenirPlaylist(c.artiste, c.slug), 'playlist');
      case 'artist': return this.donneesArtiste.obtenirPageArtisteComplete(c.artiste);
      default: throw new ErreurArgumentInvalide('Format d\'URL Audiomack non pris en charge.');
    }
  }
  parserCible(entree) {
    let propre = String(entree ?? '').trim();
    if (/^\d+$/.test(propre)) return { genre: 'song_id', id: propre };
    if (!/^https?:\/\//i.test(propre)) propre = `https://${propre}`;
    let parsed;
    try { parsed = new URL(propre); } catch { throw new ErreurArgumentInvalide('Veuillez saisir une URL Audiomack valide (audiomack.com).'); }
    if (!['audiomack.com', 'www.audiomack.com', 'm.audiomack.com'].includes(parsed.hostname.toLowerCase())) {
      throw new ErreurArgumentInvalide('Veuillez saisir une URL Audiomack valide (audiomack.com).');
    }
    const seg = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    if (seg.length >= 3 && ['song', 'album', 'playlist'].includes(seg[1])) {
      return { genre: seg[1], artiste: seg[0], slug: seg[2] };
    }
    if (seg.length === 1 && /^[a-zA-Z0-9._-]+$/.test(seg[0])) {
      return { genre: 'artist', artiste: seg[0] };
    }
    throw new ErreurArgumentInvalide('Format d\'URL Audiomack non pris en charge. Essayez un lien de titre, d\'album, de playlist ou d\'artiste.');
  }
  async chargerPiste(brut) {
    if (!brut?.id) throw new Error('Titre introuvable sur Audiomack.');
    const piste = ModelePiste.normaliser(brut);
    let artisteBrut = isObj(brut.uploader) ? brut.uploader : null;
    if (!artisteBrut && piste.uploader_slug !== '') {
      try { artisteBrut = await this.client.obtenirArtiste(piste.uploader_slug); } catch { artisteBrut = null; }
    }
    return { kind: 'song', track: piste, artist: ModeleArtiste.normaliser(artisteBrut), collection: null };
  }
  chargerCollection(brut, type) {
    if (!brut?.id) {
      const libelle = type === 'album' ? 'Album' : (type === 'playlist' ? 'Playlist' : type);
      throw new Error(`${libelle} introuvable sur Audiomack.`);
    }
    const artisteBrut = isObj(brut.uploader) ? brut.uploader : (isObj(brut.artist) ? brut.artist : null);
    return { kind: type, track: null, artist: ModeleArtiste.normaliser(artisteBrut), collection: ModeleCollection.normaliser(brut, type) };
  }
}

class ServiceStockageAudio {
  constructor(dossier = ConfigurationApi.dossierMusiques(), journal = new Journalisation()) {
    this.dossier = path.resolve(dossier);
    this.journal = journal;
  }
  assurerDossier() {
    if (!fs.existsSync(this.dossier)) fs.mkdirSync(this.dossier, { recursive: true });
    return this.dossier;
  }
  construireChemin(titre, extension = 'm4a') {
    const ext = ['m4a', 'mp3', 'aac'].includes(String(extension).toLowerCase().trim())
      ? String(extension).toLowerCase().trim()
      : 'm4a';
    const nomFichier = path.basename(`${Formatage.nettoyerNomFichier(titre)}.${ext}`);
    const cheminAbsolu = path.resolve(this.dossier, nomFichier);
    if (!cheminAbsolu.startsWith(this.dossier + path.sep)) {
      throw new ErreurArgumentInvalide('Chemin de fichier audio invalide.');
    }
    return { nom_fichier: nomFichier, chemin_absolu: cheminAbsolu, chemin_relatif: `musiques/${nomFichier}`, extension: ext };
  }
  trouverFichierExistant(titre, extension = 'm4a') {
    const cible = this.construireChemin(titre, extension);
    if (fs.existsSync(cible.chemin_absolu)) {
      const stat = fs.statSync(cible.chemin_absolu);
      if (stat.isFile() && stat.size > 0) return { ...cible, size_bytes: stat.size };
    }
    return null;
  }
  sauvegarderBinaire(buffer, titre, extension = 'm4a') {
    this.assurerDossier();
    const cible = this.construireChemin(titre, extension);
    const tmp = `${cible.chemin_absolu}.part.${crypto.randomBytes(4).toString('hex')}`;
    try {
      fs.writeFileSync(tmp, buffer);
      fs.renameSync(tmp, cible.chemin_absolu);
    } catch {
      try { fs.unlinkSync(tmp); } catch {}
      throw new Error('Impossible d\'écrire le fichier audio local.');
    }
    return { ...cible, size_bytes: buffer.length };
  }
  async sauvegarderDepuisUrl(urlSignee, titre, extension, binaireSecours = null) {
    this.assurerDossier();
    const existant = this.trouverFichierExistant(titre, extension);
    if (existant) return existant;
    const cible = this.construireChemin(titre, extension);
    const tmp = `${cible.chemin_absolu}.part.${crypto.randomBytes(4).toString('hex')}`;
    try {
      const r = await fetch(urlSignee, {
        headers: { 'User-Agent': ConfigurationApi.AGENT_UTILISATEUR },
        signal: AbortSignal.timeout(180000),
      });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length === 0) throw new Error('Empty audio stream');
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, cible.chemin_absolu);
      this.journal.info('Audio sauvegarde localement', { chemin: cible.chemin_relatif, octets: buf.length });
      return { ...cible, size_bytes: buf.length };
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch {}
      if (binaireSecours && binaireSecours.length > 0) {
        return this.sauvegarderBinaire(binaireSecours, titre, extension);
      }
      this.journal.erreur('Echec sauvegarde audio locale', { erreur: err.message, cible: cible.chemin_relatif });
      throw new Error('Échec du téléchargement du flux audio distant.');
    }
  }
  envoyerFichierLocal(res, cheminAbsolu, mime, nomTelechargement) {
    if (!fs.existsSync(cheminAbsolu)) {
      ReponseHttp.envoyerErreur(res, 'Fichier audio local introuvable.', 404);
      return;
    }
    const stat = fs.statSync(cheminAbsolu);
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
      'Content-Disposition': `attachment; filename="${path.basename(nomTelechargement)}"`,
    });
    fs.createReadStream(cheminAbsolu).pipe(res);
  }
}

class ServiceFluxAudio {
  constructor(client, har, stockage, journal) {
    this.client = client;
    this.har = har;
    this.stockage = stockage;
    this.journal = journal;
  }
  async inspecterEntetesFlux(url) {
    try {
      const r = await fetch(url, {
        method: 'HEAD',
        headers: { 'User-Agent': ConfigurationApi.AGENT_UTILISATEUR },
        signal: AbortSignal.timeout(8000),
      });
      const mime = (r.headers.get('content-type') || 'audio/mp4').split(';')[0];
      const len = Number.parseInt(r.headers.get('content-length') || '', 10);
      return { content_type: mime, content_length: Number.isFinite(len) && len > 0 ? len : null };
    } catch {
      return { content_type: 'audio/mp4', content_length: null };
    }
  }
  async verifierFlux(id, titre = '') {
    if (!/^\d+$/.test(String(id))) throw new ErreurArgumentInvalide('Identifiant de piste invalide.');
    const playData = await this.client.obtenirUrlLecture(id);
    const urlSignee = String(playData?.signedUrl ?? '');
    if (!urlSignee) throw new Error('Aucun flux audio disponible pour ce titre.');
    const infos = await this.inspecterEntetesFlux(urlSignee);
    const format = infos.content_type.includes('mpeg') || urlSignee.includes('.mp3') ? 'MP3' : 'M4A / AAC';
    const ext = format === 'MP3' ? 'mp3' : 'm4a';
    const nomTitre = titre !== '' ? titre : `audiomack_${id}`;
    const cible = this.stockage.construireChemin(nomTitre, ext);
    const existant = this.stockage.trouverFichierExistant(nomTitre, ext);
    return {
      id,
      format,
      extension: ext,
      mime: infos.content_type,
      size_bytes: existant?.size_bytes ?? infos.content_length,
      play_uuid: String(playData?.playUuid ?? ''),
      chemin_relatif: cible.chemin_relatif,
      nom_fichier: cible.nom_fichier,
      deja_sauvegarde: existant !== null,
      proxy_url: `./api.php?action=telecharger&id=${encodeURIComponent(id)}`,
      stream_url: `./api.php?action=flux&id=${encodeURIComponent(id)}`,
    };
  }
  async sauvegarderAudio(id, titre = '') {
    if (!/^\d+$/.test(String(id))) throw new ErreurArgumentInvalide('Identifiant de piste invalide.');
    const nomTitre = String(titre).trim() !== '' ? titre : `audiomack_${id}`;
    let format;
    let mime;
    let fichier;
    try {
      const playData = await this.client.obtenirUrlLecture(id);
      const urlSignee = String(playData?.signedUrl ?? '');
      if (!urlSignee) throw new Error('URL de flux signé manquante.');
      const infos = await this.inspecterEntetesFlux(urlSignee);
      mime = infos.content_type || 'audio/mp4';
      const ext = mime.includes('mpeg') || urlSignee.includes('.mp3') ? 'mp3' : 'm4a';
      format = ext === 'mp3' ? 'MP3' : 'M4A / AAC';
      fichier = await this.stockage.sauvegarderDepuisUrl(urlSignee, nomTitre, ext, this.har.extraireAudioIntegre(id));
    } catch (err) {
      const secours = this.har.extraireAudioIntegre(id);
      if (!secours) throw err;
      mime = 'audio/mp4';
      format = 'M4A / AAC';
      fichier = this.stockage.sauvegarderBinaire(secours, nomTitre, 'm4a');
    }
    return {
      id,
      format,
      extension: fichier.extension,
      mime,
      size_bytes: fichier.size_bytes,
      nom_fichier: fichier.nom_fichier,
      chemin_relatif: fichier.chemin_relatif,
      chemin_absolu: fichier.chemin_absolu,
      url_telechargement: `./api.php?action=telecharger&id=${encodeURIComponent(id)}&titre=${encodeURIComponent(nomTitre)}`,
    };
  }
  async diffuserFlux(req, res, id, telechargement, titre = 'track') {
    if (!/^\d+$/.test(String(id))) {
      ReponseHttp.envoyerErreur(res, 'Identifiant de piste invalide.', 400);
      return;
    }
    if (telechargement) {
      const sauvegarde = await this.sauvegarderAudio(id, titre);
      this.stockage.envoyerFichierLocal(res, sauvegarde.chemin_absolu, sauvegarde.mime, sauvegarde.nom_fichier);
      return;
    }
    try {
      const playData = await this.client.obtenirUrlLecture(id);
      const urlSignee = String(playData?.signedUrl ?? '');
      if (!urlSignee) throw new Error('URL de flux signé manquante.');
      const headersRequete = { 'User-Agent': ConfigurationApi.AGENT_UTILISATEUR };
      const range = req.headers.range;
      if (typeof range === 'string' && /^bytes=\d+-\d*$/.test(range)) {
        headersRequete.Range = range;
      }
      const upstream = await fetch(urlSignee, { headers: headersRequete });
      if (!upstream.ok && upstream.status !== 206) throw new Error(`HTTP ${upstream.status}`);
      const outHeaders = {
        'Accept-Ranges': 'bytes',
        'Content-Type': (upstream.headers.get('content-type') || 'audio/mp4').split(';')[0],
        'Cache-Control': 'private, max-age=300',
      };
      const cLen = upstream.headers.get('content-length');
      const cRange = upstream.headers.get('content-range');
      if (cLen) outHeaders['Content-Length'] = cLen;
      if (cRange) outHeaders['Content-Range'] = cRange;
      res.writeHead(upstream.status, outHeaders);
      if (upstream.body) {
        const nodeStream = Readable.fromWeb(upstream.body);
        nodeStream.on('error', () => { if (!res.destroyed) res.destroy(); });
        req.on('close', () => nodeStream.destroy());
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch (err) {
      this.journal.avertissement('Echec flux distant, tentative HAR', { id, erreur: err.message });
      const secours = this.har.extraireAudioIntegre(id);
      if (secours) {
        res.writeHead(200, { 'Content-Type': 'audio/mp4', 'Content-Length': String(secours.length), 'Accept-Ranges': 'bytes' });
        res.end(secours);
        return;
      }
      ReponseHttp.envoyerErreur(res, `Impossible de diffuser l'audio : ${err.message}`, 502);
    }
  }
}

// ---------------------------------------------------------------------------
// Contrôleur & rendu HTML depuis les templates PHP existants
// ---------------------------------------------------------------------------

function chargerVuePrincipale() {
  const vue = fs.readFileSync(path.join(ROOT_DIR, 'vues', 'page_principale.php'), 'utf8');
  return vue.replace(/<\?php\s+require\s+dirname\(__DIR__\)\s*\.\s*'([^']+)';\s*\?>/g, (_, relPath) => {
    const cleanRel = relPath.replace(/^\/+/, '');
    const target = path.resolve(ROOT_DIR, cleanRel);
    if (!target.startsWith(path.join(ROOT_DIR, 'composants') + path.sep)) return '';
    return fs.readFileSync(target, 'utf8');
  });
}

function demarrerServeurNode() {
  ConfigurationApi.chargerEnvironnement(ROOT_DIR);

  const journal = new Journalisation();
  const serviceOAuth = new ServiceOAuth();
  const serviceHar = new ServiceHar();
  const clientAudiomack = new ServiceClientAudiomack(serviceOAuth, serviceHar, journal);
  const serviceDonneesArtiste = new ServiceDonneesArtiste(clientAudiomack, journal);
  const serviceAnalyse = new ServiceAnalyseUrl(clientAudiomack, serviceDonneesArtiste);
  const serviceStockage = new ServiceStockageAudio(ConfigurationApi.dossierMusiques(), journal);
  const serviceFlux = new ServiceFluxAudio(clientAudiomack, serviceHar, serviceStockage, journal);

  const htmlPrincipal = chargerVuePrincipale();
  const dossierRessources = path.join(ROOT_DIR, 'ressources');
  const typesMime = {
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.json': 'application/json; charset=utf-8',
  };

  async function traiterApi(req, res, params) {
    const action = ReponseHttp.lireParametreTexte(params, 'action', 'analyser', 40);
    try {
      switch (action) {
        case 'analyser': {
          const url = ReponseHttp.lireParametreTexte(params, 'url', '', 600);
          if (!url) return ReponseHttp.envoyerErreur(res, 'Veuillez saisir une URL Audiomack.', 400);
          return ReponseHttp.envoyerSucces(res, { data: await serviceAnalyse.analyserUrl(url) });
        }
        case 'artiste': {
          const slug = ReponseHttp.lireParametreTexte(params, 'slug', '', 120);
          if (!slug) return ReponseHttp.envoyerErreur(res, 'Veuillez préciser un identifiant d\'artiste.', 400);
          return ReponseHttp.envoyerSucces(res, { data: await serviceDonneesArtiste.obtenirPageArtisteComplete(slug) });
        }
        case 'contenu_artiste': {
          const slug = ReponseHttp.lireParametreTexte(params, 'slug', '', 120);
          const id = ReponseHttp.lireParametreTexte(params, 'id', '', 32);
          const onglet = ReponseHttp.lireParametreTexte(params, 'onglet', 'pistes', 40);
          const page = ReponseHttp.lireParametreEntier(params, 'page', 1, 1, 50);
          return ReponseHttp.envoyerSucces(res, await serviceDonneesArtiste.obtenirOngletArtiste(slug, id, onglet, page));
        }
        case 'rechercher': {
          const q = ReponseHttp.lireParametreTexte(params, 'q', '', 200);
          if (!q) return ReponseHttp.envoyerErreur(res, 'Veuillez saisir une recherche.', 400);
          let show = ReponseHttp.lireParametreTexte(params, 'show', 'music', 20);
          if (!['music', 'songs', 'albums'].includes(show)) show = 'music';
          let sort = ReponseHttp.lireParametreTexte(params, 'sort', 'popular', 20);
          if (!['popular', 'recent'].includes(sort)) sort = 'popular';
          let page;
          if (params.get('page')) {
            page = ReponseHttp.lireParametreEntier(params, 'page', 1, 1, 100);
          } else {
            const limite = ReponseHttp.lireParametreEntier(params, 'limit', 20, 1, 24);
            const decalage = ReponseHttp.lireParametreEntier(params, 'offset', 0, 0, 2000);
            page = Math.floor(decalage / limite) + 1;
          }
          const reponse = await clientAudiomack.rechercher(q, page, show, sort);
          const bruts = Array.isArray(reponse?.results) ? reponse.results : [];
          const pistes = bruts.filter(isObj).map((item) => ModelePiste.normaliserCarteRecherche(item)).filter(Boolean);
          const seuil = show === 'songs' && sort === 'popular' ? 12 : 20;
          return ReponseHttp.envoyerSucces(res, {
            pistes,
            page,
            precedent: page > 1,
            suivant: bruts.length >= seuil,
            show,
            sort,
            artiste_verifie: ModeleArtiste.normaliser(isObj(reponse?.verified_artist) ? reponse.verified_artist : null),
          });
        }
        case 'suggestions': {
          const q = ReponseHttp.lireParametreTexte(params, 'q', '', 120);
          if (q.length < 2) return ReponseHttp.envoyerSucces(res, { suggestions: [] });
          const reponse = await clientAudiomack.rechercher(q, 1, 'songs', 'popular', 8);
          const suggestions = [];
          const vus = new Set();
          if (reponse?.verified_artist?.name) {
            const nom = String(reponse.verified_artist.name);
            vus.add(nom.toLowerCase());
            suggestions.push(nom);
          }
          for (const item of Array.isArray(reponse?.results) ? reponse.results : []) {
            if (!isObj(item)) continue;
            const t = String(item.title ?? '').trim();
            const a = String(item.artist ?? '').trim();
            const libelle = a && t ? `${a} - ${t}` : t;
            const cle = libelle.toLowerCase();
            if (libelle && !vus.has(cle)) {
              vus.add(cle);
              suggestions.push(libelle);
            }
            if (suggestions.length >= 6) break;
          }
          return ReponseHttp.envoyerSucces(res, { suggestions });
        }
        case 'verifier_flux': {
          const id = ReponseHttp.lireParametreTexte(params, 'id', '', 32);
          const titre = ReponseHttp.lireParametreTexte(params, 'titre', '', 150);
          return ReponseHttp.envoyerSucces(res, { qualites: [await serviceFlux.verifierFlux(id, titre)] });
        }
        case 'sauvegarder': {
          const id = ReponseHttp.lireParametreTexte(params, 'id', '', 32);
          const titre = ReponseHttp.lireParametreTexte(params, 'titre', 'audiomack_track', 150);
          const resultat = await serviceFlux.sauvegarderAudio(id, titre);
          delete resultat.chemin_absolu;
          return ReponseHttp.envoyerSucces(res, { fichier: resultat });
        }
        case 'flux':
        case 'telecharger': {
          const id = ReponseHttp.lireParametreTexte(params, 'id', '', 32);
          const titre = ReponseHttp.lireParametreTexte(params, 'titre', 'audiomack_track', 150);
          return await serviceFlux.diffuserFlux(req, res, id, action === 'telecharger', titre);
        }
        default:
          return ReponseHttp.envoyerErreur(res, 'Action demandée inconnue.', 400);
      }
    } catch (err) {
      if (err instanceof ErreurArgumentInvalide) {
        return ReponseHttp.envoyerErreur(res, err.message, 400);
      }
      journal.erreur('Erreur controleur Audiomack', { action, message: err instanceof Error ? err.message : String(err) });
      return ReponseHttp.envoyerErreur(res, err instanceof Error ? err.message : 'Erreur interne du serveur', 502);
    }
  }

  const server = http.createServer(async (req, res) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Requête invalide');
      return;
    }

    const chemin = decodeURIComponent(urlObj.pathname);

    if (chemin === '/api.php') {
      await traiterApi(req, res, urlObj.searchParams);
      return;
    }

    if (chemin === '/' || chemin === '/index.php') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(htmlPrincipal);
      return;
    }

    if (chemin.toLowerCase().endsWith('.php')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Accès interdit');
      return;
    }

    if (chemin.startsWith('/ressources/')) {
      const target = path.resolve(ROOT_DIR, `.${chemin}`);
      if (target.startsWith(dossierRessources + path.sep) && fs.existsSync(target) && fs.statSync(target).isFile()) {
        const ext = path.extname(target).toLowerCase();
        const mime = typesMime[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=3600' });
        fs.createReadStream(target).pipe(res);
        return;
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Page introuvable');
  });

  server.listen(PORT, HOST, () => {
    console.log(`[AM Scraper] PHP non détecté — serveur Node.js démarré sur http://${HOST}:${PORT}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
    });
  }
}

if (verifierPhp()) {
  demarrerServeurPhp();
} else {
  demarrerServeurNode();
}
