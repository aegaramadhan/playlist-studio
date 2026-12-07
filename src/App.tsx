import SpicetifyReact from "react";
import {
  CopyIcon,
  FolderIcon,
  HelpIcon,
  LayoutIcon,
  PlayIcon,
  RedoIcon,
  SaveIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
  UndoIcon,
} from "./components/Icons";
import {
  AddToExistingPlaylistsModal,
  ConfirmDialog,
  HelpModal,
  InspectNodeModal,
  SavePlaylistModal,
  SaveWorkflowModal,
  SettingsModal,
  WorkflowLibraryModal,
} from "./components/Modals";
import { NodeCanvas } from "./components/NodeCanvas";
import { NodeInspector } from "./components/NodeInspector";
import { ResultView } from "./components/ResultView";
import { executeWorkflow } from "./engine";
import { fmt, getNodeMeta, getT } from "./i18n";
import {
  addTracksToQueue,
  createPlaylistWithTracks,
  getTrackSummariesByUris,
  playTrackList,
  previewPlaylistUpdate,
  resolveEntitySummary,
  updateExistingPlaylist,
} from "./spotifyApi";
import {
  createDefaultNodeData,
  getStarterTemplates,
  loadActiveCanvas,
  loadSavedWorkflows,
  loadSettings,
  persistSavedWorkflows,
  saveActiveCanvas,
  saveSettings,
} from "./storage";
import type {
  Language,
  NodeExecutionMeta,
  NodeType,
  PendingPlaylistPlan,
  PlaylistTargetRef,
  SavedWorkflow,
  StudioEdge,
  StudioNode,
  TrackItem,
} from "./types";

const React = SpicetifyReact;
const { useCallback, useEffect, useMemo, useRef, useState } = React;

type GraphSnapshot = {
  nodes: StudioNode[];
  edges: StudioEdge[];
};

function notify(msg: string, isError = false) {
  if (typeof Spicetify !== "undefined" && Spicetify?.showNotification) {
    Spicetify.showNotification(msg, isError, 3000);
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function autoArrangeNodes(nodes: StudioNode[], edges: StudioEdge[]): StudioNode[] {
  if (nodes.length === 0) return nodes;
  const depth = new Map<string, number>();
  const parents = new Map<string, string[]>();
  for (const n of nodes) {
    depth.set(n.id, 0);
    parents.set(n.id, []);
  }
  for (const e of edges) {
    if (parents.has(e.target) && depth.has(e.source)) {
      parents.get(e.target)!.push(e.source);
    }
  }

  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false;
    for (const n of nodes) {
      const ps = parents.get(n.id) || [];
      if (ps.length > 0) {
        const nextD = Math.max(...ps.map((p) => (depth.get(p) ?? 0) + 1));
        if (nextD > (depth.get(n.id) ?? 0)) {
          depth.set(n.id, nextD);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  const columns = new Map<number, StudioNode[]>();
  for (const n of nodes) {
    const col = depth.get(n.id) ?? 0;
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col)!.push(n);
  }

  const posMap = new Map<string, { x: number; y: number }>();
  for (const [col, colNodes] of columns.entries()) {
    colNodes.sort((a, b) => a.position.y - b.position.y);
    colNodes.forEach((n, rowIdx) => {
      posMap.set(n.id, {
        x: 48 + col * 280,
        y: 48 + rowIdx * 124,
      });
    });
  }

  return nodes.map((n) => ({
    ...n,
    position: posMap.get(n.id) ?? n.position,
  }));
}

export default function App() {
  const [settings, setSettings] = useState(() => loadSettings());
  const lang: Language = settings.language;
  const t = getT(lang);

  const initialCanvas = useMemo(() => {
    const active = loadActiveCanvas();
    if (active) return active;
    const starter = getStarterTemplates(settings.language)[0];
    return {
      name: starter.name,
      nodes: starter.nodes,
      edges: starter.edges,
    };
  }, []);

  const [tab, setTab] = useState<"editor" | "result">("editor");
  const [workflowName, setWorkflowName] = useState(initialCanvas.name);
  const [nodes, setNodes] = useState<StudioNode[]>(initialCanvas.nodes);
  const [edges, setEdges] = useState<StudioEdge[]>(initialCanvas.edges);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const selectedIdsRef = useRef(selectedNodeIds);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  selectedIdsRef.current = selectedNodeIds;

  const [undoStack, setUndoStack] = useState<GraphSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<GraphSnapshot[]>([]);
  const undoStackRef = useRef<GraphSnapshot[]>(undoStack);
  const redoStackRef = useRef<GraphSnapshot[]>(redoStack);
  const lastShortcutRef = useRef<{ cmd: string; source: string; at: number } | null>(null);
  const lastEditUndoRef = useRef<{ nodeId: string; at: number } | null>(null);
  undoStackRef.current = undoStack;
  redoStackRef.current = redoStack;

  const pushHistory = useCallback(() => {
    const snap: GraphSnapshot = {
      nodes: structuredClone(nodesRef.current),
      edges: structuredClone(edgesRef.current),
    };
    const nextUndo = [...undoStackRef.current.slice(-39), snap];
    undoStackRef.current = nextUndo;
    redoStackRef.current = [];
    setUndoStack(nextUndo);
    setRedoStack([]);
  }, []);

  const [isRunning, setIsRunning] = useState(false);
  const [nodeMeta, setNodeMeta] = useState<Record<string, NodeExecutionMeta>>({});
  const [nodeTracks, setNodeTracks] = useState<Record<string, TrackItem[]>>({});
  const [resultTracks, setResultTracks] = useState<TrackItem[]>([]);
  const [pendingPlans, setPendingPlans] = useState<PendingPlaylistPlan[]>([]);
  const [applyingNodeId, setApplyingNodeId] = useState<string | null>(null);
  const [applyingAllPlans, setApplyingAllPlans] = useState(false);
  const [inspectNodeId, setInspectNodeId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const [savedWorkflows, setSavedWorkflows] = useState<SavedWorkflow[]>(() => loadSavedWorkflows());

  const [saveWfOpen, setSaveWfOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [savePlOpen, setSavePlOpen] = useState(false);
  const [addExistingOpen, setAddExistingOpen] = useState(false);
  const [modalTargetTracks, setModalTargetTracks] = useState<TrackItem[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  useEffect(() => {
    saveActiveCanvas(workflowName, nodes, edges);
  }, [workflowName, nodes, edges]);

  // Auto-hydrate any previously dropped selectedTracks that only stored raw IDs
  useEffect(() => {
    const unresolved = new Set<string>();
    for (const n of nodes) {
      if (n.type !== "selectedTracks") continue;
      const tracks = (n.data as StudioNode<"selectedTracks">["data"]).tracks || [];
      for (const tr of tracks) {
        const tail = tr.uri.split(":").pop();
        if (!tr.subtitle || tr.name === tail) {
          unresolved.add(tr.uri);
        }
      }
    }
    if (unresolved.size === 0) return;

    let cancelled = false;
    getTrackSummariesByUris(Array.from(unresolved)).then((resolved) => {
      if (cancelled) return;
      const byUri = new Map(resolved.map((r) => [r.uri, r]));
      setNodes((prev) =>
        prev.map((n) => {
          if (n.type !== "selectedTracks") return n;
          const tracks = (n.data as StudioNode<"selectedTracks">["data"]).tracks || [];
          let changed = false;
          const nextTracks = tracks.map((tr) => {
            const fresh = byUri.get(tr.uri);
            if (fresh && (fresh.name !== tr.name || fresh.subtitle !== tr.subtitle || fresh.image !== tr.image)) {
              changed = true;
              return fresh;
            }
            return tr;
          });
          return changed ? { ...n, data: { tracks: nextTracks } } : n;
        })
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedNode = useMemo(
    () => (selectedNodeIds.length === 1 ? nodes.find((n) => n.id === selectedNodeIds[0]) ?? null : null),
    [nodes, selectedNodeIds]
  );

  const handleUndo = useCallback(() => {
    const prevUndo = undoStackRef.current;
    if (prevUndo.length === 0) return;
    const last = prevUndo[prevUndo.length - 1];
    const currentSnap: GraphSnapshot = {
      nodes: structuredClone(nodesRef.current),
      edges: structuredClone(edgesRef.current),
    };
    const nextUndo = prevUndo.slice(0, -1);
    const nextRedo = [...redoStackRef.current.slice(-39), currentSnap];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setNodes(last.nodes);
    setEdges(last.edges);
    setSelectedNodeIds([]);
  }, []);

  const handleRedo = useCallback(() => {
    const prevRedo = redoStackRef.current;
    if (prevRedo.length === 0) return;
    const nextSnap = prevRedo[prevRedo.length - 1];
    const currentSnap: GraphSnapshot = {
      nodes: structuredClone(nodesRef.current),
      edges: structuredClone(edgesRef.current),
    };
    const nextRedo = prevRedo.slice(0, -1);
    const nextUndo = [...undoStackRef.current.slice(-39), currentSnap];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setNodes(nextSnap.nodes);
    setEdges(nextSnap.edges);
    setSelectedNodeIds([]);
  }, []);

  const handleAddNode = useCallback(
    (type: NodeType, position?: { x: number; y: number }) => {
      pushHistory();
      const id = makeId("node");
      const newNode: StudioNode = {
        id,
        type,
        position: position ?? { x: 160, y: 120 },
        data: createDefaultNodeData(type),
      };
      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeIds([id]);
    },
    [pushHistory]
  );

  const handleMoveNodes = useCallback((updates: { id: string; position: { x: number; y: number } }[]) => {
    if (updates.length === 0) return;
    const map = new Map(updates.map((u) => [u.id, u.position]));
    setNodes((prev) =>
      prev.map((n) => {
        const nextPos = map.get(n.id);
        return nextPos ? { ...n, position: nextPos } : n;
      })
    );
  }, []);

  const handleChangeNodeData = useCallback(
    (nodeId: string, patch: Record<string, any>, recordHistory?: boolean) => {
      const now = performance.now();
      const last = lastEditUndoRef.current;
      if (recordHistory === true) {
        pushHistory();
        lastEditUndoRef.current = null;
      } else if (recordHistory !== false) {
        if (!last || last.nodeId !== nodeId || now - last.at > 1500) {
          pushHistory();
        }
        lastEditUndoRef.current = { nodeId, at: now };
      }
      setNodes((prev) =>
        prev.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } as any } : n))
      );
      setPendingPlans((prev) => (prev.some((p) => p.nodeId === nodeId) ? prev.filter((p) => p.nodeId !== nodeId) : prev));
    },
    [pushHistory]
  );

  const handleConnect = useCallback(
    (sourceId: string, targetId: string, targetHandle: "in" | "a" | "b") => {
      const exists = edgesRef.current.some(
        (e) => e.source === sourceId && e.target === targetId && e.targetHandle === targetHandle
      );
      if (exists) return;
      pushHistory();
      setEdges((prev) => [
        ...prev,
        {
          id: makeId("edge"),
          source: sourceId,
          target: targetId,
          sourceHandle: "out",
          targetHandle,
        },
      ]);
    },
    [pushHistory]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      pushHistory();
      setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    },
    [pushHistory]
  );

  const handleDisconnectNode = useCallback(
    (nodeId: string) => {
      pushHistory();
      setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    },
    [pushHistory]
  );

  const handleDeleteNodes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      pushHistory();
      setNodes((prev) => prev.filter((n) => !idSet.has(n.id)));
      setEdges((prev) => prev.filter((e) => !idSet.has(e.source) && !idSet.has(e.target)));
      setSelectedNodeIds((prev) => prev.filter((id) => !idSet.has(id)));
    },
    [pushHistory]
  );

  const handleDuplicateNodes = useCallback(
    (ids?: string[]) => {
      const targetIds = ids && ids.length > 0 ? ids : selectedIdsRef.current;
      if (targetIds.length === 0) return;
      const idSet = new Set(targetIds);
      const selected = nodesRef.current.filter((n) => idSet.has(n.id));
      if (selected.length === 0) return;

      pushHistory();
      const idMap = new Map<string, string>();
      const clones: StudioNode[] = selected.map((n) => {
        const nextId = makeId("node");
        idMap.set(n.id, nextId);
        return {
          ...structuredClone(n),
          id: nextId,
          position: { x: n.position.x + 28, y: n.position.y + 28 },
        };
      });

      const clonedEdges: StudioEdge[] = edgesRef.current
        .filter((e) => idMap.has(e.source) && idMap.has(e.target))
        .map((e) => ({
          ...e,
          id: makeId("edge"),
          source: idMap.get(e.source)!,
          target: idMap.get(e.target)!,
        }));

      setNodes((prev) => [...prev, ...clones]);
      if (clonedEdges.length > 0) {
        setEdges((prev) => [...prev, ...clonedEdges]);
      }
      setSelectedNodeIds(clones.map((c) => c.id));
    },
    [pushHistory]
  );

  // Editor keyboard shortcuts:
  // 1) window + document capture-phase keydown listeners (run before Spotify's handlers)
  // 2) Spicetify.Platform.ControlMessageAPI (one getEvents() per command because Spotify's
  //    ControlMessageEvents only subscribes to Cosmos on the first addListener call)
  // 3) Spicetify.Mousetrap fallback with clean save/restore of prior bindings
  useEffect(() => {
    if (tab !== "editor") return;

    const NON_TEXT_INPUT_TYPES = new Set([
      "checkbox",
      "radio",
      "range",
      "button",
      "submit",
      "reset",
      "color",
      "file",
    ]);

    const isTextFieldFocused = () => {
      const active = document.activeElement;
      if (!active) return false;
      const tag = active.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return true;
      if (tag === "INPUT") {
        const type = ((active as HTMLInputElement).type || "text").toLowerCase();
        return !NON_TEXT_INPUT_TYPES.has(type);
      }
      return (active as HTMLElement).isContentEditable === true;
    };

    const hasOpenStudioDialog = () =>
      Boolean(document.querySelector("#playlist-studio dialog[open]"));

    const runCommand = (
      cmd: "undo" | "redo" | "duplicate" | "search" | "deleteSelected",
      source: "keyboard" | "desktop" | "mousetrap"
    ) => {
      if (hasOpenStudioDialog()) return false;
      if (cmd !== "search" && isTextFieldFocused()) return false;

      const now = performance.now();
      const last = lastShortcutRef.current;
      if (last && last.cmd === cmd && last.source !== source && now - last.at <= 100) {
        lastShortcutRef.current = null;
        return true;
      }
      lastShortcutRef.current = { cmd, source, at: now };

      if (cmd === "undo") {
        handleUndo();
      } else if (cmd === "redo") {
        handleRedo();
      } else if (cmd === "duplicate") {
        handleDuplicateNodes();
      } else if (cmd === "search") {
        setSearchOpen((prev) => !prev);
      } else if (cmd === "deleteSelected") {
        const ids = selectedIdsRef.current;
        if (ids.length > 0) handleDeleteNodes(ids);
      }
      return true;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (hasOpenStudioDialog()) return;

      const key = (e.key || "").toLowerCase();
      const code = e.code || "";
      const keyCode = e.keyCode || e.which || 0;

      if (
        (e.key === "Delete" || e.key === "Backspace" || keyCode === 46 || keyCode === 8) &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        if (!isTextFieldFocused() && selectedIdsRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          runCommand("deleteSelected", "keyboard");
        }
        return;
      }

      // Single-key Undo ('U') when focused on canvas / non-text element
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        (key === "u" || code === "KeyU" || keyCode === 85) &&
        !isTextFieldFocused()
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        runCommand("undo", "keyboard");
        return;
      }

      // Safe Alt shortcuts (bypass Spotify/CEF native Ctrl+Z / Ctrl+F interception)
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (key === "f" || code === "KeyF" || keyCode === 70) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          runCommand("search", "keyboard");
          return;
        }
        if (isTextFieldFocused()) return;
        if ((key === "z" || code === "KeyZ" || keyCode === 90) && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          runCommand("undo", "keyboard");
        } else if (
          key === "y" ||
          code === "KeyY" ||
          keyCode === 89 ||
          ((key === "z" || code === "KeyZ" || keyCode === 90) && e.shiftKey)
        ) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          runCommand("redo", "keyboard");
        } else if (key === "d" || code === "KeyD" || keyCode === 68) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          runCommand("duplicate", "keyboard");
        }
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;

      if (key === "f" || code === "KeyF" || keyCode === 70) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        runCommand("search", "keyboard");
        return;
      }

      if (isTextFieldFocused()) return;

      if ((key === "z" || code === "KeyZ" || keyCode === 90) && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        runCommand("undo", "keyboard");
      } else if (
        key === "y" ||
        code === "KeyY" ||
        keyCode === 89 ||
        ((key === "z" || code === "KeyZ" || keyCode === 90) && e.shiftKey)
      ) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        runCommand("redo", "keyboard");
      } else if (key === "d" || code === "KeyD" || keyCode === 68) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        runCommand("duplicate", "keyboard");
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keydown", onKeyDown, true);

    // ControlMessageAPI (with retry if Platform/Registry initializes asynchronously)
    const unsubs: Array<() => void> = [];
    let disposed = false;
    let retryTimer: number | null = null;
    let enabledFilterMenu = false;
    let attachedCtrlApi: any = null;

    const attachControlMessages = (attempt = 0) => {
      if (disposed) return;
      try {
        const spPlatform = typeof Spicetify !== "undefined" ? (Spicetify as any).Platform : null;
        const ctrlApi =
          spPlatform?.ControlMessageAPI ??
          spPlatform?.Registry?.resolve?.(Symbol.for("ControlMessageAPI"));
        if (!ctrlApi?.getEvents) {
          if (attempt < 20) {
            retryTimer = window.setTimeout(() => attachControlMessages(attempt + 1), 150);
          }
          return;
        }
        attachedCtrlApi = ctrlApi;
        try {
          ctrlApi.enableMenuItem?.("enable_filter_item");
          enabledFilterMenu = true;
        } catch {
          // ignore if unavailable
        }
        const bindings: Array<[string, "undo" | "redo" | "search" | "deleteSelected"]> = [
          ["undo", "undo"],
          ["redo", "redo"],
          ["filter", "search"],
          ["delete", "deleteSelected"],
        ];
        for (const [msgType, cmd] of bindings) {
          const events = ctrlApi.getEvents();
          const unsub = events?.addListener?.(
            "message",
            (ev: any) => {
              if (ev?.data?.type === msgType || ev?.type === msgType) {
                runCommand(cmd, "desktop");
              }
            },
            { type: msgType }
          );
          if (typeof unsub === "function") unsubs.push(unsub);
        }
      } catch {
        // ControlMessageAPI unavailable in non-desktop environments
      }
    };
    attachControlMessages(0);

    // Mousetrap fallback (preserves any prior Spotify bindings on cleanup)
    const mtRestores: Array<() => void> = [];
    try {
      const mt = typeof Spicetify !== "undefined" ? (Spicetify as any).Mousetrap : null;
      if (mt?.bind) {
        const mtBindings: Array<[string, string, "undo" | "redo" | "duplicate" | "search"]> = [
          ["mod+z", "z", "undo"],
          ["mod+y", "y", "redo"],
          ["mod+shift+z", "z", "redo"],
          ["mod+d", "d", "duplicate"],
          ["mod+f", "f", "search"],
        ];
        for (const [combo, baseKey, cmd] of mtBindings) {
          const prevList = Array.isArray(mt._callbacks?.[baseKey])
            ? mt._callbacks[baseKey].filter((c: any) => c.combo === combo && c.action === "keydown")
            : [];
          const prevDirect = mt._directMap?.[`${combo}:keydown`];
          mt.bind(
            combo,
            (e: KeyboardEvent) => {
              const handled = runCommand(cmd, "mousetrap");
              if (handled) return false;
              if (typeof prevDirect === "function") return prevDirect(e, combo);
              return undefined;
            },
            "keydown"
          );
          mtRestores.push(() => {
            try {
              if (Array.isArray(mt._callbacks?.[baseKey])) {
                mt._callbacks[baseKey] = mt._callbacks[baseKey].filter(
                  (c: any) => !(c.combo === combo && c.action === "keydown")
                );
                if (prevList.length > 0) {
                  mt._callbacks[baseKey].push(...prevList);
                }
              }
              if (mt._directMap) {
                if (typeof prevDirect === "function") {
                  mt._directMap[`${combo}:keydown`] = prevDirect;
                } else {
                  delete mt._directMap[`${combo}:keydown`];
                }
              }
            } catch {
              // ignore
            }
          });
        }
      }
    } catch {
      // ignore
    }

    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      if (enabledFilterMenu && attachedCtrlApi?.disableMenuItem) {
        try {
          attachedCtrlApi.disableMenuItem("enable_filter_item");
        } catch {
          // ignore
        }
      }
      for (const unsub of unsubs) {
        try {
          unsub();
        } catch {
          // ignore
        }
      }
      for (const restore of mtRestores) restore();
    };
  }, [tab, handleUndo, handleRedo, handleDuplicateNodes, handleDeleteNodes]);

  const handleDropExternal = useCallback(
    (uris: string[], position: { x: number; y: number }, targetNodeId?: string) => {
      const trackUris = uris.filter((u) => u.startsWith("spotify:track:"));
      if (trackUris.length > 0) {
        const placeholders = trackUris.map((uri) => ({
          uri,
          name: lang === "id" ? "Memuat info lagu..." : "Loading track...",
        }));

        const targetNode = targetNodeId ? nodesRef.current.find((n) => n.id === targetNodeId) : null;
        let destNodeId: string;
        pushHistory();

        if (targetNode && targetNode.type === "selectedTracks") {
          destNodeId = targetNode.id;
          setNodes((prev) =>
            prev.map((n) => {
              if (n.id !== targetNode.id) return n;
              const existing = (n.data as StudioNode<"selectedTracks">["data"]).tracks || [];
              const seen = new Set(existing.map((tr) => tr.uri));
              const added = placeholders.filter((s) => !seen.has(s.uri));
              return { ...n, data: { tracks: [...existing, ...added] } };
            })
          );
        } else {
          destNodeId = makeId("node");
          const newNode: StudioNode<"selectedTracks"> = {
            id: destNodeId,
            type: "selectedTracks",
            position,
            data: { tracks: placeholders },
          };
          setNodes((prev) => [...prev, newNode]);
        }
        setSelectedNodeIds([destNodeId]);

        // Resolve metadata asynchronously so drop feels instantaneous (0ms)
        getTrackSummariesByUris(trackUris).then((summaries) => {
          const byUri = new Map(summaries.map((s) => [s.uri, s]));
          setNodes((prev) =>
            prev.map((n) => {
              if (n.id !== destNodeId || n.type !== "selectedTracks") return n;
              const current = (n.data as StudioNode<"selectedTracks">["data"]).tracks || [];
              return {
                ...n,
                data: {
                  tracks: current.map((tr) => byUri.get(tr.uri) ?? tr),
                },
              };
            })
          );
        });
        return;
      }

      let offsetStep = 0;
      let handledAny = false;
      const hasSupported = uris.some(
        (u) =>
          u.includes(":collection") ||
          u.startsWith("spotify:playlist:") ||
          u.startsWith("spotify:album:") ||
          u.startsWith("spotify:artist:")
      );
      if (hasSupported) pushHistory();

      for (const uri of uris) {
        const pos = { x: position.x + offsetStep * 28, y: position.y + offsetStep * 28 };
        if (uri.includes(":collection")) {
          const id = makeId("node");
          setNodes((prev) => [
            ...prev,
            { id, type: "likedSongs", position: pos, data: createDefaultNodeData("likedSongs") },
          ]);
          setSelectedNodeIds([id]);
          offsetStep++;
          handledAny = true;
        } else if (uri.startsWith("spotify:playlist:")) {
          const id = makeId("node");
          setNodes((prev) => [
            ...prev,
            {
              id,
              type: "playlist",
              position: pos,
              data: { playlistUri: uri, playlistName: "Loading..." },
            },
          ]);
          setSelectedNodeIds([id]);
          offsetStep++;
          handledAny = true;
          resolveEntitySummary(uri).then((meta) => {
            setNodes((prev) =>
              prev.map((n) =>
                n.id === id
                  ? { ...n, data: { playlistUri: uri, playlistName: meta.name, playlistImage: meta.image } }
                  : n
              )
            );
          });
        } else if (uri.startsWith("spotify:album:")) {
          const id = makeId("node");
          setNodes((prev) => [
            ...prev,
            {
              id,
              type: "album",
              position: pos,
              data: { albumUri: uri, albumName: "Loading..." },
            },
          ]);
          setSelectedNodeIds([id]);
          offsetStep++;
          handledAny = true;
          resolveEntitySummary(uri).then((meta) => {
            setNodes((prev) =>
              prev.map((n) =>
                n.id === id
                  ? { ...n, data: { albumUri: uri, albumName: meta.name, albumImage: meta.image } }
                  : n
              )
            );
          });
        } else if (uri.startsWith("spotify:artist:")) {
          const id = makeId("node");
          setNodes((prev) => [
            ...prev,
            {
              id,
              type: "artist",
              position: pos,
              data: { artistUri: uri, artistName: "Loading...", mode: "top" },
            },
          ]);
          setSelectedNodeIds([id]);
          offsetStep++;
          handledAny = true;
          resolveEntitySummary(uri).then((meta) => {
            setNodes((prev) =>
              prev.map((n) =>
                n.id === id
                  ? { ...n, data: { ...(n.data as any), artistUri: uri, artistName: meta.name, artistImage: meta.image } }
                  : n
              )
            );
          });
        }
      }

      if (!handledAny && uris.length > 0) {
        notify(t.notifications.unsupportedDrop, true);
      }
    },
    [lang, nodes, pushHistory, t.notifications.unsupportedDrop]
  );

  const handleExecute = async () => {
    if (isRunning) return;
    if (nodes.length === 0) {
      notify(t.notifications.noOutput, true);
      return;
    }

    setIsRunning(true);
    setNodeMeta({});
    setNodeTracks({});
    setPendingPlans([]);
    try {
      const res = await executeWorkflow(nodes, edges, (id, meta) => {
        setNodeMeta((prev) => ({ ...prev, [id]: meta }));
      });
      setNodeTracks(res.nodeTracks);
      setResultTracks(res.tracks);

      const addNodes = nodes.filter(
        (n): n is StudioNode<"addToPlaylist"> =>
          n.type === "addToPlaylist" && ((n.data as StudioNode<"addToPlaylist">["data"]).targets?.length || 0) > 0
      );

      if (addNodes.length > 0) {
        const builtPlans = await Promise.all(
          addNodes.map(async (node): Promise<PendingPlaylistPlan> => {
            const d = node.data;
            const incoming = res.nodeTracks[node.id] || [];
            const uris = incoming.map((tr) => tr.uri);
            const playlists = await Promise.all(
              d.targets.map(async (target) => {
                try {
                  const preview = await previewPlaylistUpdate(
                    target.uri,
                    uris,
                    d.mode,
                    d.skipDuplicates
                  );
                  return {
                    uri: target.uri,
                    name: target.name,
                    image: target.image,
                    existingCount: preview.existingCount,
                    toAddCount: preview.toAddCount,
                    skippedCount: preview.skippedCount,
                    applied: false,
                  };
                } catch (err: any) {
                  return {
                    uri: target.uri,
                    name: target.name,
                    image: target.image,
                    existingCount: 0,
                    toAddCount: uris.length,
                    skippedCount: 0,
                    applied: false,
                    error: err?.message,
                  };
                }
              })
            );
            return {
              nodeId: node.id,
              nodeTitle: getNodeMeta(lang, node.type).title,
              mode: d.mode,
              skipDuplicates: d.skipDuplicates,
              tracks: incoming,
              playlists,
            };
          })
        );
        setPendingPlans(builtPlans);
      }

      notify(fmt(t.notifications.executed, { n: res.tracks.length }));
      setTab("result");
    } catch (err: any) {
      const msg =
        err?.message === "CYCLE_DETECTED"
          ? t.notifications.cycleError
          : err?.message === "NO_NODES"
          ? t.notifications.noOutput
          : fmt(t.notifications.execError, { err: err?.message || "Unknown" });
      notify(msg, true);
    } finally {
      setIsRunning(false);
    }
  };

  const handleSaveWorkflow = (name: string, description: string) => {
    const today = new Date().toISOString().slice(0, 10);
    const entry: SavedWorkflow = {
      id: makeId("wf"),
      name,
      description: description || undefined,
      updatedAt: today,
      nodes,
      edges,
    };
    const next = [entry, ...savedWorkflows];
    setSavedWorkflows(next);
    persistSavedWorkflows(next);
    setWorkflowName(name);
    notify(fmt(t.notifications.workflowSaved, { name }));
  };

  const handleLoadWorkflow = (wf: SavedWorkflow) => {
    pushHistory();
    setWorkflowName(wf.name);
    setNodes(structuredClone(wf.nodes));
    setEdges(structuredClone(wf.edges));
    setSelectedNodeIds([]);
    setNodeMeta({});
    setNodeTracks({});
    setPendingPlans([]);
    setTab("editor");
    notify(fmt(t.notifications.workflowLoaded, { name: wf.name }));
  };

  const handleDeleteSavedWorkflow = (id: string) => {
    const next = savedWorkflows.filter((w) => w.id !== id);
    setSavedWorkflows(next);
    persistSavedWorkflows(next);
    notify(t.notifications.workflowDeleted);
  };

  const handleExportCurrent = () => {
    const payload: SavedWorkflow = {
      id: makeId("export"),
      name: workflowName || "Playlist Studio Workflow",
      updatedAt: new Date().toISOString().slice(0, 10),
      nodes,
      edges,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(workflowName || "workflow").replace(/[^a-z0-9-_]+/gi, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (raw: string) => {
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.nodes) || !Array.isArray(parsed?.edges)) {
        throw new Error("Invalid structure");
      }
      const imported: SavedWorkflow = {
        id: makeId("imp"),
        name: typeof parsed.name === "string" && parsed.name ? parsed.name : "Imported Workflow",
        description: typeof parsed.description === "string" ? parsed.description : undefined,
        updatedAt: new Date().toISOString().slice(0, 10),
        nodes: parsed.nodes,
        edges: parsed.edges,
      };
      const next = [imported, ...savedWorkflows];
      setSavedWorkflows(next);
      persistSavedWorkflows(next);
      handleLoadWorkflow(imported);
      notify(t.notifications.imported);
    } catch {
      notify(t.notifications.importFailed, true);
    }
  };

  const handlePlayTracks = async (tracksToPlay: TrackItem[], startUri?: string) => {
    if (tracksToPlay.length === 0) {
      notify(t.notifications.nothingToPlay, true);
      return;
    }
    try {
      await playTrackList(
        tracksToPlay.map((tr) => tr.uri),
        startUri
      );
      notify(fmt(t.notifications.playing, { n: tracksToPlay.length }));
    } catch (err: any) {
      notify(err?.message || "Playback failed", true);
    }
  };

  const handleAddToQueue = async (tracksToQueue: TrackItem[]) => {
    if (tracksToQueue.length === 0) {
      notify(t.notifications.nothingToPlay, true);
      return;
    }
    try {
      await addTracksToQueue(tracksToQueue.map((tr) => tr.uri));
      notify(fmt(t.notifications.queued, { n: Math.min(100, tracksToQueue.length) }));
    } catch (err: any) {
      notify(err?.message || "Queue failed", true);
    }
  };

  const handleSaveNewPlaylist = async (name: string) => {
    const target = modalTargetTracks.length > 0 ? modalTargetTracks : resultTracks;
    try {
      await createPlaylistWithTracks(
        name,
        target.map((tr) => tr.uri)
      );
      notify(fmt(t.notifications.playlistCreated, { name, n: target.length }));
    } catch (err: any) {
      notify(fmt(t.notifications.playlistError, { err: err?.message || "Unknown" }), true);
    }
  };

  const applyTargetsBatch = async (
    targets: { uri: string; name: string }[],
    uris: string[],
    mode: "append" | "replace",
    skipDupes: boolean
  ): Promise<{ totalAdded: number; totalSkipped: number; updatedCount: number }> => {
    let totalAdded = 0;
    let totalSkipped = 0;
    let updatedCount = 0;
    for (const target of targets) {
      const res = await updateExistingPlaylist(target.uri, uris, mode, skipDupes);
      totalAdded += res.added;
      totalSkipped += res.skipped;
      updatedCount += 1;
    }
    return { totalAdded, totalSkipped, updatedCount };
  };

  const handleBatchUpdateExistingPlaylists = async (
    targets: PlaylistTargetRef[],
    mode: "append" | "replace",
    skipDupes: boolean
  ) => {
    const targetTracks = modalTargetTracks.length > 0 ? modalTargetTracks : resultTracks;
    if (targetTracks.length === 0 || targets.length === 0) return;
    try {
      const { totalAdded, totalSkipped, updatedCount } = await applyTargetsBatch(
        targets,
        targetTracks.map((tr) => tr.uri),
        mode,
        skipDupes
      );
      notify(
        fmt(t.notifications.playlistsBatchUpdated, {
          count: updatedCount,
          added: totalAdded,
          skipped: totalSkipped,
        })
      );
    } catch (err: any) {
      notify(fmt(t.notifications.playlistError, { err: err?.message || "Unknown" }), true);
    }
  };

  const handleApplyPendingPlan = async (nodeId: string) => {
    const plan = pendingPlans.find((p) => p.nodeId === nodeId);
    if (!plan) return;
    const unapplied = plan.playlists.filter((p) => !p.applied);
    if (unapplied.length === 0) return;

    setApplyingNodeId(nodeId);
    try {
      const { totalAdded, totalSkipped, updatedCount } = await applyTargetsBatch(
        unapplied,
        plan.tracks.map((tr) => tr.uri),
        plan.mode,
        plan.skipDuplicates
      );
      setPendingPlans((prev) =>
        prev.map((p) =>
          p.nodeId === nodeId
            ? {
                ...p,
                playlists: p.playlists.map((pl) => ({ ...pl, applied: true })),
              }
            : p
        )
      );
      notify(
        fmt(t.notifications.playlistsBatchUpdated, {
          count: updatedCount,
          added: totalAdded,
          skipped: totalSkipped,
        })
      );
    } catch (err: any) {
      notify(fmt(t.notifications.playlistError, { err: err?.message || "Unknown" }), true);
    } finally {
      setApplyingNodeId(null);
    }
  };

  const handleApplyAllPendingPlans = async () => {
    const unappliedPlans = pendingPlans.filter((p) => p.playlists.some((pl) => !pl.applied));
    if (unappliedPlans.length === 0) return;

    setApplyingAllPlans(true);
    let totalAdded = 0;
    let totalSkipped = 0;
    let updatedCount = 0;
    try {
      for (const plan of unappliedPlans) {
        const unapplied = plan.playlists.filter((pl) => !pl.applied);
        const res = await applyTargetsBatch(
          unapplied,
          plan.tracks.map((tr) => tr.uri),
          plan.mode,
          plan.skipDuplicates
        );
        totalAdded += res.totalAdded;
        totalSkipped += res.totalSkipped;
        updatedCount += res.updatedCount;
      }
      setPendingPlans((prev) =>
        prev.map((p) => ({
          ...p,
          playlists: p.playlists.map((pl) => ({ ...pl, applied: true })),
        }))
      );
      notify(
        fmt(t.notifications.playlistsBatchUpdated, {
          count: updatedCount,
          added: totalAdded,
          skipped: totalSkipped,
        })
      );
    } catch (err: any) {
      notify(fmt(t.notifications.playlistError, { err: err?.message || "Unknown" }), true);
    } finally {
      setApplyingAllPlans(false);
    }
  };

  return (
    <div id="playlist-studio" className={`ps-app ps-mode-${tab}`}>
      {/* Top Floating HUD Toolbar */}
      <header className={`ps-topbar ${tab === "editor" ? "is-floating" : ""}`}>
        <div className="ps-topbar-left">
          <div className="ps-tabs" role="tablist" aria-label={t.appName}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "editor"}
              className={`ps-tab-btn ${tab === "editor" ? "is-active" : ""}`}
              onClick={() => setTab("editor")}
            >
              {t.tabs.editor}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "result"}
              className={`ps-tab-btn ${tab === "result" ? "is-active" : ""}`}
              onClick={() => setTab("result")}
            >
              <span>{t.tabs.result}</span>
              {resultTracks.length > 0 && (
                <span className="ps-tab-count">{resultTracks.length}</span>
              )}
            </button>
          </div>

          <input
            type="text"
            className="ps-workflow-name-input"
            aria-label={t.toolbar.workflowPlaceholder}
            placeholder={t.toolbar.workflowPlaceholder}
            value={workflowName}
            onChange={(e) => setWorkflowName(e.target.value)}
          />
        </div>

        <div className="ps-topbar-actions">
          <button
            type="button"
            className="ps-btn-primary"
            onClick={handleExecute}
            disabled={isRunning}
          >
            <PlayIcon size={14} />
            <span>{isRunning ? t.toolbar.running : t.toolbar.execute}</span>
          </button>

          <button
            type="button"
            className="ps-btn-secondary"
            onClick={() => setSaveWfOpen(true)}
            title={t.toolbar.saveWorkflow}
          >
            <SaveIcon size={14} />
            <span>{t.toolbar.saveWorkflow}</span>
          </button>

          <button
            type="button"
            className="ps-btn-secondary"
            onClick={() => setLibraryOpen(true)}
            title={t.toolbar.savedWorkflows}
          >
            <FolderIcon size={14} />
            <span>{t.toolbar.savedWorkflows}</span>
          </button>

          {tab === "editor" && (
            <>
              <button
                type="button"
                className="ps-icon-tool-btn"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                title={t.toolbar.undo}
                aria-label={t.toolbar.undo}
              >
                <UndoIcon size={15} />
              </button>
              <button
                type="button"
                className="ps-icon-tool-btn"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                title={t.toolbar.redo}
                aria-label={t.toolbar.redo}
              >
                <RedoIcon size={15} />
              </button>
              <button
                type="button"
                className="ps-icon-tool-btn"
                disabled={selectedNodeIds.length === 0}
                onClick={() => handleDuplicateNodes()}
                title={t.toolbar.duplicate}
                aria-label={t.toolbar.duplicate}
              >
                <CopyIcon size={15} />
              </button>
              <button
                type="button"
                className={`ps-icon-tool-btn ${searchOpen ? "is-active" : ""}`}
                onClick={() => setSearchOpen((s) => !s)}
                title={t.toolbar.searchNodes}
                aria-label={t.toolbar.searchNodes}
              >
                <SearchIcon size={15} />
              </button>
              <button
                type="button"
                className="ps-icon-tool-btn"
                onClick={() => {
                  pushHistory();
                  setNodes((prev) => autoArrangeNodes(prev, edges));
                }}
                title={t.toolbar.autoLayout}
                aria-label={t.toolbar.autoLayout}
              >
                <LayoutIcon size={15} />
              </button>
              <button
                type="button"
                className="ps-icon-tool-btn"
                onClick={() => setClearConfirmOpen(true)}
                title={t.toolbar.clearCanvas}
                aria-label={t.toolbar.clearCanvas}
              >
                <TrashIcon size={15} />
              </button>
            </>
          )}

          <button
            type="button"
            className="ps-icon-tool-btn"
            onClick={() => setSettingsOpen(true)}
            title={t.toolbar.settings}
            aria-label={t.toolbar.settings}
          >
            <SettingsIcon size={15} />
          </button>

          <button
            type="button"
            className="ps-icon-tool-btn"
            onClick={() => setHelpOpen(true)}
            title={t.toolbar.help}
            aria-label={t.toolbar.help}
          >
            <HelpIcon size={15} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="ps-main">
        {tab === "editor" ? (
          <div className="ps-workspace">
            <NodeCanvas
              lang={lang}
              nodes={nodes}
              edges={edges}
              selectedNodeIds={selectedNodeIds}
              nodeMeta={nodeMeta}
              nodeTracks={nodeTracks}
              isWorkflowRunning={isRunning}
              searchOpen={searchOpen}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onCloseSearch={() => setSearchOpen(false)}
              onOpenSearch={() => setSearchOpen(true)}
              onSelectNodes={setSelectedNodeIds}
              onAddNode={handleAddNode}
              onDragStartSnapshot={pushHistory}
              onMoveNodes={handleMoveNodes}
              onConnect={handleConnect}
              onDeleteEdge={handleDeleteEdge}
              onDeleteNodes={handleDeleteNodes}
              onDuplicateNodes={handleDuplicateNodes}
              onDisconnectNode={handleDisconnectNode}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onAutoLayout={() => {
                pushHistory();
                setNodes((prev) => autoArrangeNodes(prev, edges));
              }}
              onChangeData={handleChangeNodeData}
              onDropExternal={handleDropExternal}
              onInspectNode={(id) => setInspectNodeId(id)}
            />
            <NodeInspector
              lang={lang}
              node={selectedNode}
              execMeta={selectedNode ? nodeMeta[selectedNode.id] : undefined}
              pendingPlan={selectedNode ? pendingPlans.find((p) => p.nodeId === selectedNode.id) : undefined}
              applyingNodeId={applyingNodeId}
              onApplyPendingPlan={handleApplyPendingPlan}
              onChangeData={handleChangeNodeData}
              onDisconnectNode={handleDisconnectNode}
              onDeleteNode={(id) => handleDeleteNodes([id])}
              onClose={() => setSelectedNodeIds([])}
            />
          </div>
        ) : (
          <ResultView
            lang={lang}
            tracks={resultTracks}
            pendingPlans={pendingPlans}
            applyingAllPlans={applyingAllPlans}
            onApplyAllPendingPlans={handleApplyAllPendingPlans}
            onDismissPendingPlans={() => setPendingPlans([])}
            onGoToEditor={() => setTab("editor")}
            onPlayTracks={handlePlayTracks}
            onAddToQueue={handleAddToQueue}
            onOpenAddToExisting={(selectedTracks) => {
              setModalTargetTracks(selectedTracks);
              setAddExistingOpen(true);
            }}
            onOpenSaveNewPlaylist={(selectedTracks) => {
              setModalTargetTracks(selectedTracks);
              setSavePlOpen(true);
            }}
            onRemoveTrack={(idx) =>
              setResultTracks((prev) => prev.filter((_, i) => i !== idx))
            }
            onMoveTrack={(from, to) =>
              setResultTracks((prev) => {
                if (to < 0 || to >= prev.length) return prev;
                const copy = [...prev];
                const [item] = copy.splice(from, 1);
                copy.splice(to, 0, item);
                return copy;
              })
            }
          />
        )}
      </main>

      {/* Modals */}
      <SaveWorkflowModal
        open={saveWfOpen}
        lang={lang}
        initialName={workflowName}
        onClose={() => setSaveWfOpen(false)}
        onSave={handleSaveWorkflow}
      />

      <WorkflowLibraryModal
        open={libraryOpen}
        lang={lang}
        savedWorkflows={savedWorkflows}
        onClose={() => setLibraryOpen(false)}
        onLoad={handleLoadWorkflow}
        onDelete={handleDeleteSavedWorkflow}
        onExportCurrent={handleExportCurrent}
        onImportJson={handleImportJson}
      />

      <SavePlaylistModal
        open={savePlOpen}
        lang={lang}
        defaultName={workflowName}
        trackCount={(modalTargetTracks.length > 0 ? modalTargetTracks : resultTracks).length}
        onClose={() => setSavePlOpen(false)}
        onSaveNew={handleSaveNewPlaylist}
      />

      <AddToExistingPlaylistsModal
        open={addExistingOpen}
        lang={lang}
        trackCount={(modalTargetTracks.length > 0 ? modalTargetTracks : resultTracks).length}
        onClose={() => setAddExistingOpen(false)}
        onApply={handleBatchUpdateExistingPlaylists}
      />

      <SettingsModal
        open={settingsOpen}
        lang={lang}
        onClose={() => setSettingsOpen(false)}
        onChangeLanguage={(nextLang) => {
          const next = { ...settings, language: nextLang };
          setSettings(next);
          saveSettings(next);
        }}
      />

      <HelpModal open={helpOpen} lang={lang} onClose={() => setHelpOpen(false)} />

      <ConfirmDialog
        open={clearConfirmOpen}
        lang={lang}
        title={t.modals.clearConfirmTitle}
        description={t.modals.clearConfirmDesc}
        onClose={() => setClearConfirmOpen(false)}
        onConfirm={() => {
          pushHistory();
          setNodes([]);
          setEdges([]);
          setSelectedNodeIds([]);
          setNodeMeta({});
          setNodeTracks({});
          setPendingPlans([]);
        }}
      />

      {(() => {
        const inspectNode = inspectNodeId ? nodes.find((n) => n.id === inspectNodeId) : null;
        return (
          <InspectNodeModal
            open={Boolean(inspectNode)}
            lang={lang}
            nodeTitle={inspectNode ? getNodeMeta(lang, inspectNode.type).title : ""}
            tracks={inspectNode ? nodeTracks[inspectNode.id] || [] : []}
            onClose={() => setInspectNodeId(null)}
            onPlayTracks={async (uris, startUri) => {
              if (uris.length === 0) return;
              try {
                await playTrackList(uris, startUri);
                notify(fmt(t.notifications.playing, { n: uris.length }));
              } catch (err: any) {
                notify(err?.message || "Playback failed", true);
              }
            }}
          />
        );
      })()}
    </div>
  );
}
