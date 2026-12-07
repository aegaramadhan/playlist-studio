import { getT } from "./i18n";
import type { AppSettings, Language, NodeDataMap, NodeType, SavedWorkflow, StudioEdge, StudioNode } from "./types";

const WORKFLOWS_KEY = "playlist-studio:workflows:v1";
const SETTINGS_KEY = "playlist-studio:settings:v1";
const ACTIVE_KEY = "playlist-studio:active:v1";

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.language === "id" || parsed?.language === "en") {
        return { language: parsed.language };
      }
    }
  } catch {
    // ignore storage errors
  }
  const locale = (typeof Spicetify !== "undefined" && Spicetify?.Locale?.getLocale?.()) || "id";
  return { language: locale.startsWith("en") ? "en" : "id" };
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadSavedWorkflows(): SavedWorkflow[] {
  try {
    const raw = localStorage.getItem(WORKFLOWS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function persistSavedWorkflows(list: SavedWorkflow[]): void {
  try {
    localStorage.setItem(WORKFLOWS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function saveActiveCanvas(name: string, nodes: StudioNode[], edges: StudioEdge[]): void {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ name, nodes, edges }));
  } catch {
    // ignore
  }
}

export function loadActiveCanvas(): { name: string; nodes: StudioNode[]; edges: StudioEdge[] } | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.nodes) && Array.isArray(parsed?.edges)) {
      return {
        name: typeof parsed.name === "string" ? parsed.name : "My Workflow",
        nodes: parsed.nodes,
        edges: parsed.edges,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function createDefaultNodeData<T extends NodeType>(type: T): NodeDataMap[T] {
  const defaults: NodeDataMap = {
    likedSongs: { limit: 300 },
    playlist: { playlistUri: "", playlistName: "" },
    album: { albumUri: "", albumName: "" },
    artist: { artistUri: "", artistName: "", mode: "top" },
    search: { query: "", limit: 25 },
    selectedTracks: { tracks: [] },
    queue: { includeCurrent: true },
    recentlyPlayed: { limit: 50 },
    metadataFilter: {
      titleQuery: "",
      titleMode: "include",
      artistQuery: "",
      artistMode: "include",
      albumQuery: "",
      albumMode: "include",
      minDurationSec: "",
      maxDurationSec: "",
      minYear: "",
      maxYear: "",
      explicitMode: "all",
    },
    addedDateFilter: {
      mode: "lastDays",
      lastDays: 30,
      startDate: "",
      endDate: "",
    },
    merge: {},
    intersection: {},
    subtract: {},
    deduplicate: { strategy: "smart" },
    shuffle: { seed: "" },
    sort: { field: "addedAt", direction: "desc" },
    limit: { count: 50, offset: 0 },
    output: { label: "Final Playlist" },
    addToPlaylist: { targets: [], mode: "append", skipDuplicates: true },
  };
  return structuredClone(defaults[type]);
}

export function getStarterTemplates(lang: Language): SavedWorkflow[] {
  const t = getT(lang).templates;
  return [
    {
      id: "tpl-mix-dedupe",
      name: t.mixDedupeName,
      description: t.mixDedupeDesc,
      updatedAt: "2026-12-01",
      nodes: [
        { id: "n1", type: "likedSongs", position: { x: 60, y: 60 }, data: { limit: 200 } },
        { id: "n2", type: "recentlyPlayed", position: { x: 60, y: 220 }, data: { limit: 50 } },
        { id: "n3", type: "merge", position: { x: 340, y: 140 }, data: {} },
        { id: "n4", type: "deduplicate", position: { x: 580, y: 140 }, data: { strategy: "smart" } },
        { id: "n5", type: "shuffle", position: { x: 820, y: 140 }, data: { seed: "" } },
        { id: "n6", type: "output", position: { x: 1060, y: 140 }, data: { label: "Mix Result" } },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n3", sourceHandle: "out", targetHandle: "in" },
        { id: "e2", source: "n2", target: "n3", sourceHandle: "out", targetHandle: "in" },
        { id: "e3", source: "n3", target: "n4", sourceHandle: "out", targetHandle: "in" },
        { id: "e4", source: "n4", target: "n5", sourceHandle: "out", targetHandle: "in" },
        { id: "e5", source: "n5", target: "n6", sourceHandle: "out", targetHandle: "in" },
      ],
    },
    {
      id: "tpl-recent-liked",
      name: t.recentLikedName,
      description: t.recentLikedDesc,
      updatedAt: "2026-12-01",
      nodes: [
        { id: "n1", type: "likedSongs", position: { x: 80, y: 140 }, data: { limit: 500 } },
        {
          id: "n2",
          type: "addedDateFilter",
          position: { x: 360, y: 140 },
          data: { mode: "lastDays", lastDays: 30, startDate: "", endDate: "" },
        },
        { id: "n3", type: "sort", position: { x: 640, y: 140 }, data: { field: "addedAt", direction: "desc" } },
        { id: "n4", type: "output", position: { x: 920, y: 140 }, data: { label: "Last 30 Days" } },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2", sourceHandle: "out", targetHandle: "in" },
        { id: "e2", source: "n2", target: "n3", sourceHandle: "out", targetHandle: "in" },
        { id: "e3", source: "n3", target: "n4", sourceHandle: "out", targetHandle: "in" },
      ],
    },
    {
      id: "tpl-clean-filter",
      name: t.cleanExplicitName,
      description: t.cleanExplicitDesc,
      updatedAt: "2026-12-01",
      nodes: [
        { id: "n1", type: "likedSongs", position: { x: 80, y: 140 }, data: { limit: 300 } },
        {
          id: "n2",
          type: "metadataFilter",
          position: { x: 360, y: 140 },
          data: {
            titleQuery: "",
            titleMode: "include",
            artistQuery: "",
            artistMode: "include",
            albumQuery: "",
            albumMode: "include",
            minDurationSec: "",
            maxDurationSec: "300",
            minYear: "",
            maxYear: "",
            explicitMode: "cleanOnly",
          },
        },
        { id: "n3", type: "output", position: { x: 640, y: 140 }, data: { label: "Clean Mix" } },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2", sourceHandle: "out", targetHandle: "in" },
        { id: "e2", source: "n2", target: "n3", sourceHandle: "out", targetHandle: "in" },
      ],
    },
  ];
}
