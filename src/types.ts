export type Language = "id" | "en";

export type TrackItem = {
  uri: string;
  id: string;
  name: string;
  artists: string[];
  artistUris: string[];
  album: string;
  albumUri: string;
  albumImage?: string;
  durationMs: number;
  releaseYear?: number;
  releaseDate?: string;
  addedAt?: string;
  explicit: boolean;
  sourceLabel: string;
};

export type NodeCategory = "source" | "filter" | "processing" | "output";

export type NodeType =
  | "likedSongs"
  | "playlist"
  | "album"
  | "artist"
  | "search"
  | "selectedTracks"
  | "queue"
  | "recentlyPlayed"
  | "metadataFilter"
  | "addedDateFilter"
  | "merge"
  | "intersection"
  | "subtract"
  | "deduplicate"
  | "shuffle"
  | "sort"
  | "limit"
  | "output"
  | "addToPlaylist";

export type LikedSongsData = {
  limit: number;
};

export type PlaylistNodeData = {
  playlistUri: string;
  playlistName: string;
  playlistImage?: string;
};

export type AlbumNodeData = {
  albumUri: string;
  albumName: string;
  albumImage?: string;
};

export type ArtistNodeData = {
  artistUri: string;
  artistName: string;
  artistImage?: string;
  mode: "top" | "latest" | "albums";
};

export type SearchNodeData = {
  query: string;
  limit: number;
};

export type SelectedTracksData = {
  tracks: { uri: string; name: string; subtitle?: string; image?: string }[];
};

export type QueueNodeData = {
  includeCurrent: boolean;
};

export type RecentlyPlayedData = {
  limit: number;
};

export type MetadataFilterData = {
  titleQuery: string;
  titleMode: "include" | "exclude";
  artistQuery: string;
  artistMode: "include" | "exclude";
  albumQuery: string;
  albumMode: "include" | "exclude";
  minDurationSec: string;
  maxDurationSec: string;
  minYear: string;
  maxYear: string;
  explicitMode: "all" | "explicitOnly" | "cleanOnly";
};

export type AddedDateFilterData = {
  mode: "lastDays" | "range";
  lastDays: number;
  startDate: string;
  endDate: string;
};

export type MergeNodeData = Record<string, never>;
export type IntersectionNodeData = Record<string, never>;
export type SubtractNodeData = Record<string, never>;

export type DeduplicateNodeData = {
  strategy: "uri" | "smart";
};

export type ShuffleNodeData = {
  seed: string;
};

export type SortNodeData = {
  field: "name" | "artist" | "album" | "duration" | "releaseDate" | "addedAt";
  direction: "asc" | "desc";
};

export type LimitNodeData = {
  count: number;
  offset: number;
};

export type OutputNodeData = {
  label: string;
};

export type PlaylistTargetRef = {
  uri: string;
  name: string;
  image?: string;
};

export type AddToPlaylistData = {
  targets: PlaylistTargetRef[];
  mode: "append" | "replace";
  skipDuplicates: boolean;
};

export type PendingPlaylistTargetPreview = {
  uri: string;
  name: string;
  image?: string;
  existingCount: number;
  toAddCount: number;
  skippedCount: number;
  applied?: boolean;
  error?: string;
};

export type PendingPlaylistPlan = {
  nodeId: string;
  nodeTitle: string;
  mode: "append" | "replace";
  skipDuplicates: boolean;
  tracks: TrackItem[];
  playlists: PendingPlaylistTargetPreview[];
};

export type NodeDataMap = {
  likedSongs: LikedSongsData;
  playlist: PlaylistNodeData;
  album: AlbumNodeData;
  artist: ArtistNodeData;
  search: SearchNodeData;
  selectedTracks: SelectedTracksData;
  queue: QueueNodeData;
  recentlyPlayed: RecentlyPlayedData;
  metadataFilter: MetadataFilterData;
  addedDateFilter: AddedDateFilterData;
  merge: MergeNodeData;
  intersection: IntersectionNodeData;
  subtract: SubtractNodeData;
  deduplicate: DeduplicateNodeData;
  shuffle: ShuffleNodeData;
  sort: SortNodeData;
  limit: LimitNodeData;
  output: OutputNodeData;
  addToPlaylist: AddToPlaylistData;
};

export type StudioNode<T extends NodeType = NodeType> = {
  id: string;
  type: T;
  position: { x: number; y: number };
  data: NodeDataMap[T];
};

export type HandleId = "in" | "a" | "b" | "out";

export type StudioEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle: "out";
  targetHandle: "in" | "a" | "b";
};

export type NodeExecutionMeta = {
  status: "idle" | "running" | "done" | "error";
  count: number;
  error?: string;
};

export type SavedWorkflow = {
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  nodes: StudioNode[];
  edges: StudioEdge[];
};

export type AppSettings = {
  language: Language;
};

export type PlaylistSummary = {
  uri: string;
  name: string;
  owner: string;
  total: number;
  image?: string;
  isOwned: boolean;
};

export type CatalogSearchResult = {
  uri: string;
  name: string;
  subtitle: string;
  image?: string;
};
