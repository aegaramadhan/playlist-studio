import SpicetifyReact from "react";
import { fmt, getNodeMeta, getT } from "../i18n";
import { parseSpotifyUri } from "../spotifyApi";
import type {
  Language,
  NodeCategory,
  NodeExecutionMeta,
  NodeType,
  StudioEdge,
  StudioNode,
  TrackItem,
} from "../types";
import { NodeTypeIcon, SearchIcon } from "./Icons";

const React = SpicetifyReact;
const { useCallback, useEffect, useMemo, useRef, useState } = React;

const DEFAULT_NODE_WIDTH = 224;
const TRACKS_NODE_WIDTH = 264;
const NODE_HEADER_H = 38;
const NODE_BODY_H = 54;
const NODE_HEIGHT = NODE_HEADER_H + NODE_BODY_H;
const GRID_STEP = 24;

function getNodeWidth(node: StudioNode): number {
  return node.type === "selectedTracks" ? TRACKS_NODE_WIDTH : DEFAULT_NODE_WIDTH;
}

export const PALETTE_GROUPS: { category: NodeCategory; types: NodeType[] }[] = [
  {
    category: "source",
    types: ["likedSongs", "playlist", "album", "artist", "search", "selectedTracks", "queue", "recentlyPlayed"],
  },
  {
    category: "filter",
    types: ["metadataFilter", "addedDateFilter"],
  },
  {
    category: "processing",
    types: ["merge", "intersection", "subtract", "deduplicate", "shuffle", "sort", "limit"],
  },
  {
    category: "output",
    types: ["output", "addToPlaylist"],
  },
];

export function getNodeCategory(type: NodeType): NodeCategory {
  if (
    type === "likedSongs" ||
    type === "playlist" ||
    type === "album" ||
    type === "artist" ||
    type === "search" ||
    type === "selectedTracks" ||
    type === "queue" ||
    type === "recentlyPlayed"
  ) {
    return "source";
  }
  if (type === "metadataFilter" || type === "addedDateFilter") return "filter";
  if (type === "output" || type === "addToPlaylist") return "output";
  return "processing";
}

function getCategoryColor(cat: NodeCategory): string {
  switch (cat) {
    case "source":
      return "#10b981";
    case "filter":
      return "#06b6d4";
    case "processing":
      return "#ff941a";
    case "output":
      return "#a855f7";
  }
}

function getPortLocalCoords(
  node: StudioNode,
  port: "out" | "in" | "a" | "b",
  measuredHeight?: number
): { x: number; y: number } {
  const w = getNodeWidth(node);
  const h = measuredHeight ?? NODE_HEIGHT;
  if (port === "out") {
    return { x: node.position.x + w, y: node.position.y + h / 2 };
  }
  if (port === "a") {
    return { x: node.position.x, y: node.position.y + h * 0.36 };
  }
  if (port === "b") {
    return { x: node.position.x, y: node.position.y + h * 0.72 };
  }
  return { x: node.position.x, y: node.position.y + h / 2 };
}

function orthogonalPath(x1: number, y1: number, x2: number, y2: number): { d: string; midX: number; midY: number } {
  const dy = y2 - y1;
  const dx = x2 - x1;

  if (Math.abs(dy) < 2 && dx >= 0) {
    return { d: `M ${x1} ${y1} L ${x2} ${y2}`, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2 };
  }

  if (dx >= 28) {
    const mx = Math.round(x1 + dx / 2);
    const r = Math.min(10, Math.abs(dy) / 2, Math.abs(dx) / 4);
    const dirY = dy > 0 ? 1 : -1;
    const d = [
      `M ${x1} ${y1}`,
      `L ${mx - r} ${y1}`,
      `Q ${mx} ${y1} ${mx} ${y1 + dirY * r}`,
      `L ${mx} ${y2 - dirY * r}`,
      `Q ${mx} ${y2} ${mx + r} ${y2}`,
      `L ${x2} ${y2}`,
    ].join(" ");
    return { d, midX: mx, midY: (y1 + y2) / 2 };
  }

  const outX = x1 + 26;
  const inX = x2 - 26;
  const detourY = Math.abs(dy) >= 64 ? Math.round((y1 + y2) / 2) : y1 + (dy >= 0 ? 74 : -74);
  const r = 8;
  const s1 = detourY > y1 ? 1 : -1;
  const s2 = y2 > detourY ? 1 : -1;
  const d = [
    `M ${x1} ${y1}`,
    `L ${outX - r} ${y1}`,
    `Q ${outX} ${y1} ${outX} ${y1 + s1 * r}`,
    `L ${outX} ${detourY - s1 * r}`,
    `Q ${outX} ${detourY} ${outX - r} ${detourY}`,
    `L ${inX + r} ${detourY}`,
    `Q ${inX} ${detourY} ${inX} ${detourY + s2 * r}`,
    `L ${inX} ${y2 - s2 * r}`,
    `Q ${inX} ${y2} ${inX + r} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(" ");
  return { d, midX: (outX + inX) / 2, midY: detourY };
}

function summarizeNode(node: StudioNode, lang: Language): string {
  const t = getT(lang);
  switch (node.type) {
    case "likedSongs": {
      const d = node.data as StudioNode<"likedSongs">["data"];
      return fmt(t.inspector.tracksCount, { n: `≤ ${d.limit}` });
    }
    case "playlist": {
      const d = node.data as StudioNode<"playlist">["data"];
      return d.playlistName || t.inspector.choosePlaylist;
    }
    case "album": {
      const d = node.data as StudioNode<"album">["data"];
      return d.albumName || t.inspector.searchSpotify;
    }
    case "artist": {
      const d = node.data as StudioNode<"artist">["data"];
      return d.artistName ? `${d.artistName} (${d.mode})` : t.inspector.searchSpotify;
    }
    case "search": {
      const d = node.data as StudioNode<"search">["data"];
      return d.query ? `"${d.query}" (${d.limit})` : t.inspector.searchQuery;
    }
    case "selectedTracks": {
      const d = node.data as StudioNode<"selectedTracks">["data"];
      return fmt(t.inspector.tracksCount, { n: d.tracks?.length || 0 });
    }
    case "queue": {
      const d = node.data as StudioNode<"queue">["data"];
      return d.includeCurrent ? "+ Current" : "Next up only";
    }
    case "recentlyPlayed": {
      const d = node.data as StudioNode<"recentlyPlayed">["data"];
      return fmt(t.inspector.tracksCount, { n: `≤ ${d.limit}` });
    }
    case "metadataFilter": {
      const d = node.data as StudioNode<"metadataFilter">["data"];
      const parts: string[] = [];
      if (d.titleQuery) parts.push(d.titleQuery);
      if (d.artistQuery) parts.push(d.artistQuery);
      if (d.minYear || d.maxYear) parts.push(`${d.minYear || "*"}–${d.maxYear || "*"}`);
      if (d.explicitMode !== "all") parts.push(d.explicitMode === "cleanOnly" ? "Clean" : "Explicit");
      return parts.length > 0 ? parts.join(" · ") : t.nodes.metadataFilter.desc;
    }
    case "addedDateFilter": {
      const d = node.data as StudioNode<"addedDateFilter">["data"];
      return d.mode === "lastDays" ? `${d.lastDays}d` : `${d.startDate || "*"} → ${d.endDate || "*"}`;
    }
    case "deduplicate": {
      const d = node.data as StudioNode<"deduplicate">["data"];
      return d.strategy === "smart" ? "Smart (Title+Artist)" : "URI";
    }
    case "shuffle": {
      const d = node.data as StudioNode<"shuffle">["data"];
      return d.seed ? `Seed: ${d.seed}` : "Random";
    }
    case "sort": {
      const d = node.data as StudioNode<"sort">["data"];
      return `${t.inspector.sortFields[d.field]} (${d.direction.toUpperCase()})`;
    }
    case "limit": {
      const d = node.data as StudioNode<"limit">["data"];
      return `${d.count} (skip ${d.offset})`;
    }
    case "output": {
      const d = node.data as StudioNode<"output">["data"];
      return d.label || "Final Playlist";
    }
    case "addToPlaylist": {
      const d = node.data as StudioNode<"addToPlaylist">["data"];
      if (!d.targets || d.targets.length === 0) {
        return t.inspector.chooseTargetPlaylists;
      }
      if (d.targets.length === 1) {
        return d.mode === "replace" ? `${d.targets[0].name} (Replace)` : d.targets[0].name;
      }
      const countText = fmt(t.inspector.selectedPlaylistsCount, { n: d.targets.length });
      return d.mode === "replace" ? `${countText} (Replace)` : countText;
    }
    default:
      return getNodeMeta(lang, node.type).desc;
  }
}

type NodeCanvasProps = {
  lang: Language;
  nodes: StudioNode[];
  edges: StudioEdge[];
  selectedNodeIds: string[];
  nodeMeta: Record<string, NodeExecutionMeta>;
  nodeTracks: Record<string, TrackItem[]>;
  isWorkflowRunning: boolean;
  searchOpen: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onCloseSearch: () => void;
  onOpenSearch: () => void;
  onSelectNodes: (ids: string[]) => void;
  onAddNode: (type: NodeType, position?: { x: number; y: number }) => void;
  onDragStartSnapshot: () => void;
  onMoveNodes: (updates: { id: string; position: { x: number; y: number } }[]) => void;
  onConnect: (sourceId: string, targetId: string, targetHandle: "in" | "a" | "b") => void;
  onDeleteEdge: (edgeId: string) => void;
  onDeleteNodes: (ids: string[]) => void;
  onDuplicateNodes: (ids?: string[]) => void;
  onDisconnectNode: (nodeId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onAutoLayout: () => void;
  onChangeData: (nodeId: string, patch: Record<string, any>, recordHistory?: boolean) => void;
  onDropExternal: (uris: string[], position: { x: number; y: number }, targetNodeId?: string) => void;
  onInspectNode: (nodeId: string) => void;
};

const SPOTIFY_DRAG_MIME_ORDER = [
  "text/x-spotify-tracks",
  "text/x-spotify-playlists",
  "text/x-spotify-pseudo-playlists",
  "text/x-spotify-albums",
  "text/x-spotify-artists",
  "text/uri-list",
  "text/plain",
  "text/x-spotify-context",
];

function extractDroppedSpotifyUris(dt: DataTransfer): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const mime of SPOTIFY_DRAG_MIME_ORDER) {
    const raw = dt.getData(mime);
    if (!raw) continue;
    for (const line of raw.split(/\r?\n/)) {
      const uri = parseSpotifyUri(line);
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        out.push(uri);
      }
    }
    if (out.length > 0 && mime !== "text/uri-list" && mime !== "text/plain") {
      break;
    }
  }
  return out;
}

export function NodeCanvas({
  lang,
  nodes,
  edges,
  selectedNodeIds,
  nodeMeta,
  nodeTracks,
  isWorkflowRunning,
  searchOpen,
  canUndo,
  canRedo,
  onCloseSearch,
  onOpenSearch,
  onSelectNodes,
  onAddNode,
  onDragStartSnapshot,
  onMoveNodes,
  onConnect,
  onDeleteEdge,
  onDeleteNodes,
  onDuplicateNodes,
  onDisconnectNode,
  onUndo,
  onRedo,
  onAutoLayout,
  onChangeData,
  onDropExternal,
  onInspectNode,
}: NodeCanvasProps) {
  const t = getT(lang);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState({ x: 36, y: 78 });
  const [zoom, setZoom] = useState(1);
  const [viewportSize, setViewportSize] = useState({ w: 900, h: 600 });
  const viewRef = useRef({ pan: { x: 36, y: 78 }, zoom: 1 });
  viewRef.current = { pan, zoom };

  const [toolMode, setToolMode] = useState<"pan" | "select">("pan");
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [minimapCollapsed, setMinimapCollapsed] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState("");
  const [openDrawerCat, setOpenDrawerCat] = useState<NodeCategory | null>(null);
  const [motionPaused, setMotionPaused] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId?: string } | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportSize({ w: el.clientWidth || 900, h: el.clientHeight || 600 });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!searchOpen) setNodeSearchQuery("");
  }, [searchOpen]);

  const [draggingGroup, setDraggingGroup] = useState<{
    startClientX: number;
    startClientY: number;
    snapshotTaken: boolean;
    items: { id: string; origX: number; origY: number }[];
  } | null>(null);

  const [panning, setPanning] = useState<{
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const [boxSelect, setBoxSelect] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const [connectingFrom, setConnectingFrom] = useState<{
    sourceId: string;
    mouseX: number;
    mouseY: number;
    isDragging: boolean;
  } | null>(null);

  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const [nodeHeights, setNodeHeights] = useState<Record<string, number>>({});

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const next: Record<string, number> = {};
      stage.querySelectorAll<HTMLElement>("[data-node-id]").forEach((el) => {
        const id = el.dataset.nodeId;
        if (id) next[id] = el.offsetHeight || NODE_HEIGHT;
      });
      setNodeHeights((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(next);
        if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k] === next[k])) {
          return prev;
        }
        return next;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    stage.querySelectorAll<HTMLElement>("[data-node-id]").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [nodes]);

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const { pan: p, zoom: z } = viewRef.current;
      return {
        x: (clientX - rect.left - p.x) / z,
        y: (clientY - rect.top - p.y) / z,
      };
    },
    []
  );

  // Global pointer & keyboard tracking
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (draggingGroup) {
        const rawDx = (e.clientX - draggingGroup.startClientX) / viewRef.current.zoom;
        const rawDy = (e.clientY - draggingGroup.startClientY) / viewRef.current.zoom;
        if (!draggingGroup.snapshotTaken && (Math.abs(rawDx) > 2 || Math.abs(rawDy) > 2)) {
          draggingGroup.snapshotTaken = true;
          onDragStartSnapshot();
        }
        if (draggingGroup.snapshotTaken) {
          onMoveNodes(
            draggingGroup.items.map((item) => {
              let x = item.origX + rawDx;
              let y = item.origY + rawDy;
              if (snapToGrid) {
                x = Math.round(x / GRID_STEP) * GRID_STEP;
                y = Math.round(y / GRID_STEP) * GRID_STEP;
              } else {
                x = Math.round(x);
                y = Math.round(y);
              }
              return { id: item.id, position: { x, y } };
            })
          );
        }
      } else if (panning) {
        setPan({
          x: panning.origX + (e.clientX - panning.startClientX),
          y: panning.origY + (e.clientY - panning.startClientY),
        });
      } else if (boxSelect) {
        const pt = screenToCanvas(e.clientX, e.clientY);
        const nextBox = { ...boxSelect, curX: pt.x, curY: pt.y };
        setBoxSelect(nextBox);
        const minX = Math.min(nextBox.startX, nextBox.curX);
        const maxX = Math.max(nextBox.startX, nextBox.curX);
        const minY = Math.min(nextBox.startY, nextBox.curY);
        const maxY = Math.max(nextBox.startY, nextBox.curY);
        const hitIds = nodes
          .filter((n) => {
            const nw = getNodeWidth(n);
            const nh = nodeHeights[n.id] ?? NODE_HEIGHT;
            return (
              n.position.x + nw >= minX &&
              n.position.x <= maxX &&
              n.position.y + nh >= minY &&
              n.position.y <= maxY
            );
          })
          .map((n) => n.id);
        onSelectNodes(hitIds);
      } else if (connectingFrom) {
        const pt = screenToCanvas(e.clientX, e.clientY);
        setConnectingFrom((prev) => (prev ? { ...prev, mouseX: pt.x, mouseY: pt.y } : null));
      }
    };

    const onUp = () => {
      setDraggingGroup(null);
      setPanning(null);
      setBoxSelect(null);
      setConnectingFrom((prev) => (prev?.isDragging ? null : prev));
    };

    const onDragEnd = () => {
      dragDepthRef.current = 0;
      setIsExternalDragOver(false);
    };

    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("#playlist-studio dialog[open]")) return;
      if (e.key === "Escape") {
        setConnectingFrom(null);
        setOpenDrawerCat(null);
        setContextMenu(null);
        onCloseSearch();
      }
    };

    const onBlur = () => setContextMenu(null);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("dragend", onDragEnd);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("dragend", onDragEnd);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    boxSelect,
    connectingFrom,
    draggingGroup,
    nodeHeights,
    nodes,
    onCloseSearch,
    onDeleteNodes,
    onDragStartSnapshot,
    onMoveNodes,
    onSelectNodes,
    panning,
    screenToCanvas,
    selectedNodeIds,
    snapToGrid,
  ]);

  // Non-passive wheel listener for trackpad pinch-to-zoom & smooth scroll
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.closest(".ps-build-drawer")) return;
      if ((e.target as HTMLElement)?.closest(".ps-node-search-popover")) return;
      const trackScroll = (e.target as HTMLElement)?.closest(".ps-node-tracks");
      if (trackScroll && trackScroll.scrollHeight > trackScroll.clientHeight) return;

      e.preventDefault();
      e.stopPropagation();

      const rect = el.getBoundingClientRect();
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * modeScale;
      const dy = e.deltaY * modeScale;

      const { pan: curPan, zoom: curZoom } = viewRef.current;

      if (e.ctrlKey || e.metaKey || (dy !== 0 && Math.abs(dy) >= Math.abs(dx))) {
        if (dy === 0) return;
        const sensitivity = e.ctrlKey || e.metaKey ? 0.012 : 0.0028;
        const factor = Math.exp(-dy * sensitivity);
        const nextZoom = Math.min(2.0, Math.max(0.35, curZoom * factor));
        const cursorX = e.clientX - rect.left;
        const cursorY = e.clientY - rect.top;
        const scaleRatio = nextZoom / curZoom;
        const nextPan = {
          x: cursorX - (cursorX - curPan.x) * scaleRatio,
          y: cursorY - (cursorY - curPan.y) * scaleRatio,
        };
        viewRef.current = { pan: nextPan, zoom: nextZoom };
        setPan(nextPan);
        setZoom(nextZoom);
      } else if (dx !== 0) {
        const nextPan = { x: curPan.x - dx, y: curPan.y };
        viewRef.current = { pan: nextPan, zoom: curZoom };
        setPan(nextPan);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const fitView = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || nodes.length === 0) {
      setPan({ x: 36, y: 78 });
      setZoom(1);
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.position.x);
      minY = Math.min(minY, n.position.y);
      maxX = Math.max(maxX, n.position.x + getNodeWidth(n));
      maxY = Math.max(maxY, n.position.y + (nodeHeights[n.id] ?? NODE_HEIGHT));
    }
    const contentW = Math.max(100, maxX - minX);
    const contentH = Math.max(100, maxY - minY);
    const padX = 72;
    const padY = 96;
    const nextZoom = Math.min(
      1.1,
      Math.max(0.4, Math.min((rect.width - padX * 2) / contentW, (rect.height - padY * 2) / contentH))
    );
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round((rect.width - contentW * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((rect.height - contentH * nextZoom) / 2 - minY * nextZoom),
    });
  }, [nodes, nodeHeights]);

  const focusNode = useCallback(
    (node: StudioNode) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      const nw = getNodeWidth(node);
      const nh = nodeHeights[node.id] ?? NODE_HEIGHT;
      const z = Math.max(0.85, viewRef.current.zoom);
      if (rect) {
        setZoom(z);
        setPan({
          x: Math.round(rect.width / 2 - (node.position.x + nw / 2) * z),
          y: Math.round(rect.height / 2 - (node.position.y + nh / 2) * z),
        });
      }
      onSelectNodes([node.id]);
      onCloseSearch();
    },
    [nodeHeights, onCloseSearch, onSelectNodes]
  );

  const openContextMenuAt = useCallback((clientX: number, clientY: number, nodeId?: string) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuW = 224;
    const menuH = nodeId ? 248 : 196;
    const x = Math.max(8, Math.min(clientX - rect.left, Math.max(8, rect.width - menuW - 8)));
    const y = Math.max(8, Math.min(clientY - rect.top, Math.max(8, rect.height - menuH - 8)));
    setContextMenu({ x, y, nodeId });
  }, []);

  const nodeMap = useMemo(() => {
    const map = new Map<string, StudioNode>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  const selectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  const searchMatches = useMemo(() => {
    const q = nodeSearchQuery.trim().toLowerCase();
    return nodes
      .map((n) => ({
        node: n,
        title: getNodeMeta(lang, n.type).title,
        summary: summarizeNode(n, lang),
        cat: getNodeCategory(n.type),
      }))
      .filter((item) => {
        if (!q) return true;
        return item.title.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);
      });
  }, [lang, nodeSearchQuery, nodes]);

  // Minimap bounds calculation
  const minimapData = useMemo(() => {
    const viewX = -pan.x / zoom;
    const viewY = -pan.y / zoom;
    const viewW = viewportSize.w / zoom;
    const viewH = viewportSize.h / zoom;

    let minX = viewX,
      minY = viewY,
      maxX = viewX + viewW,
      maxY = viewY + viewH;

    for (const n of nodes) {
      minX = Math.min(minX, n.position.x - 40);
      minY = Math.min(minY, n.position.y - 40);
      maxX = Math.max(maxX, n.position.x + getNodeWidth(n) + 40);
      maxY = Math.max(maxY, n.position.y + (nodeHeights[n.id] ?? NODE_HEIGHT) + 40);
    }

    const mapW = 176;
    const mapH = 108;
    const spanX = Math.max(200, maxX - minX);
    const spanY = Math.max(140, maxY - minY);
    const scale = Math.min(mapW / spanX, mapH / spanY);
    const offsetX = (mapW - spanX * scale) / 2;
    const offsetY = (mapH - spanY * scale) / 2;

    return {
      mapW,
      mapH,
      minX,
      minY,
      scale,
      offsetX,
      offsetY,
      viewRect: {
        x: offsetX + (viewX - minX) * scale,
        y: offsetY + (viewY - minY) * scale,
        w: viewW * scale,
        h: viewH * scale,
      },
    };
  }, [nodeHeights, nodes, pan.x, pan.y, viewportSize.h, viewportSize.w, zoom]);

  const panFromMinimap = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = minimapData.minX + (mx - minimapData.offsetX) / minimapData.scale;
    const worldY = minimapData.minY + (my - minimapData.offsetY) / minimapData.scale;
    setPan({
      x: Math.round(viewportSize.w / 2 - worldX * zoom),
      y: Math.round(viewportSize.h / 2 - worldY * zoom),
    });
  };

  const completeConnection = (targetId: string, handle: "in" | "a" | "b") => {
    if (!connectingFrom) return;
    if (connectingFrom.sourceId !== targetId) {
      onConnect(connectingFrom.sourceId, targetId, handle);
    }
    setConnectingFrom(null);
  };

  const animateWires = !motionPaused && !prefersReducedMotion;
  const activeDrawerGroup = PALETTE_GROUPS.find((g) => g.category === openDrawerCat) ?? null;

  return (
    <div
      ref={viewportRef}
      tabIndex={-1}
      className={`ps-canvas-viewport ${toolMode === "select" ? "is-select-mode" : ""} ${
        isExternalDragOver ? "is-external-drag-over" : ""
      } ${motionPaused ? "is-motion-paused" : ""}`}
      onDragEnter={(e) => {
        if (e.dataTransfer.types?.includes("application/x-playlist-studio-node")) return;
        dragDepthRef.current += 1;
        if (dragDepthRef.current === 1) {
          setIsExternalDragOver(true);
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (e.dataTransfer.types?.includes("application/x-playlist-studio-node")) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) {
          setIsExternalDragOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsExternalDragOver(false);
        const focusViewport = () => viewportRef.current?.focus({ preventScroll: true });
        focusViewport();
        queueMicrotask(focusViewport);
        requestAnimationFrame(focusViewport);
        const pos = screenToCanvas(e.clientX, e.clientY);
        const rawX = pos.x - DEFAULT_NODE_WIDTH / 2;
        const rawY = pos.y - NODE_HEIGHT / 2;
        const dropPos = {
          x: snapToGrid ? Math.round(rawX / GRID_STEP) * GRID_STEP : Math.round(rawX),
          y: snapToGrid ? Math.round(rawY / GRID_STEP) * GRID_STEP : Math.round(rawY),
        };
        const internalType = e.dataTransfer.getData("application/x-playlist-studio-node") as NodeType;
        if (internalType) {
          onAddNode(internalType, dropPos);
          setOpenDrawerCat(null);
          return;
        }

        const uris = extractDroppedSpotifyUris(e.dataTransfer);
        if (uris.length > 0) {
          const targetNodeEl = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-node-id]");
          onDropExternal(uris, dropPos, targetNodeEl?.dataset.nodeId);
        }
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest(".ps-context-menu")) return;
        e.preventDefault();
        e.stopPropagation();
        viewportRef.current?.focus({ preventScroll: true });
        openContextMenuAt(e.clientX, e.clientY);
      }}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest(".ps-context-menu")) {
          setContextMenu(null);
        }
        if (e.target === viewportRef.current || (e.target as HTMLElement).dataset.canvasBg === "true") {
          viewportRef.current?.focus({ preventScroll: true });
          setConnectingFrom(null);
          setOpenDrawerCat(null);
          const wantBoxSelect = (toolMode === "select" || e.shiftKey) && e.button === 0;
          if (wantBoxSelect) {
            const pt = screenToCanvas(e.clientX, e.clientY);
            onSelectNodes([]);
            setBoxSelect({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
          } else {
            onSelectNodes([]);
            setPanning({
              startClientX: e.clientX,
              startClientY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            });
          }
        }
      }}
    >
      {/* 2-tier Blueprint Grid */}
      <div
        className="ps-canvas-grid-bg"
        data-canvas-bg="true"
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          backgroundSize: `${24 * zoom}px ${24 * zoom}px, ${24 * zoom}px ${24 * zoom}px, ${120 * zoom}px ${
            120 * zoom
          }px, ${120 * zoom}px ${120 * zoom}px`,
        }}
      />

      {connectingFrom && (
        <div className="ps-connecting-banner" role="status">
          {t.ports.connectingFrom}
        </div>
      )}

      {isExternalDragOver && (
        <div className="ps-external-drop-overlay" aria-hidden="true">
          <span>{t.ports.externalDropOverlay}</span>
        </div>
      )}

      {/* Floating Node Search Popover (Ctrl+F) */}
      {searchOpen && (
        <div
          className="ps-node-search-popover"
          role="dialog"
          aria-label={t.toolbar.searchNodes}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="ps-node-search-input-row">
            <SearchIcon size={14} />
            <input
              type="search"
              autoFocus
              placeholder={t.toolbar.searchNodesPlaceholder}
              value={nodeSearchQuery}
              onChange={(e) => setNodeSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchMatches.length > 0) {
                  e.preventDefault();
                  focusNode(searchMatches[0].node);
                } else if (e.key === "Escape") {
                  onCloseSearch();
                }
              }}
            />
            <button type="button" className="ps-inspector-close" onClick={onCloseSearch} aria-label={t.modals.close}>
              ×
            </button>
          </div>
          <div className="ps-node-search-results">
            {searchMatches.length === 0 ? (
              <div className="ps-picker-empty">{t.toolbar.noMatchingNodes}</div>
            ) : (
              searchMatches.map((m) => (
                <button
                  key={m.node.id}
                  type="button"
                  className="ps-node-search-item"
                  onClick={() => focusNode(m.node)}
                >
                  <span className={`ps-dock-dot ps-cat-${m.cat}`} />
                  <strong className="single-line">{m.title}</strong>
                  <span className="ps-node-search-sub single-line">{m.summary}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <div
        ref={stageRef}
        className="ps-canvas-stage"
        data-canvas-bg="true"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        {/* SVG Orthogonal Wires + Animated Packets */}
        <svg className="ps-edges-svg" width="4000" height="4000" viewBox="-2000 -2000 4000 4000">
          {edges.map((edge) => {
            const src = nodeMap.get(edge.source);
            const tgt = nodeMap.get(edge.target);
            if (!src || !tgt) return null;
            const p1 = getPortLocalCoords(src, "out", nodeHeights[src.id]);
            const p2 = getPortLocalCoords(tgt, edge.targetHandle || "in", nodeHeights[tgt.id]);
            const { d, midX, midY } = orthogonalPath(p1.x, p1.y, p2.x, p2.y);
            const isHovered = hoveredEdgeId === edge.id;
            const srcCat = getNodeCategory(src.type);
            const wireColor = edge.targetHandle === "b" ? "#ef4444" : getCategoryColor(srcCat);
            const srcExec = nodeMeta[src.id];
            const tgtExec = nodeMeta[tgt.id];
            const isActiveFlow =
              isWorkflowRunning || srcExec?.status === "running" || tgtExec?.status === "running";
            const isCompletedFlow = srcExec?.status === "done";

            return (
              <g
                key={edge.id}
                className={`ps-edge-group ${isActiveFlow ? "is-active-flow" : ""} ${
                  isCompletedFlow ? "is-done-flow" : ""
                }`}
                style={{ ["--wire-color" as any]: wireColor }}
                onPointerEnter={() => setHoveredEdgeId(edge.id)}
                onPointerLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
              >
                <path d={d} className="ps-edge-hit" onClick={() => onDeleteEdge(edge.id)} />
                <path d={d} className="ps-edge-glow" />
                <path d={d} className={`ps-edge-path ${isHovered ? "is-hovered" : ""}`} />
                {animateWires && <path d={d} className="ps-edge-pulse" />}

                {animateWires && !isHovered && (
                  <>
                    <circle r={isActiveFlow ? 4 : 3} fill={wireColor} className="ps-wire-packet">
                      <animateMotion
                        dur={isActiveFlow ? "0.95s" : isCompletedFlow ? "1.8s" : "2.8s"}
                        repeatCount="indefinite"
                        path={d}
                      />
                    </circle>
                    {(isActiveFlow || isCompletedFlow) && (
                      <circle r={3} fill="#ffffff" opacity="0.85" className="ps-wire-packet">
                        <animateMotion
                          dur={isActiveFlow ? "0.95s" : "1.8s"}
                          begin={isActiveFlow ? "0.47s" : "0.9s"}
                          repeatCount="indefinite"
                          path={d}
                        />
                      </circle>
                    )}
                  </>
                )}

                {isHovered && (
                  <g
                    className="ps-edge-delete-btn"
                    transform={`translate(${midX}, ${midY})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteEdge(edge.id);
                    }}
                  >
                    <circle r="10" />
                    <text textAnchor="middle" dy="3.5" fontSize="12">
                      ×
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {connectingFrom && (() => {
            const src = nodeMap.get(connectingFrom.sourceId);
            if (!src) return null;
            const p1 = getPortLocalCoords(src, "out", nodeHeights[src.id]);
            const { d } = orthogonalPath(p1.x, p1.y, connectingFrom.mouseX, connectingFrom.mouseY);
            return <path d={d} className="ps-edge-preview" />;
          })()}

          {boxSelect && (
            <rect
              x={Math.min(boxSelect.startX, boxSelect.curX)}
              y={Math.min(boxSelect.startY, boxSelect.curY)}
              width={Math.abs(boxSelect.curX - boxSelect.startX)}
              height={Math.abs(boxSelect.curY - boxSelect.startY)}
              className="ps-selection-box"
            />
          )}
        </svg>

        {/* Nodes */}
        {nodes.map((node) => {
          const cat = getNodeCategory(node.type);
          const meta = getNodeMeta(lang, node.type);
          const exec = nodeMeta[node.id];
          const isSelected = selectedSet.has(node.id);
          const hasInput = cat !== "source";
          const hasOutput = cat !== "output";
          const isSubtract = node.type === "subtract";
          const nodeW = getNodeWidth(node);
          const canInspect = exec?.status === "done" && Array.isArray(nodeTracks[node.id]);
          const entityImage =
            node.type === "playlist"
              ? (node.data as StudioNode<"playlist">["data"]).playlistImage
              : node.type === "album"
              ? (node.data as StudioNode<"album">["data"]).albumImage
              : node.type === "artist"
              ? (node.data as StudioNode<"artist">["data"]).artistImage
              : undefined;
          const droppedTracks =
            node.type === "selectedTracks"
              ? (node.data as StudioNode<"selectedTracks">["data"]).tracks || []
              : null;

          return (
            <div
              key={node.id}
              data-node-id={node.id}
              className={`ps-node ps-cat-${cat} ${isSelected ? "is-selected" : ""} ${
                exec?.status === "running"
                  ? "is-running"
                  : exec?.status === "done"
                  ? "is-done"
                  : exec?.status === "error"
                  ? "is-error"
                  : ""
              }`}
              style={{
                transform: `translate(${node.position.x}px, ${node.position.y}px)`,
                width: `${nodeW}px`,
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                viewportRef.current?.focus({ preventScroll: true });
                if (!selectedSet.has(node.id)) {
                  onSelectNodes([node.id]);
                }
                openContextMenuAt(e.clientX, e.clientY, node.id);
              }}
              onPointerDown={(e) => {
                setContextMenu(null);
                if (
                  (e.target as HTMLElement).closest(".ps-port") ||
                  (e.target as HTMLElement).closest(".ps-node-del") ||
                  (e.target as HTMLElement).closest(".ps-node-track-remove") ||
                  (e.target as HTMLElement).closest(".ps-node-badge.is-clickable")
                ) {
                  return;
                }
                e.stopPropagation();
                viewportRef.current?.focus({ preventScroll: true });
                let nextSelection: string[];
                if (e.shiftKey) {
                  nextSelection = selectedSet.has(node.id)
                    ? selectedNodeIds.filter((id) => id !== node.id)
                    : [...selectedNodeIds, node.id];
                  onSelectNodes(nextSelection);
                } else if (selectedSet.has(node.id)) {
                  nextSelection = selectedNodeIds;
                } else {
                  nextSelection = [node.id];
                  onSelectNodes(nextSelection);
                }

                const dragIds = nextSelection.length > 0 ? nextSelection : [node.id];
                const items = nodes
                  .filter((n) => dragIds.includes(n.id))
                  .map((n) => ({ id: n.id, origX: n.position.x, origY: n.position.y }));
                setDraggingGroup({
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  snapshotTaken: false,
                  items,
                });
              }}
            >
              <div className="ps-node-header">
                <span className="ps-node-icon">
                  <NodeTypeIcon type={node.type} size={14} />
                </span>
                <span className="ps-node-title single-line">{meta.title}</span>
                {exec && exec.status !== "idle" && (
                  canInspect ? (
                    <button
                      type="button"
                      className="ps-node-badge status-done is-clickable"
                      title={t.toolbar.inspectClickHint}
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectNode(node.id);
                      }}
                    >
                      {exec.count}
                    </button>
                  ) : (
                    <span className={`ps-node-badge status-${exec.status}`}>
                      {exec.status === "running" ? "..." : exec.status === "error" ? "ERR" : exec.count}
                    </span>
                  )
                )}
                <button
                  type="button"
                  className="ps-node-del"
                  aria-label={t.inspector.deleteNode}
                  title={t.inspector.deleteNode}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteNodes([node.id]);
                  }}
                >
                  ×
                </button>
              </div>

              <div className="ps-node-body">
                {droppedTracks !== null ? (
                  droppedTracks.length === 0 ? (
                    <div className="ps-node-summary single-line">
                      {lang === "id" ? "Seret lagu ke sini" : "Drop tracks here"}
                    </div>
                  ) : (
                    <>
                      <div className="ps-node-tracks">
                        {droppedTracks.map((tr, idx) => (
                          <div key={`${tr.uri}-${idx}`} className="ps-node-track-row">
                            {tr.image ? (
                              <img src={tr.image} alt="" className="ps-node-track-thumb" />
                            ) : (
                              <div className="ps-node-track-thumb ps-cover-placeholder" />
                            )}
                            <div className="ps-node-track-text">
                              <span className="ps-node-track-title single-line">{tr.name}</span>
                              {tr.subtitle && (
                                <span className="ps-node-track-sub single-line">{tr.subtitle}</span>
                              )}
                            </div>
                            <button
                              type="button"
                              className="ps-node-track-remove"
                              aria-label={`Remove ${tr.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onChangeData(
                                  node.id,
                                  {
                                    tracks: droppedTracks.filter((_, i) => i !== idx),
                                  },
                                  true
                                );
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="ps-node-summary single-line">
                        {fmt(t.inspector.tracksCount, { n: droppedTracks.length })}
                      </div>
                    </>
                  )
                ) : entityImage ? (
                  <div className="ps-node-entity-preview">
                    <img
                      src={entityImage}
                      alt=""
                      className={`ps-node-entity-thumb ${node.type === "artist" ? "ps-round" : ""}`}
                    />
                    <div className="ps-node-summary single-line">{summarizeNode(node, lang)}</div>
                  </div>
                ) : (
                  <div className="ps-node-summary single-line">{summarizeNode(node, lang)}</div>
                )}
              </div>

              <div className="ps-node-progress-track" aria-hidden="true">
                <div className="ps-node-progress-fill" />
              </div>

              {/* Input Port(s) */}
              {hasInput && !isSubtract && (
                <button
                  type="button"
                  className={`ps-port ps-port-in ps-port-shape-${cat} ${
                    connectingFrom ? "is-targetable" : ""
                  }`}
                  title={t.ports.in}
                  aria-label={`${meta.title} ${t.ports.in}`}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    completeConnection(node.id, "in");
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    completeConnection(node.id, "in");
                  }}
                />
              )}

              {isSubtract && (
                <>
                  <button
                    type="button"
                    className={`ps-port ps-port-in ps-port-a ps-port-shape-source ${
                      connectingFrom ? "is-targetable" : ""
                    }`}
                    title={t.ports.a}
                    aria-label={`${meta.title} ${t.ports.a}`}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      completeConnection(node.id, "a");
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      completeConnection(node.id, "a");
                    }}
                  >
                    <span className="ps-port-tag">A</span>
                  </button>
                  <button
                    type="button"
                    className={`ps-port ps-port-in ps-port-b ps-port-shape-danger ${
                      connectingFrom ? "is-targetable" : ""
                    }`}
                    title={t.ports.b}
                    aria-label={`${meta.title} ${t.ports.b}`}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      completeConnection(node.id, "b");
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      completeConnection(node.id, "b");
                    }}
                  >
                    <span className="ps-port-tag">B</span>
                  </button>
                </>
              )}

              {/* Output Port */}
              {hasOutput && (
                <button
                  type="button"
                  className={`ps-port ps-port-out ps-port-shape-${cat} ${
                    connectingFrom?.sourceId === node.id ? "is-active" : ""
                  }`}
                  title={t.ports.out}
                  aria-label={`${meta.title} ${t.ports.out}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = screenToCanvas(e.clientX, e.clientY);
                    setConnectingFrom({
                      sourceId: node.id,
                      mouseX: pt.x,
                      mouseY: pt.y,
                      isDragging: true,
                    });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const p = getPortLocalCoords(node, "out", nodeHeights[node.id]);
                    setConnectingFrom({
                      sourceId: node.id,
                      mouseX: p.x + 40,
                      mouseY: p.y,
                      isDragging: false,
                    });
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom-Left Pro Tool & Zoom Dock */}
      <div className="ps-canvas-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`ps-ctrl-btn ${toolMode === "pan" ? "is-active" : ""}`}
          onClick={() => setToolMode("pan")}
          aria-label={t.toolbar.panTool}
          title={t.toolbar.panTool}
        >
          ✥
        </button>
        <button
          type="button"
          className={`ps-ctrl-btn ${toolMode === "select" ? "is-active" : ""}`}
          onClick={() => setToolMode("select")}
          aria-label={t.toolbar.boxSelectTool}
          title={t.toolbar.boxSelectTool}
        >
          ⬚
        </button>
        <button
          type="button"
          className={`ps-ctrl-btn ${snapToGrid ? "is-active" : ""}`}
          onClick={() => setSnapToGrid((s) => !s)}
          aria-label={t.toolbar.snapGrid}
          title={t.toolbar.snapGrid}
        >
          #
        </button>
        <span className="ps-ctrl-sep" aria-hidden="true" />
        <button
          type="button"
          className="ps-ctrl-btn"
          onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
          aria-label={t.toolbar.zoomIn}
          title={t.toolbar.zoomIn}
        >
          +
        </button>
        <span className="ps-zoom-readout">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="ps-ctrl-btn"
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
          aria-label={t.toolbar.zoomOut}
          title={t.toolbar.zoomOut}
        >
          −
        </button>
        <button
          type="button"
          className="ps-ctrl-btn"
          onClick={fitView}
          aria-label={t.toolbar.fitView}
          title={t.toolbar.fitView}
        >
          ⊡
        </button>
        <button
          type="button"
          className={`ps-ctrl-btn ${motionPaused ? "is-active" : ""}`}
          onClick={() => setMotionPaused((p) => !p)}
          aria-label={motionPaused ? t.toolbar.playAnim : t.toolbar.pauseAnim}
          title={motionPaused ? t.toolbar.playAnim : t.toolbar.pauseAnim}
        >
          {motionPaused ? "▶" : "⏸"}
        </button>
      </div>

      {/* Bottom-Center Upload Labs Floating Category Dock & Pop-Up Node Drawer */}
      <div className="ps-bottom-dock-wrap">
        {activeDrawerGroup && (
          <div
            className="ps-build-drawer"
            role="region"
            aria-label={t.categories[activeDrawerGroup.category]}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="ps-build-drawer-head">
              <span className={`ps-drawer-dot ps-cat-${activeDrawerGroup.category}`} />
              <strong>{t.categories[activeDrawerGroup.category]}</strong>
              <span className="ps-drawer-hint">{t.ports.connectHint}</span>
            </div>
            <div className="ps-build-drawer-grid">
              {activeDrawerGroup.types.map((type) => {
                const meta = getNodeMeta(lang, type);
                return (
                  <button
                    key={type}
                    type="button"
                    draggable
                    className={`ps-drawer-card ps-cat-${activeDrawerGroup.category}`}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-playlist-studio-node", type);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => {
                      const rect = viewportRef.current?.getBoundingClientRect();
                      const center = rect
                        ? screenToCanvas(rect.left + rect.width * 0.5, rect.top + rect.height * 0.45)
                        : { x: 240, y: 160 };
                      const rawX = center.x - DEFAULT_NODE_WIDTH / 2 + (Math.random() * 48 - 24);
                      const rawY = center.y - NODE_HEIGHT / 2 + (Math.random() * 48 - 24);
                      onAddNode(type, {
                        x: snapToGrid ? Math.round(rawX / GRID_STEP) * GRID_STEP : Math.round(rawX),
                        y: snapToGrid ? Math.round(rawY / GRID_STEP) * GRID_STEP : Math.round(rawY),
                      });
                    }}
                    title={meta.desc}
                  >
                    <span className="ps-drawer-card-icon">
                      <NodeTypeIcon type={type} size={16} />
                    </span>
                    <span className="ps-drawer-card-text">
                      <strong className="single-line">{meta.title}</strong>
                      <span className="single-line">{meta.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <nav className="ps-category-dock" aria-label="Node categories" onPointerDown={(e) => e.stopPropagation()}>
          {PALETTE_GROUPS.map((group) => {
            const isOpen = openDrawerCat === group.category;
            return (
              <button
                key={group.category}
                type="button"
                aria-expanded={isOpen}
                className={`ps-dock-btn ps-cat-${group.category} ${isOpen ? "is-active" : ""}`}
                onClick={() => setOpenDrawerCat((prev) => (prev === group.category ? null : group.category))}
              >
                <span className="ps-dock-dot" />
                <span>{t.categories[group.category]}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom-Right Interactive Minimap */}
      <div
        className={`ps-minimap ${selectedNodeIds.length === 1 ? "has-inspector" : ""}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="ps-minimap-header">
          <span>{t.toolbar.minimap}</span>
          <button
            type="button"
            className="ps-minimap-toggle"
            onClick={() => setMinimapCollapsed((c) => !c)}
            aria-label={t.toolbar.minimap}
          >
            {minimapCollapsed ? "▴" : "▾"}
          </button>
        </div>
        {!minimapCollapsed && (
          <svg
            width={minimapData.mapW}
            height={minimapData.mapH}
            className="ps-minimap-svg"
            onPointerDown={(e) => {
              panFromMinimap(e);
            }}
          >
            {nodes.map((n) => {
              const nw = getNodeWidth(n);
              const nh = nodeHeights[n.id] ?? NODE_HEIGHT;
              const cat = getNodeCategory(n.type);
              const isSel = selectedSet.has(n.id);
              return (
                <rect
                  key={n.id}
                  x={minimapData.offsetX + (n.position.x - minimapData.minX) * minimapData.scale}
                  y={minimapData.offsetY + (n.position.y - minimapData.minY) * minimapData.scale}
                  width={Math.max(6, nw * minimapData.scale)}
                  height={Math.max(4, nh * minimapData.scale)}
                  rx={2}
                  fill={isSel ? "#ff941a" : getCategoryColor(cat)}
                  opacity={isSel ? 1 : 0.72}
                />
              );
            })}
            <rect
              x={minimapData.viewRect.x}
              y={minimapData.viewRect.y}
              width={Math.max(8, minimapData.viewRect.w)}
              height={Math.max(6, minimapData.viewRect.h)}
              className="ps-minimap-viewport"
            />
          </svg>
        )}
      </div>

      {/* Right-Click Canvas / Node Context Menu */}
      {contextMenu && (() => {
        const targetNode = contextMenu.nodeId ? nodeMap.get(contextMenu.nodeId) : null;
        const targetExec = targetNode ? nodeMeta[targetNode.id] : undefined;
        const canInspectTarget = Boolean(
          targetNode && targetExec?.status === "done" && Array.isArray(nodeTracks[targetNode.id])
        );
        const actionIds =
          targetNode && selectedSet.has(targetNode.id) && selectedNodeIds.length > 0
            ? selectedNodeIds
            : targetNode
            ? [targetNode.id]
            : [];
        const closeAndRun = (fn: () => void) => {
          setContextMenu(null);
          fn();
          viewportRef.current?.focus({ preventScroll: true });
        };

        return (
          <div
            className="ps-context-menu"
            role="menu"
            style={{ insetInlineStart: `${contextMenu.x}px`, insetBlockStart: `${contextMenu.y}px` }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            {targetNode ? (
              <>
                {canInspectTarget && (
                  <button
                    type="button"
                    role="menuitem"
                    className="ps-context-item"
                    onClick={() => closeAndRun(() => onInspectNode(targetNode.id))}
                  >
                    <span>{t.contextMenu.inspectTracks}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  onClick={() => closeAndRun(() => onDuplicateNodes(actionIds))}
                >
                  <span>{t.contextMenu.duplicate}</span>
                  <kbd className="ps-context-kbd">Alt+D</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  onClick={() => closeAndRun(() => onDisconnectNode(targetNode.id))}
                >
                  <span>{t.contextMenu.disconnectEdges}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item is-danger"
                  onClick={() => closeAndRun(() => onDeleteNodes(actionIds))}
                >
                  <span>{t.contextMenu.delete}</span>
                  <kbd className="ps-context-kbd">Del</kbd>
                </button>
                <div className="ps-context-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  disabled={!canUndo}
                  onClick={() => closeAndRun(onUndo)}
                >
                  <span>{t.contextMenu.undo}</span>
                  <kbd className="ps-context-kbd">Alt+Z / U</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  disabled={!canRedo}
                  onClick={() => closeAndRun(onRedo)}
                >
                  <span>{t.contextMenu.redo}</span>
                  <kbd className="ps-context-kbd">Alt+Y</kbd>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  disabled={!canUndo}
                  onClick={() => closeAndRun(onUndo)}
                >
                  <span>{t.contextMenu.undo}</span>
                  <kbd className="ps-context-kbd">Alt+Z / U</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  disabled={!canRedo}
                  onClick={() => closeAndRun(onRedo)}
                >
                  <span>{t.contextMenu.redo}</span>
                  <kbd className="ps-context-kbd">Alt+Y</kbd>
                </button>
                <div className="ps-context-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  onClick={() => closeAndRun(onOpenSearch)}
                >
                  <span>{t.contextMenu.searchNodes}</span>
                  <kbd className="ps-context-kbd">Alt+F</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  onClick={() => closeAndRun(onAutoLayout)}
                >
                  <span>{t.contextMenu.autoLayout}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ps-context-item"
                  onClick={() => closeAndRun(fitView)}
                >
                  <span>{t.contextMenu.fitView}</span>
                </button>
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
}
