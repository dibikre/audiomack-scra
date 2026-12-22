<?php

declare(strict_types=1);

/**
 * Service de validation d'URL Audiomack et de résolution complète des ressources.
 */
final class ServiceAnalyseUrl
{
    private ServiceClientAudiomack $client;
    private ServiceDonneesArtiste $donneesArtiste;

    public function __construct(ServiceClientAudiomack $client, ServiceDonneesArtiste $donneesArtiste)
    {
        $this->client = $client;
        $this->donneesArtiste = $donneesArtiste;
    }

    public function analyserUrl(string $urlBrute): array
    {
        $cible = $this->parserCible($urlBrute);

        return match ($cible['genre']) {
            'song' => $this->chargerPiste(
                $this->client->obtenirPisteParSlug($cible['artiste'], $cible['slug'])
            ),
            'song_id' => $this->chargerPiste(
                $this->client->obtenirPisteParId($cible['id'])
            ),
            'album' => $this->chargerCollection(
                $this->client->obtenirAlbum($cible['artiste'], $cible['slug']),
                'album'
            ),
            'playlist' => $this->chargerCollection(
                $this->client->obtenirPlaylist($cible['artiste'], $cible['slug']),
                'playlist'
            ),
            'artist' => $this->donneesArtiste->obtenirPageArtisteComplete($cible['artiste']),
        };
    }

    private function parserCible(string $entree): array
    {
        $propre = trim($entree);
        if (ctype_digit($propre)) {
            return ['genre' => 'song_id', 'id' => $propre];
        }

        if (!preg_match('#^https?://#i', $propre)) {
            $propre = 'https://' . $propre;
        }

        $parties = parse_url($propre);
        $hote = strtolower((string) ($parties['host'] ?? ''));
        if (!in_array($hote, ['audiomack.com', 'www.audiomack.com', 'm.audiomack.com'], true)) {
            throw new InvalidArgumentException('Veuillez saisir une URL Audiomack valide (audiomack.com).');
        }

        $chemin = trim((string) ($parties['path'] ?? ''), '/');
        $segments = $chemin !== '' ? array_values(array_filter(explode('/', $chemin))) : [];

        if (count($segments) >= 3 && in_array($segments[1], ['song', 'album', 'playlist'], true)) {
            return [
                'genre' => $segments[1],
                'artiste' => $segments[0],
                'slug' => $segments[2],
            ];
        }

        if (count($segments) === 1 && preg_match('/^[a-zA-Z0-9._-]+$/', $segments[0])) {
            return [
                'genre' => 'artist',
                'artiste' => $segments[0],
            ];
        }

        throw new InvalidArgumentException('Format d\'URL Audiomack non pris en charge. Essayez un lien de titre, d\'album, de playlist ou d\'artiste.');
    }

    private function chargerPiste(array $brut): array
    {
        if (empty($brut['id'])) {
            throw new RuntimeException('Titre introuvable sur Audiomack.');
        }

        $piste = ModelePiste::normaliser($brut);
        $artisteBrut = is_array($brut['uploader'] ?? null) ? $brut['uploader'] : null;

        if ($artisteBrut === null && $piste['uploader_slug'] !== '') {
            try {
                $artisteBrut = $this->client->obtenirArtiste($piste['uploader_slug']);
            } catch (Throwable) {
                $artisteBrut = null;
            }
        }

        return [
            'kind' => 'song',
            'track' => $piste,
            'artist' => ModeleArtiste::normaliser($artisteBrut),
            'collection' => null,
        ];
    }

    private function chargerCollection(array $brut, string $type): array
    {
        if (empty($brut['id'])) {
            $libelle = match ($type) {
                'album' => 'Album',
                'playlist' => 'Playlist',
                default => ucfirst($type),
            };
            throw new RuntimeException($libelle . ' introuvable sur Audiomack.');
        }

        $collection = ModeleCollection::normaliser($brut, $type);
        $artisteBrut = is_array($brut['uploader'] ?? null)
            ? $brut['uploader']
            : (is_array($brut['artist'] ?? null) ? $brut['artist'] : null);

        return [
            'kind' => $type,
            'track' => null,
            'artist' => ModeleArtiste::normaliser($artisteBrut),
            'collection' => $collection,
        ];
    }
}
