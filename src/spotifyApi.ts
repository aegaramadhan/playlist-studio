import type { CatalogSearchResult, PlaylistSummary, TrackItem } from "./types";

declare global {
  const Spicetify: any;
}

const FALLBACK_GQL_DEFS: Record<string, { name: string; operation: "query"; sha256Hash: string; value: null }> = {
  getAlbum: {
    name: "getAlbum",
    operation: "query",
    sha256Hash: "b9bfabef66ed756e5e13f68a942deb60bd4125ec1f1be8cc42769dc0259b4b10",
    value: null,
  },
  queryArtistOverview: {
    name: "queryArtistOverview",
    operation: "query",
    sha256Hash: "7f86ff63e38c24973a2842b672abe44c910c1973978dc8a4a0cb648edef34527",
    value: null,
  },
  searchTracks: {
    name: "searchTracks",
    operation: "query",
    sha256Hash: "59ee4a659c32e9ad894a71308207594a65ba67bb6b632b183abe97303a51fa55",
    value: null,
  },
  searchAlbums: {
    name: "searchAlbums",
    operation: "query",
    sha256Hash: "5e7d2724fbef31a25f714844bf1313ffc748ebd4bd199eaad50628a4f246a7ab",
    value: null,
  },
  searchArtists: {
    name: "searchArtists",
    operation: "query",
    sha256Hash: "270905851ba5c7faca81cfe053c2dbd8ceb4f156a0e0ef4b385af75ab69ffd13",
    value: null,
  },
  decorateContextTracks: {
    name: "decorateContextTracks",
    operation: "query",
    sha256Hash: "383de00240775c39a6afe0b1055dc562b2a3930894201f9762f3fc32a74971c7",
    value: null,
  },
};

function getPlatform() {
  return Spicetify?.Platform;
}

function getLocale(): string {
  return Spicetify?.Locale?.getLocale?.() || "en";
}

function getGqlDef(name: string) {
  return Spicetify?.GraphQL?.Definitions?.[name] ?? FALLBACK_GQL_DEFS[name];
}

async function gqlRequest<T = any>(name: string, variables: Record<string, any>): Promise<T> {
  const def = getGqlDef(name);
  if (!def) throw new Error(`Missing GraphQL definition: ${name}`);
  const res = await Spicetify.GraphQL.Request(def, variables);
  if (res?.errors?.length) {
    throw new Error(res.errors.map((e: any) => e.message).join("; "));
  }
  return res?.data as T;
}

function extractIdFromUri(uri: string): string {
  const parts = String(uri || "").split(":");
  return parts[parts.length - 1] || uri;
}

function parseReleaseYear(dateStr?: string): number | undefined {
  if (!dateStr) return undefined;
  const match = /^(\d{4})/.exec(dateStr);
  return match ? Number(match[1]) : undefined;
}

function mapPlatformTrack(item: any, sourceLabel: string): TrackItem | null {
  if (!item || !item.uri) return null;
  if (!String(item.uri).startsWith("spotify:track:")) return null;

  const artistsArr = Array.isArray(item.artists) ? item.artists : [];
  const images = item.album?.images;
  const albumImage =
    Array.isArray(images) && images.length > 0
      ? images[images.length - 1]?.url || images[0]?.url
      : item.album?.imageUrl || undefined;

  const releaseDate =
    item.album?.releaseDate?.isoString ||
    item.album?.date?.isoString ||
    item.album?.release_date ||
    undefined;

  const durationMs =
    typeof item.duration?.milliseconds === "number"
      ? item.duration.milliseconds
      : typeof item.duration === "number"
      ? item.duration
      : typeof item.duration_ms === "number"
      ? item.duration_ms
      : 0;

  return {
    uri: item.uri,
    id: extractIdFromUri(item.uri),
    name: item.name || "Unknown Track",
    artists: artistsArr.map((a: any) => a?.name || "Unknown").filter(Boolean),
    artistUris: artistsArr.map((a: any) => a?.uri).filter(Boolean),
    album: item.album?.name || "",
    albumUri: item.album?.uri || "",
    albumImage,
    durationMs,
    releaseDate,
    releaseYear: parseReleaseYear(releaseDate),
    addedAt: item.addedAt || undefined,
    explicit: Boolean(item.isExplicit ?? item.explicit),
    sourceLabel,
  };
}

function mapGqlTrack(
  track: any,
  sourceLabel: string,
  albumFallback?: { uri?: string; name?: string; image?: string; releaseDate?: string }
): TrackItem | null {
  if (!track?.uri || !String(track.uri).startsWith("spotify:track:")) return null;

  const artistItems = track.artists?.items || [];
  const coverSources = track.albumOfTrack?.coverArt?.sources || [];
  const albumImage = coverSources[0]?.url || albumFallback?.image;
  const releaseDate =
    track.albumOfTrack?.date?.isoString || albumFallback?.releaseDate || undefined;

  const durationMs =
    typeof track.duration?.totalMilliseconds === "number"
      ? track.duration.totalMilliseconds
      : typeof track.duration?.milliseconds === "number"
      ? track.duration.milliseconds
      : 0;

  const rating = track.contentRating?.label;

  return {
    uri: track.uri,
    id: extractIdFromUri(track.uri),
    name: track.name || "Unknown Track",
    artists: artistItems.map((a: any) => a?.profile?.name || a?.name || "Unknown"),
    artistUris: artistItems.map((a: any) => a?.uri).filter(Boolean),
    album: track.albumOfTrack?.name || albumFallback?.name || "",
    albumUri: track.albumOfTrack?.uri || albumFallback?.uri || "",
    albumImage,
    durationMs,
    releaseDate,
    releaseYear: parseReleaseYear(releaseDate),
    explicit: rating === "EXPLICIT" || Boolean(track.isExplicit),
    sourceLabel,
  };
}

export async function getLibraryPlaylists(): Promise<PlaylistSummary[]> {
  const platform = getPlatform();
  const rootlist = await platform.RootlistAPI.getContents({ flatten: true });
  let currentUsername = "";
  try {
    const user = await platform.UserAPI.getUser();
    currentUsername = user?.username || "";
  } catch {
    // ignore if unavailable
  }

  const flattenItems = (items: any[]): any[] => {
    const out: any[] = [];
    for (const item of items || []) {
      if (!item) continue;
      if (item.type === "playlist") out.push(item);
      if (Array.isArray(item.items)) out.push(...flattenItems(item.items));
    }
    return out;
  };

  const playlists = flattenItems(rootlist?.items || []);
  const seen = new Set<string>();
  const results: PlaylistSummary[] = [];

  for (const p of playlists) {
    if (!p.uri || seen.has(p.uri)) continue;
    seen.add(p.uri);
    const ownerUsername = p.owner?.username || "";
    const ownerName = p.owner?.displayName || ownerUsername || "Spotify";
    results.push({
      uri: p.uri,
      name: p.name || "Untitled Playlist",
      owner: ownerName,
      total: p.totalLength ?? p.items?.length ?? 0,
      image: p.images?.[0]?.url,
      isOwned: Boolean(currentUsername && ownerUsername === currentUsername) || Boolean(p.isOwnedBySelf),
    });
  }

  return results;
}

export async function getLikedSongs(maxLimit = 2000): Promise<TrackItem[]> {
  const platform = getPlatform();
  const pageSize = Math.min(500, maxLimit);
  const all: TrackItem[] = [];
  let offset = 0;

  while (all.length < maxLimit) {
    const res = await platform.LibraryAPI.getTracks({
      limit: Math.min(pageSize, maxLimit - all.length),
      offset,
    });
    const items = res?.items || [];
    for (const item of items) {
      const mapped = mapPlatformTrack(item, "Liked Songs");
      if (mapped) all.push(mapped);
    }
    if (items.length < pageSize || (typeof res?.totalLength === "number" && offset + items.length >= res.totalLength)) {
      break;
    }
    offset += items.length;
  }

  return all;
}

export async function getPlaylistTracks(uri: string, playlistName?: string): Promise<TrackItem[]> {
  if (!uri) throw new Error("Playlist is not selected");
  const platform = getPlatform();
  const label = playlistName || "Playlist";
  const all: TrackItem[] = [];
  let offset = 0;
  const pageSize = 200;

  while (true) {
    const res = await platform.PlaylistAPI.getPlaylist(uri, {}, { limit: pageSize, offset });
    const items = res?.contents?.items || [];
    const total = res?.contents?.totalLength ?? items.length;
    const resolvedName = res?.metadata?.name || label;

    for (const item of items) {
      const mapped = mapPlatformTrack(item, resolvedName);
      if (mapped) all.push(mapped);
    }

    if (items.length === 0 || offset + items.length >= total) break;
    offset += items.length;
  }

  return all;
}

export async function getAlbumTracks(uri: string, albumName?: string): Promise<TrackItem[]> {
  if (!uri) throw new Error("Album is not selected");
  const data = await gqlRequest("getAlbum", {
    uri,
    locale: getLocale(),
    offset: 0,
    limit: 300,
  });

  const album = data?.albumUnion;
  if (!album || album.__typename === "NotFound") {
    throw new Error("Album not found");
  }

  const image = album.coverArt?.sources?.[0]?.url;
  const releaseDate = album.date?.isoString;
  const fallback = {
    uri: album.uri || uri,
    name: album.name || albumName || "Album",
    image,
    releaseDate,
  };

  const items = album.tracksV2?.items || album.tracks?.items || [];
  const tracks: TrackItem[] = [];
  for (const row of items) {
    const t = row?.track || row;
    const mapped = mapGqlTrack(t, fallback.name, fallback);
    if (mapped) tracks.push(mapped);
  }
  return tracks;
}

export async function getArtistTracks(
  uri: string,
  mode: "top" | "latest" | "albums"
): Promise<TrackItem[]> {
  if (!uri) throw new Error("Artist is not selected");
  const data = await gqlRequest("queryArtistOverview", {
    uri,
    locale: getLocale(),
  });

  const artist = data?.artistUnion;
  if (!artist || artist.__typename === "NotFound") {
    throw new Error("Artist not found");
  }

  const artistName = artist.profile?.name || "Artist";
  const discography = artist.discography || {};

  if (mode === "top") {
    const topItems = discography.topTracks?.items || [];
    const tracks: TrackItem[] = [];
    for (const row of topItems) {
      const mapped = mapGqlTrack(row?.track, `${artistName} (Top)`);
      if (mapped) tracks.push(mapped);
    }
    return tracks;
  }

  if (mode === "latest") {
    const latestUri = discography.latest?.uri;
    if (!latestUri) return [];
    return getAlbumTracks(latestUri, discography.latest?.name);
  }

  // mode === "albums" (up to 5 most recent albums to avoid throttling)
  const albumReleases: any[] = [];
  for (const group of discography.albums?.items || []) {
    for (const rel of group?.releases?.items || []) {
      if (rel?.uri) albumReleases.push(rel);
    }
  }
  const selected = albumReleases.slice(0, 5);
  const all: TrackItem[] = [];
  for (const rel of selected) {
    try {
      const albumTracks = await getAlbumTracks(rel.uri, rel.name);
      all.push(...albumTracks);
    } catch {
      // skip failing single album
    }
  }
  return all;
}

export async function searchCatalog(
  query: string,
  kind: "track" | "album" | "artist",
  limit = 20
): Promise<CatalogSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (kind === "track") {
    const data = await gqlRequest("searchTracks", {
      searchTerm: trimmed,
      offset: 0,
      limit,
      numberOfTopResults: 20,
      includeAudiobooks: false,
      includeAuthors: false,
      includeEpisodeContentRatingsV2: false,
      includePreReleases: false,
    });
    const items = data?.searchV2?.tracksV2?.items || [];
    return items
      .map((row: any) => row?.item?.data)
      .filter((t: any) => t?.__typename === "Track" && t?.uri)
      .map((t: any) => ({
        uri: t.uri,
        name: t.name,
        subtitle: (t.artists?.items || []).map((a: any) => a?.profile?.name).filter(Boolean).join(", "),
        image: t.albumOfTrack?.coverArt?.sources?.[0]?.url,
      }));
  }

  if (kind === "album") {
    const data = await gqlRequest("searchAlbums", {
      searchTerm: trimmed,
      offset: 0,
      limit,
      numberOfTopResults: 20,
      includeAudiobooks: false,
      includeAuthors: false,
      includeEpisodeContentRatingsV2: false,
      includePreReleases: false,
    });
    const items = data?.searchV2?.albumsV2?.items || [];
    return items
      .map((row: any) => (row?.__typename === "PreReleaseResponseWrapper" ? row.data?.preReleaseContent : row?.data))
      .filter((a: any) => a?.uri)
      .map((a: any) => ({
        uri: a.uri,
        name: a.name,
        subtitle: (a.artists?.items || []).map((ar: any) => ar?.profile?.name || ar?.data?.profile?.name).filter(Boolean).join(", "),
        image: a.coverArt?.sources?.[0]?.url,
      }));
  }

  const data = await gqlRequest("searchArtists", {
    searchTerm: trimmed,
    offset: 0,
    limit,
    numberOfTopResults: 20,
    includeAudiobooks: false,
    includeAuthors: true,
    includeEpisodeContentRatingsV2: false,
    includePreReleases: false,
  });
  const items = data?.searchV2?.artists?.items || [];
  return items
    .map((row: any) => row?.data)
    .filter((a: any) => a?.uri)
    .map((a: any) => ({
      uri: a.uri,
      name: a.profile?.name || "Unknown Artist",
      subtitle: "Artist",
      image: a.visuals?.avatarImage?.sources?.[0]?.url,
    }));
}

export async function searchTracksAsItems(query: string, limit = 25): Promise<TrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed) throw new Error("Search keyword is empty");
  const data = await gqlRequest("searchTracks", {
    searchTerm: trimmed,
    offset: 0,
    limit,
    numberOfTopResults: 20,
    includeAudiobooks: false,
    includeAuthors: false,
    includeEpisodeContentRatingsV2: false,
    includePreReleases: false,
  });

  const items = data?.searchV2?.tracksV2?.items || [];
  const tracks: TrackItem[] = [];
  for (const row of items) {
    const t = row?.item?.data;
    if (t?.__typename === "Track") {
      const mapped = mapGqlTrack(t, `Search: ${trimmed}`);
      if (mapped) tracks.push(mapped);
    }
  }
  return tracks;
}

export async function getQueueTracks(includeCurrent: boolean): Promise<TrackItem[]> {
  const platform = getPlatform();
  const tracks: TrackItem[] = [];

  // Prefer PlayerAPI._queue._queueState or Player.data
  const queueState = platform?.PlayerAPI?._queue?._queueState;
  const currentItem = queueState?.current ?? Spicetify?.Player?.data?.item;
  const nextUp = queueState?.nextUp ?? queueState?.queued ?? Spicetify?.Player?.data?.nextItems ?? [];

  if (includeCurrent && currentItem) {
    const mapped = mapPlatformTrack(currentItem, "Queue (Current)");
    if (mapped) tracks.push(mapped);
  }

  for (const item of nextUp) {
    const raw = item?.track || item?.contextTrack || item;
    const mapped = mapPlatformTrack(raw, "Queue");
    if (mapped) tracks.push(mapped);
  }

  return tracks;
}

export async function getRecentlyPlayedTracks(limit = 50): Promise<TrackItem[]> {
  const platform = getPlatform();
  const safeLimit = Math.max(1, Math.min(50, limit));

  try {
    const res = await platform.RequestBuilder.build()
      .withHost("https://api.spotify.com/v1")
      .withPath("/me/player/recently-played")
      .withEndpointIdentifier("/me/player/recently-played")
      .withQueryParameters({ limit: String(safeLimit) })
      .send();

    const items = res?.body?.items || [];
    const tracks: TrackItem[] = [];
    for (const row of items) {
      const t = row?.track;
      if (!t?.uri || !String(t.uri).startsWith("spotify:track:")) continue;
      tracks.push({
        uri: t.uri,
        id: t.id || extractIdFromUri(t.uri),
        name: t.name || "Unknown Track",
        artists: (t.artists || []).map((a: any) => a.name).filter(Boolean),
        artistUris: (t.artists || []).map((a: any) => a.uri).filter(Boolean),
        album: t.album?.name || "",
        albumUri: t.album?.uri || "",
        albumImage: t.album?.images?.[t.album.images.length - 1]?.url || t.album?.images?.[0]?.url,
        durationMs: t.duration_ms ?? 0,
        releaseDate: t.album?.release_date,
        releaseYear: parseReleaseYear(t.album?.release_date),
        addedAt: row.played_at,
        explicit: Boolean(t.explicit),
        sourceLabel: "Recently Played",
      });
    }
    return tracks;
  } catch (err: any) {
    throw new Error(err?.message || "Could not load recently played tracks");
  }
}

export async function createPlaylistWithTracks(name: string, uris: string[]): Promise<string> {
  const platform = getPlatform();
  const playlistUri = await platform.RootlistAPI.createPlaylist(name, { after: "end" });
  for (let i = 0; i < uris.length; i += 100) {
    const chunk = uris.slice(i, i + 100);
    if (chunk.length > 0) {
      await platform.PlaylistAPI.add(playlistUri, chunk, { after: "end" });
    }
  }
  return playlistUri;
}

type ExistingPlaylistEntry = {
  uri: string;
  uid?: string;
};

async function getExistingPlaylistEntries(playlistUri: string): Promise<ExistingPlaylistEntry[]> {
  const platform = getPlatform();
  const entries: ExistingPlaylistEntry[] = [];
  const pageSize = 200;
  let offset = 0;

  try {
    while (true) {
      const res = await platform.PlaylistAPI.getPlaylist(playlistUri, {}, { limit: pageSize, offset });
      const items = res?.contents?.items || [];
      const total = res?.contents?.totalLength ?? items.length;
      for (const item of items) {
        if (item?.uri) {
          entries.push({ uri: item.uri, uid: item.uid });
        }
      }
      if (items.length === 0 || offset + items.length >= total) break;
      offset += items.length;
    }
    return entries;
  } catch {
    const existingRes = await platform.PlaylistAPI.getContents(playlistUri, { limit: 5000, offset: 0 });
    return (existingRes?.items || [])
      .filter((item: any) => Boolean(item?.uri))
      .map((item: any) => ({ uri: item.uri, uid: item.uid }));
  }
}

function planPlaylistWrite(
  existingEntries: ExistingPlaylistEntry[],
  uris: string[],
  mode: "append" | "replace",
  skipDuplicates: boolean
): { toAdd: string[]; skippedCount: number } {
  if (mode === "replace" || !skipDuplicates) {
    return { toAdd: uris, skippedCount: 0 };
  }
  const existingSet = new Set(existingEntries.map((item) => item.uri));
  const toAdd = uris.filter((uri) => !existingSet.has(uri));
  return {
    toAdd,
    skippedCount: uris.length - toAdd.length,
  };
}

export async function previewPlaylistUpdate(
  playlistUri: string,
  uris: string[],
  mode: "append" | "replace",
  skipDuplicates: boolean
): Promise<{ existingCount: number; toAddCount: number; skippedCount: number }> {
  const existingEntries = await getExistingPlaylistEntries(playlistUri);
  const { toAdd, skippedCount } = planPlaylistWrite(existingEntries, uris, mode, skipDuplicates);
  return {
    existingCount: existingEntries.length,
    toAddCount: toAdd.length,
    skippedCount,
  };
}

export async function updateExistingPlaylist(
  playlistUri: string,
  uris: string[],
  mode: "append" | "replace",
  skipDuplicates: boolean
): Promise<{ added: number; skipped: number }> {
  const platform = getPlatform();
  const existingEntries = await getExistingPlaylistEntries(playlistUri);

  if (mode === "replace" && existingEntries.length > 0) {
    for (let i = 0; i < existingEntries.length; i += 100) {
      const chunk = existingEntries.slice(i, i + 100).map((item) => ({
        uri: item.uri,
        uid: item.uid,
      }));
      await platform.PlaylistAPI.remove(playlistUri, chunk);
    }
  }

  const { toAdd, skippedCount } = planPlaylistWrite(existingEntries, uris, mode, skipDuplicates);

  for (let i = 0; i < toAdd.length; i += 100) {
    const chunk = toAdd.slice(i, i + 100);
    if (chunk.length > 0) {
      await platform.PlaylistAPI.add(playlistUri, chunk, { after: "end" });
    }
  }

  return { added: toAdd.length, skipped: skippedCount };
}

export async function playTrackList(uris: string[], startUri?: string): Promise<void> {
  if (uris.length === 0) return;
  const platform = getPlatform();
  await platform.PlayerAPI.play(
    {
      uri: "",
      pages: [{ items: uris.map((uri) => ({ uri })) }],
    },
    {},
    {
      skipTo: startUri ? { uri: startUri } : undefined,
    }
  );
}

export async function addTracksToQueue(uris: string[]): Promise<void> {
  if (uris.length === 0) return;
  const platform = getPlatform();
  const batch = uris.slice(0, 100).map((uri) => ({ uri }));
  await platform.PlayerAPI.addToQueue(batch);
}

export function parseSpotifyUri(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  try {
    if (trimmed.startsWith("spotify:")) return trimmed;
    const parsed = Spicetify?.URI?.fromString?.(trimmed);
    return parsed ? parsed.toURI() : null;
  } catch {
    return null;
  }
}

export async function resolveEntitySummary(
  uri: string
): Promise<{ name: string; image?: string }> {
  const platform = getPlatform();
  try {
    if (uri.startsWith("spotify:playlist:")) {
      const meta = await platform.PlaylistAPI.getMetadata(uri, {});
      return {
        name: meta?.name || "Playlist",
        image: meta?.images?.[0]?.url,
      };
    }
    if (uri.startsWith("spotify:album:")) {
      const data = await gqlRequest("getAlbum", {
        uri,
        locale: getLocale(),
        offset: 0,
        limit: 1,
      });
      return {
        name: data?.albumUnion?.name || "Album",
        image: data?.albumUnion?.coverArt?.sources?.[0]?.url,
      };
    }
    if (uri.startsWith("spotify:artist:")) {
      const data = await gqlRequest("queryArtistOverview", {
        uri,
        locale: getLocale(),
      });
      return {
        name: data?.artistUnion?.profile?.name || "Artist",
        image: data?.artistUnion?.visuals?.avatarImage?.sources?.[0]?.url,
      };
    }
  } catch {
    // fallback to URI tail
  }
  return { name: extractIdFromUri(uri) };
}

export async function getTrackSummariesByUris(
  uris: string[]
): Promise<{ uri: string; name: string; subtitle?: string; image?: string }[]> {
  const trackUris = uris.filter((u) => u.startsWith("spotify:track:"));
  if (trackUris.length === 0) return [];

  const platform = getPlatform();
  const results = new Map<string, { uri: string; name: string; subtitle?: string; image?: string }>();

  for (let i = 0; i < trackUris.length; i += 50) {
    const chunk = trackUris.slice(i, i + 50);

    // 1. Primary: Spotify's native GraphQL decorateContextTracks
    try {
      const data = await gqlRequest("decorateContextTracks", { uris: chunk });
      for (const t of data?.tracks || []) {
        if (t?.__typename !== "Track" || !t?.uri) continue;
        const sources = t.albumOfTrack?.coverArt?.sources || [];
        results.set(t.uri, {
          uri: t.uri,
          name: t.name || extractIdFromUri(t.uri),
          subtitle: (t.artists?.items || [])
            .map((a: any) => a?.profile?.name || a?.name)
            .filter(Boolean)
            .join(", "),
          image: sources[0]?.url || sources[sources.length - 1]?.url,
        });
      }
    } catch {
      // fall through to Web API fallback
    }

    // 2. Fallback for any unresolved tracks
    const missing = chunk.filter((u) => !results.has(u));
    if (missing.length > 0) {
      const ids = missing.map(extractIdFromUri).join(",");
      try {
        const res = await platform.RequestBuilder.build()
          .withHost("https://api.spotify.com/v1")
          .withPath("/tracks")
          .withEndpointIdentifier("/tracks")
          .withQueryParameters({ ids })
          .send();
        for (const t of res?.body?.tracks || []) {
          if (!t?.uri) continue;
          results.set(t.uri, {
            uri: t.uri,
            name: t.name || extractIdFromUri(t.uri),
            subtitle: (t.artists || []).map((a: any) => a.name).filter(Boolean).join(", "),
            image: t.album?.images?.[t.album.images.length - 1]?.url || t.album?.images?.[0]?.url,
          });
        }
      } catch {
        // leave unresolved tracks for placeholder below
      }
    }
  }

  return trackUris.map(
    (uri) =>
      results.get(uri) || {
        uri,
        name: extractIdFromUri(uri),
      }
  );
}

export async function getTracksByUris(uris: string[]): Promise<TrackItem[]> {
  const trackUris = uris.filter((u) => u.startsWith("spotify:track:"));
  if (trackUris.length === 0) return [];

  const platform = getPlatform();
  const trackMap = new Map<string, TrackItem>();

  for (let i = 0; i < trackUris.length; i += 50) {
    const chunk = trackUris.slice(i, i + 50);

    try {
      const data = await gqlRequest("decorateContextTracks", { uris: chunk });
      for (const t of data?.tracks || []) {
        if (t?.__typename !== "Track" || !t?.uri) continue;
        const mapped = mapGqlTrack(t, "Selected Tracks");
        if (mapped) trackMap.set(t.uri, mapped);
      }
    } catch {
      // fall through to Web API fallback
    }

    const missing = chunk.filter((u) => !trackMap.has(u));
    if (missing.length > 0) {
      const ids = missing.map(extractIdFromUri).join(",");
      try {
        const res = await platform.RequestBuilder.build()
          .withHost("https://api.spotify.com/v1")
          .withPath("/tracks")
          .withEndpointIdentifier("/tracks")
          .withQueryParameters({ ids })
          .send();
        for (const t of res?.body?.tracks || []) {
          if (!t?.uri) continue;
          trackMap.set(t.uri, {
            uri: t.uri,
            id: t.id || extractIdFromUri(t.uri),
            name: t.name || "Unknown Track",
            artists: (t.artists || []).map((a: any) => a.name).filter(Boolean),
            artistUris: (t.artists || []).map((a: any) => a.uri).filter(Boolean),
            album: t.album?.name || "",
            albumUri: t.album?.uri || "",
            albumImage: t.album?.images?.[t.album.images.length - 1]?.url || t.album?.images?.[0]?.url,
            durationMs: t.duration_ms ?? 0,
            releaseDate: t.album?.release_date,
            releaseYear: parseReleaseYear(t.album?.release_date),
            explicit: Boolean(t.explicit),
            sourceLabel: "Selected Tracks",
          });
        }
      } catch {
        // ignore if primary GraphQL already succeeded for others
      }
    }
  }

  return trackUris.map((u) => trackMap.get(u)).filter((t): t is TrackItem => Boolean(t));
}
