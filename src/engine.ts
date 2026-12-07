import {
  getAlbumTracks,
  getArtistTracks,
  getLikedSongs,
  getPlaylistTracks,
  getQueueTracks,
  getRecentlyPlayedTracks,
  getTracksByUris,
  searchTracksAsItems,
} from "./spotifyApi";
import type {
  AddedDateFilterData,
  MetadataFilterData,
  NodeExecutionMeta,
  StudioEdge,
  StudioNode,
  TrackItem,
} from "./types";

export type ExecutionResult = {
  tracks: TrackItem[];
  nodeMeta: Record<string, NodeExecutionMeta>;
  nodeTracks: Record<string, TrackItem[]>;
};

function seededRng(seedText: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smartTrackKey(track: TrackItem): string {
  const normName = track.name
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const primaryArtist = (track.artists[0] || "").toLowerCase().trim();
  return `${normName}::${primaryArtist}`;
}

function applyMetadataFilter(tracks: TrackItem[], cfg: MetadataFilterData): TrackItem[] {
  const titleNeedle = cfg.titleQuery.trim().toLowerCase();
  const artistNeedle = cfg.artistQuery.trim().toLowerCase();
  const albumNeedle = cfg.albumQuery.trim().toLowerCase();
  const minDurMs = cfg.minDurationSec !== "" ? Number(cfg.minDurationSec) * 1000 : null;
  const maxDurMs = cfg.maxDurationSec !== "" ? Number(cfg.maxDurationSec) * 1000 : null;
  const minYear = cfg.minYear !== "" ? Number(cfg.minYear) : null;
  const maxYear = cfg.maxYear !== "" ? Number(cfg.maxYear) : null;

  return tracks.filter((t) => {
    if (titleNeedle) {
      const match = t.name.toLowerCase().includes(titleNeedle);
      if (cfg.titleMode === "include" && !match) return false;
      if (cfg.titleMode === "exclude" && match) return false;
    }

    if (artistNeedle) {
      const joined = t.artists.join(", ").toLowerCase();
      const match = joined.includes(artistNeedle);
      if (cfg.artistMode === "include" && !match) return false;
      if (cfg.artistMode === "exclude" && match) return false;
    }

    if (albumNeedle) {
      const match = t.album.toLowerCase().includes(albumNeedle);
      if (cfg.albumMode === "include" && !match) return false;
      if (cfg.albumMode === "exclude" && match) return false;
    }

    if (minDurMs !== null && !Number.isNaN(minDurMs) && t.durationMs < minDurMs) return false;
    if (maxDurMs !== null && !Number.isNaN(maxDurMs) && t.durationMs > maxDurMs) return false;

    if (minYear !== null && !Number.isNaN(minYear)) {
      if (t.releaseYear === undefined || t.releaseYear < minYear) return false;
    }
    if (maxYear !== null && !Number.isNaN(maxYear)) {
      if (t.releaseYear === undefined || t.releaseYear > maxYear) return false;
    }

    if (cfg.explicitMode === "explicitOnly" && !t.explicit) return false;
    if (cfg.explicitMode === "cleanOnly" && t.explicit) return false;

    return true;
  });
}

function applyAddedDateFilter(tracks: TrackItem[], cfg: AddedDateFilterData): TrackItem[] {
  const now = Date.now();
  let startMs: number | null = null;
  let endMs: number | null = null;

  if (cfg.mode === "lastDays") {
    const days = Math.max(1, Number(cfg.lastDays) || 30);
    startMs = now - days * 24 * 60 * 60 * 1000;
  } else {
    if (cfg.startDate) startMs = new Date(`${cfg.startDate}T00:00:00`).getTime();
    if (cfg.endDate) endMs = new Date(`${cfg.endDate}T23:59:59`).getTime();
  }

  return tracks.filter((t) => {
    if (!t.addedAt) return false;
    const ms = new Date(t.addedAt).getTime();
    if (Number.isNaN(ms)) return false;
    if (startMs !== null && ms < startMs) return false;
    if (endMs !== null && ms > endMs) return false;
    return true;
  });
}

function topologicalSort(nodes: StudioNode[], edges: StudioEdge[]): StudioNode[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const nodeMap = new Map<string, StudioNode>();

  for (const n of nodes) {
    nodeMap.set(n.id, n);
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const sorted: StudioNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    sorted.push(nodeMap.get(id)!);
    for (const nextId of adj.get(id) || []) {
      const nextDeg = (inDegree.get(nextId) || 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) queue.push(nextId);
    }
  }

  if (sorted.length !== nodes.length) {
    throw new Error("CYCLE_DETECTED");
  }

  return sorted;
}

export async function executeWorkflow(
  nodes: StudioNode[],
  edges: StudioEdge[],
  onProgress?: (nodeId: string, meta: NodeExecutionMeta) => void
): Promise<ExecutionResult> {
  if (nodes.length === 0) {
    throw new Error("NO_NODES");
  }

  const order = topologicalSort(nodes, edges);
  const outputs = new Map<string, TrackItem[]>();
  const nodeMeta: Record<string, NodeExecutionMeta> = {};

  const setMeta = (id: string, meta: NodeExecutionMeta) => {
    nodeMeta[id] = meta;
    onProgress?.(id, meta);
  };

  for (const node of order) {
    setMeta(node.id, { status: "running", count: 0 });
    const incomingEdges = edges.filter((e) => e.target === node.id);
    const getSingleInput = (): TrackItem[] => {
      const merged: TrackItem[] = [];
      for (const e of incomingEdges) {
        merged.push(...(outputs.get(e.source) || []));
      }
      return merged;
    };

    try {
      let result: TrackItem[] = [];

      switch (node.type) {
        case "likedSongs": {
          const d = node.data as StudioNode<"likedSongs">["data"];
          result = await getLikedSongs(d.limit || 500);
          break;
        }
        case "playlist": {
          const d = node.data as StudioNode<"playlist">["data"];
          result = await getPlaylistTracks(d.playlistUri, d.playlistName);
          break;
        }
        case "album": {
          const d = node.data as StudioNode<"album">["data"];
          result = await getAlbumTracks(d.albumUri, d.albumName);
          break;
        }
        case "artist": {
          const d = node.data as StudioNode<"artist">["data"];
          result = await getArtistTracks(d.artistUri, d.mode || "top");
          break;
        }
        case "search": {
          const d = node.data as StudioNode<"search">["data"];
          result = await searchTracksAsItems(d.query, d.limit || 25);
          break;
        }
        case "selectedTracks": {
          const d = node.data as StudioNode<"selectedTracks">["data"];
          result = await getTracksByUris((d.tracks || []).map((tr) => tr.uri));
          break;
        }
        case "queue": {
          const d = node.data as StudioNode<"queue">["data"];
          result = await getQueueTracks(Boolean(d.includeCurrent));
          break;
        }
        case "recentlyPlayed": {
          const d = node.data as StudioNode<"recentlyPlayed">["data"];
          result = await getRecentlyPlayedTracks(d.limit || 50);
          break;
        }
        case "metadataFilter": {
          const d = node.data as StudioNode<"metadataFilter">["data"];
          result = applyMetadataFilter(getSingleInput(), d);
          break;
        }
        case "addedDateFilter": {
          const d = node.data as StudioNode<"addedDateFilter">["data"];
          result = applyAddedDateFilter(getSingleInput(), d);
          break;
        }
        case "merge": {
          result = getSingleInput();
          break;
        }
        case "intersection": {
          const streams = incomingEdges.map((e) => outputs.get(e.source) || []);
          if (streams.length === 0) {
            result = [];
          } else if (streams.length === 1) {
            result = streams[0];
          } else {
            const otherSets = streams.slice(1).map((s) => new Set(s.map((t) => t.uri)));
            result = streams[0].filter((t) => otherSets.every((set) => set.has(t.uri)));
          }
          break;
        }
        case "subtract": {
          const baseEdges = incomingEdges.filter((e) => e.targetHandle !== "b");
          const excludeEdges = incomingEdges.filter((e) => e.targetHandle === "b");
          const baseTracks = baseEdges.flatMap((e) => outputs.get(e.source) || []);
          const excludeSet = new Set(
            excludeEdges.flatMap((e) => outputs.get(e.source) || []).map((t) => t.uri)
          );
          result = baseTracks.filter((t) => !excludeSet.has(t.uri));
          break;
        }
        case "deduplicate": {
          const d = node.data as StudioNode<"deduplicate">["data"];
          const seen = new Set<string>();
          for (const t of getSingleInput()) {
            const key = d.strategy === "smart" ? smartTrackKey(t) : t.uri;
            if (!seen.has(key)) {
              seen.add(key);
              result.push(t);
            }
          }
          break;
        }
        case "shuffle": {
          const d = node.data as StudioNode<"shuffle">["data"];
          const arr = [...getSingleInput()];
          const rand = d.seed?.trim() ? seededRng(d.seed.trim()) : Math.random;
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          result = arr;
          break;
        }
        case "sort": {
          const d = node.data as StudioNode<"sort">["data"];
          const arr = [...getSingleInput()];
          const mult = d.direction === "desc" ? -1 : 1;
          arr.sort((a, b) => {
            switch (d.field) {
              case "name":
                return a.name.localeCompare(b.name) * mult;
              case "artist":
                return (a.artists[0] || "").localeCompare(b.artists[0] || "") * mult;
              case "album":
                return a.album.localeCompare(b.album) * mult;
              case "duration":
                return (a.durationMs - b.durationMs) * mult;
              case "releaseDate":
                return (a.releaseDate || "").localeCompare(b.releaseDate || "") * mult;
              case "addedAt":
                return (a.addedAt || "").localeCompare(b.addedAt || "") * mult;
              default:
                return 0;
            }
          });
          result = arr;
          break;
        }
        case "limit": {
          const d = node.data as StudioNode<"limit">["data"];
          const offset = Math.max(0, Number(d.offset) || 0);
          const count = Math.max(0, Number(d.count) || 50);
          result = getSingleInput().slice(offset, offset + count);
          break;
        }
        case "output":
        case "addToPlaylist": {
          result = getSingleInput();
          break;
        }
      }

      outputs.set(node.id, result);
      setMeta(node.id, { status: "done", count: result.length });
    } catch (err: any) {
      const msg = err?.message || "Unknown error";
      setMeta(node.id, { status: "error", count: 0, error: msg });
      throw err;
    }
  }

  // Prefer explicit Output / Add-to-Playlist nodes; otherwise merge leaf nodes that have outgoingDegree === 0
  const outputNodes = order.filter((n) => n.type === "output" || n.type === "addToPlaylist");
  let finalTracks: TrackItem[] = [];

  if (outputNodes.length > 0) {
    for (const out of outputNodes) {
      finalTracks.push(...(outputs.get(out.id) || []));
    }
  } else {
    const sourcesWithChildren = new Set(edges.map((e) => e.source));
    const leafNodes = order.filter((n) => !sourcesWithChildren.has(n.id));
    for (const leaf of leafNodes) {
      finalTracks.push(...(outputs.get(leaf.id) || []));
    }
  }

  return {
    tracks: finalTracks,
    nodeMeta,
    nodeTracks: Object.fromEntries(outputs.entries()),
  };
}
