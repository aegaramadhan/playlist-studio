import SpicetifyReact from "react";
import { fmt, getNodeMeta, getT } from "../i18n";
import { getLibraryPlaylists, searchCatalog } from "../spotifyApi";
import type {
  CatalogSearchResult,
  Language,
  NodeExecutionMeta,
  PendingPlaylistPlan,
  PlaylistSummary,
  StudioNode,
} from "../types";
import { PlaylistMultiPicker } from "./PlaylistMultiPicker";

const React = SpicetifyReact;
const { useEffect, useState } = React;

type NodeInspectorProps = {
  lang: Language;
  node: StudioNode | null;
  execMeta?: NodeExecutionMeta;
  pendingPlan?: PendingPlaylistPlan;
  applyingNodeId?: string | null;
  onApplyPendingPlan?: (nodeId: string) => Promise<void>;
  onChangeData: (nodeId: string, patch: Record<string, any>, recordHistory?: boolean) => void;
  onDisconnectNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onClose: () => void;
};

export function NodeInspector({
  lang,
  node,
  execMeta,
  pendingPlan,
  applyingNodeId,
  onApplyPendingPlan,
  onChangeData,
  onDisconnectNode,
  onDeleteNode,
  onClose,
}: NodeInspectorProps) {
  const t = getT(lang);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [playlistFilter, setPlaylistFilter] = useState("");
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);

  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState<CatalogSearchResult[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);

  useEffect(() => {
    setCatalogQuery("");
    setCatalogResults([]);
    if (node?.type === "playlist" && playlists.length === 0) {
      setLoadingPlaylists(true);
      getLibraryPlaylists()
        .then(setPlaylists)
        .catch(() => {})
        .finally(() => setLoadingPlaylists(false));
    }
  }, [node?.id, node?.type]);

  if (!node) {
    return null;
  }

  const meta = getNodeMeta(lang, node.type);
  const update = (patch: Record<string, any>, recordHistory?: boolean) =>
    onChangeData(node.id, patch, recordHistory);

  const runCatalogSearch = async (kind: "track" | "album" | "artist") => {
    if (!catalogQuery.trim()) return;
    setSearchingCatalog(true);
    try {
      const items = await searchCatalog(catalogQuery, kind, 12);
      setCatalogResults(items);
    } catch {
      setCatalogResults([]);
    } finally {
      setSearchingCatalog(false);
    }
  };

  return (
    <aside
      className="ps-inspector"
      aria-label={t.inspector.title}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="ps-inspector-top">
        <div className="ps-inspector-title-row">
          <h2 className="ps-inspector-heading single-line">{meta.title}</h2>
          <button
            type="button"
            className="ps-inspector-close"
            onClick={onClose}
            aria-label={t.modals.close}
          >
            ×
          </button>
        </div>
        <p className="ps-inspector-desc">{meta.desc}</p>
        {execMeta?.status === "error" && execMeta.error && (
          <div className="ps-inspector-error" role="alert">
            {execMeta.error}
          </div>
        )}
      </div>

      <div className="ps-inspector-body">
        {node.type === "likedSongs" && (() => {
          const d = node.data as StudioNode<"likedSongs">["data"];
          return (
            <div className="ps-field">
              <label htmlFor="ps-liked-limit">{t.inspector.limitLabel}</label>
              <input
                id="ps-liked-limit"
                type="number"
                min={1}
                max={20000}
                value={d.limit}
                onChange={(e) => update({ limit: Math.max(1, Number(e.target.value) || 1) })}
              />
            </div>
          );
        })()}

        {node.type === "playlist" && (() => {
          const d = node.data as StudioNode<"playlist">["data"];
          const filtered = playlists.filter((p) =>
            p.name.toLowerCase().includes(playlistFilter.trim().toLowerCase())
          );
          return (
            <>
              {d.playlistName && (
                <div className="ps-selected-pill">
                  <span>{t.inspector.selectedItem}:</span>
                  <strong className="single-line">{d.playlistName}</strong>
                </div>
              )}
              <div className="ps-field">
                <label htmlFor="ps-pl-search">{t.inspector.choosePlaylist}</label>
                <input
                  id="ps-pl-search"
                  type="search"
                  placeholder={t.inspector.searchPlaylists}
                  value={playlistFilter}
                  onChange={(e) => setPlaylistFilter(e.target.value)}
                />
              </div>
              <div className="ps-picker-list" role="listbox" aria-label={t.inspector.choosePlaylist}>
                {loadingPlaylists ? (
                  <div className="ps-picker-empty">{t.inspector.loadingPlaylists}</div>
                ) : (
                  filtered.map((p) => (
                    <button
                      key={p.uri}
                      type="button"
                      role="option"
                      aria-selected={d.playlistUri === p.uri}
                      className={`ps-picker-item ${d.playlistUri === p.uri ? "is-active" : ""}`}
                      onClick={() =>
                        update(
                          {
                            playlistUri: p.uri,
                            playlistName: p.name,
                            playlistImage: p.image,
                          },
                          true
                        )
                      }
                    >
                      {p.image && <img src={p.image} alt="" className="ps-picker-thumb" />}
                      <div className="ps-picker-text">
                        <span className="ps-picker-name single-line">{p.name}</span>
                        <span className="ps-picker-sub single-line">
                          {p.owner} · {p.total}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </>
          );
        })()}

        {node.type === "album" && (() => {
          const d = node.data as StudioNode<"album">["data"];
          return (
            <>
              {d.albumName && (
                <div className="ps-selected-pill">
                  <span>{t.inspector.selectedItem}:</span>
                  <strong className="single-line">{d.albumName}</strong>
                </div>
              )}
              <form
                className="ps-search-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  runCatalogSearch("album");
                }}
              >
                <input
                  type="search"
                  aria-label={t.inspector.searchSpotify}
                  placeholder={t.inspector.searchSpotify}
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
                <button type="submit" className="ps-btn-secondary">
                  {searchingCatalog ? "..." : t.inspector.searchBtn}
                </button>
              </form>
              <div className="ps-picker-list">
                {catalogResults.map((item) => (
                  <button
                    key={item.uri}
                    type="button"
                    className={`ps-picker-item ${d.albumUri === item.uri ? "is-active" : ""}`}
                    onClick={() =>
                      update(
                        {
                          albumUri: item.uri,
                          albumName: item.name,
                          albumImage: item.image,
                        },
                        true
                      )
                    }
                  >
                    {item.image && <img src={item.image} alt="" className="ps-picker-thumb" />}
                    <div className="ps-picker-text">
                      <span className="ps-picker-name single-line">{item.name}</span>
                      <span className="ps-picker-sub single-line">{item.subtitle}</span>
                    </div>
                  </button>
                ))}
              </div>
            </>
          );
        })()}

        {node.type === "artist" && (() => {
          const d = node.data as StudioNode<"artist">["data"];
          return (
            <>
              <div className="ps-field">
                <label htmlFor="ps-artist-mode">{t.inspector.artistMode}</label>
                <select
                  id="ps-artist-mode"
                  value={d.mode}
                  onChange={(e) => update({ mode: e.target.value }, true)}
                >
                  <option value="top">{t.inspector.artistTop}</option>
                  <option value="latest">{t.inspector.artistLatest}</option>
                  <option value="albums">{t.inspector.artistAlbums}</option>
                </select>
              </div>
              {d.artistName && (
                <div className="ps-selected-pill">
                  <span>{t.inspector.selectedItem}:</span>
                  <strong className="single-line">{d.artistName}</strong>
                </div>
              )}
              <form
                className="ps-search-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  runCatalogSearch("artist");
                }}
              >
                <input
                  type="search"
                  aria-label={t.inspector.searchSpotify}
                  placeholder={t.inspector.searchSpotify}
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
                <button type="submit" className="ps-btn-secondary">
                  {searchingCatalog ? "..." : t.inspector.searchBtn}
                </button>
              </form>
              <div className="ps-picker-list">
                {catalogResults.map((item) => (
                  <button
                    key={item.uri}
                    type="button"
                    className={`ps-picker-item ${d.artistUri === item.uri ? "is-active" : ""}`}
                    onClick={() =>
                      update(
                        {
                          artistUri: item.uri,
                          artistName: item.name,
                          artistImage: item.image,
                        },
                        true
                      )
                    }
                  >
                    {item.image && <img src={item.image} alt="" className="ps-picker-thumb ps-round" />}
                    <div className="ps-picker-text">
                      <span className="ps-picker-name single-line">{item.name}</span>
                      <span className="ps-picker-sub single-line">{item.subtitle}</span>
                    </div>
                  </button>
                ))}
              </div>
            </>
          );
        })()}

        {node.type === "search" && (() => {
          const d = node.data as StudioNode<"search">["data"];
          return (
            <>
              <div className="ps-field">
                <label htmlFor="ps-search-q">{t.inspector.searchQuery}</label>
                <input
                  id="ps-search-q"
                  type="text"
                  required
                  value={d.query}
                  onChange={(e) => update({ query: e.target.value })}
                />
              </div>
              <div className="ps-field">
                <label htmlFor="ps-search-limit">{t.inspector.limitLabel}</label>
                <input
                  id="ps-search-limit"
                  type="number"
                  min={1}
                  max={50}
                  value={d.limit}
                  onChange={(e) => update({ limit: Math.min(50, Math.max(1, Number(e.target.value) || 25)) })}
                />
              </div>
            </>
          );
        })()}

        {node.type === "selectedTracks" && (() => {
          const d = node.data as StudioNode<"selectedTracks">["data"];
          const currentTracks = d.tracks || [];
          return (
            <>
              <form
                className="ps-search-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  runCatalogSearch("track");
                }}
              >
                <input
                  type="search"
                  aria-label={t.inspector.searchSpotify}
                  placeholder={t.inspector.searchSpotify}
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
                <button type="submit" className="ps-btn-secondary">
                  {searchingCatalog ? "..." : t.inspector.searchBtn}
                </button>
              </form>
              {catalogResults.length > 0 && (
                <div className="ps-picker-list">
                  {catalogResults.map((item) => {
                    const already = currentTracks.some((tr) => tr.uri === item.uri);
                    return (
                      <button
                        key={item.uri}
                        type="button"
                        className={`ps-picker-item ${already ? "is-active" : ""}`}
                        onClick={() => {
                          if (already) return;
                          update(
                            {
                              tracks: [
                                ...currentTracks,
                                {
                                  uri: item.uri,
                                  name: item.name,
                                  subtitle: item.subtitle,
                                  image: item.image,
                                },
                              ],
                            },
                            true
                          );
                        }}
                      >
                        {item.image && <img src={item.image} alt="" className="ps-picker-thumb" />}
                        <div className="ps-picker-text">
                          <span className="ps-picker-name single-line">{item.name}</span>
                          <span className="ps-picker-sub single-line">{item.subtitle}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="ps-picker-list">
                {currentTracks.map((tr, idx) => (
                  <div key={`${tr.uri}-${idx}`} className="ps-picker-item ps-dropped-track-row">
                    {tr.image && <img src={tr.image} alt="" className="ps-picker-thumb" />}
                    <div className="ps-picker-text" style={{ flex: 1 }}>
                      <span className="ps-picker-name single-line">{tr.name}</span>
                      {tr.subtitle && <span className="ps-picker-sub single-line">{tr.subtitle}</span>}
                    </div>
                    <button
                      type="button"
                      className="ps-icon-btn ps-icon-danger"
                      aria-label={`Remove ${tr.name}`}
                      onClick={() =>
                        update({ tracks: currentTracks.filter((_, i) => i !== idx) }, true)
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </>
          );
        })()}

        {node.type === "queue" && (() => {
          const d = node.data as StudioNode<"queue">["data"];
          return (
            <label className="ps-checkbox-row">
              <input
                type="checkbox"
                checked={d.includeCurrent}
                onChange={(e) => update({ includeCurrent: e.target.checked }, true)}
              />
              <span>{t.inspector.includeCurrent}</span>
            </label>
          );
        })()}

        {node.type === "recentlyPlayed" && (() => {
          const d = node.data as StudioNode<"recentlyPlayed">["data"];
          return (
            <div className="ps-field">
              <label htmlFor="ps-rp-limit">{t.inspector.limitLabel}</label>
              <input
                id="ps-rp-limit"
                type="number"
                min={1}
                max={50}
                value={d.limit}
                onChange={(e) => update({ limit: Math.min(50, Math.max(1, Number(e.target.value) || 50)) })}
              />
            </div>
          );
        })()}

        {node.type === "metadataFilter" && (() => {
          const d = node.data as StudioNode<"metadataFilter">["data"];
          const badDur =
            d.minDurationSec !== "" &&
            d.maxDurationSec !== "" &&
            Number(d.minDurationSec) > Number(d.maxDurationSec);
          const badYear =
            d.minYear !== "" && d.maxYear !== "" && Number(d.minYear) > Number(d.maxYear);

          return (
            <>
              <div className="ps-field">
                <label htmlFor="ps-mf-title">{t.inspector.titleFilter}</label>
                <div className="ps-split-row">
                  <select
                    aria-label={`${t.inspector.titleFilter} mode`}
                    value={d.titleMode}
                    onChange={(e) => update({ titleMode: e.target.value }, true)}
                  >
                    <option value="include">{t.inspector.include}</option>
                    <option value="exclude">{t.inspector.exclude}</option>
                  </select>
                  <input
                    id="ps-mf-title"
                    type="text"
                    value={d.titleQuery}
                    onChange={(e) => update({ titleQuery: e.target.value })}
                  />
                </div>
              </div>

              <div className="ps-field">
                <label htmlFor="ps-mf-artist">{t.inspector.artistFilter}</label>
                <div className="ps-split-row">
                  <select
                    aria-label={`${t.inspector.artistFilter} mode`}
                    value={d.artistMode}
                    onChange={(e) => update({ artistMode: e.target.value }, true)}
                  >
                    <option value="include">{t.inspector.include}</option>
                    <option value="exclude">{t.inspector.exclude}</option>
                  </select>
                  <input
                    id="ps-mf-artist"
                    type="text"
                    value={d.artistQuery}
                    onChange={(e) => update({ artistQuery: e.target.value })}
                  />
                </div>
              </div>

              <div className="ps-field">
                <label htmlFor="ps-mf-album">{t.inspector.albumFilter}</label>
                <div className="ps-split-row">
                  <select
                    aria-label={`${t.inspector.albumFilter} mode`}
                    value={d.albumMode}
                    onChange={(e) => update({ albumMode: e.target.value }, true)}
                  >
                    <option value="include">{t.inspector.include}</option>
                    <option value="exclude">{t.inspector.exclude}</option>
                  </select>
                  <input
                    id="ps-mf-album"
                    type="text"
                    value={d.albumQuery}
                    onChange={(e) => update({ albumQuery: e.target.value })}
                  />
                </div>
              </div>

              <div className="ps-two-col">
                <div className="ps-field">
                  <label htmlFor="ps-mf-mindur">{t.inspector.minDuration}</label>
                  <input
                    id="ps-mf-mindur"
                    type="number"
                    min={0}
                    value={d.minDurationSec}
                    onChange={(e) => update({ minDurationSec: e.target.value })}
                  />
                </div>
                <div className="ps-field">
                  <label htmlFor="ps-mf-maxdur">{t.inspector.maxDuration}</label>
                  <input
                    id="ps-mf-maxdur"
                    type="number"
                    min={0}
                    value={d.maxDurationSec}
                    onChange={(e) => update({ maxDurationSec: e.target.value })}
                  />
                </div>
              </div>
              {badDur && <div className="ps-field-err">{t.inspector.invalidRange}</div>}

              <div className="ps-two-col">
                <div className="ps-field">
                  <label htmlFor="ps-mf-minyear">{t.inspector.minYear}</label>
                  <input
                    id="ps-mf-minyear"
                    type="number"
                    min={1900}
                    max={2100}
                    value={d.minYear}
                    onChange={(e) => update({ minYear: e.target.value })}
                  />
                </div>
                <div className="ps-field">
                  <label htmlFor="ps-mf-maxyear">{t.inspector.maxYear}</label>
                  <input
                    id="ps-mf-maxyear"
                    type="number"
                    min={1900}
                    max={2100}
                    value={d.maxYear}
                    onChange={(e) => update({ maxYear: e.target.value })}
                  />
                </div>
              </div>
              {badYear && <div className="ps-field-err">{t.inspector.invalidRange}</div>}

              <div className="ps-field">
                <label htmlFor="ps-mf-explicit">{t.inspector.explicitLabel}</label>
                <select
                  id="ps-mf-explicit"
                  value={d.explicitMode}
                  onChange={(e) => update({ explicitMode: e.target.value }, true)}
                >
                  <option value="all">{t.inspector.explicitAll}</option>
                  <option value="explicitOnly">{t.inspector.explicitOnly}</option>
                  <option value="cleanOnly">{t.inspector.cleanOnly}</option>
                </select>
              </div>
            </>
          );
        })()}

        {node.type === "addedDateFilter" && (() => {
          const d = node.data as StudioNode<"addedDateFilter">["data"];
          return (
            <>
              <div className="ps-field">
                <label htmlFor="ps-adf-mode">{t.inspector.dateMode}</label>
                <select
                  id="ps-adf-mode"
                  value={d.mode}
                  onChange={(e) => update({ mode: e.target.value }, true)}
                >
                  <option value="lastDays">{t.inspector.lastDaysMode}</option>
                  <option value="range">{t.inspector.rangeMode}</option>
                </select>
              </div>
              {d.mode === "lastDays" ? (
                <div className="ps-field">
                  <label htmlFor="ps-adf-days">{t.inspector.lastDaysLabel}</label>
                  <input
                    id="ps-adf-days"
                    type="number"
                    min={1}
                    max={3650}
                    value={d.lastDays}
                    onChange={(e) => update({ lastDays: Math.max(1, Number(e.target.value) || 30) })}
                  />
                </div>
              ) : (
                <>
                  <div className="ps-field">
                    <label htmlFor="ps-adf-start">{t.inspector.startDate}</label>
                    <input
                      id="ps-adf-start"
                      type="date"
                      value={d.startDate}
                      onChange={(e) => update({ startDate: e.target.value })}
                    />
                  </div>
                  <div className="ps-field">
                    <label htmlFor="ps-adf-end">{t.inspector.endDate}</label>
                    <input
                      id="ps-adf-end"
                      type="date"
                      value={d.endDate}
                      onChange={(e) => update({ endDate: e.target.value })}
                    />
                  </div>
                </>
              )}
            </>
          );
        })()}

        {node.type === "deduplicate" && (() => {
          const d = node.data as StudioNode<"deduplicate">["data"];
          return (
            <div className="ps-field">
              <label htmlFor="ps-dedupe-strat">{t.inspector.dedupeStrategy}</label>
              <select
                id="ps-dedupe-strat"
                value={d.strategy}
                onChange={(e) => update({ strategy: e.target.value }, true)}
              >
                <option value="smart">{t.inspector.dedupeSmart}</option>
                <option value="uri">{t.inspector.dedupeUri}</option>
              </select>
            </div>
          );
        })()}

        {node.type === "shuffle" && (() => {
          const d = node.data as StudioNode<"shuffle">["data"];
          return (
            <div className="ps-field">
              <label htmlFor="ps-shuffle-seed">{t.inspector.seedLabel}</label>
              <input
                id="ps-shuffle-seed"
                type="text"
                placeholder={t.inspector.seedPlaceholder}
                value={d.seed}
                onChange={(e) => update({ seed: e.target.value })}
              />
            </div>
          );
        })()}

        {node.type === "sort" && (() => {
          const d = node.data as StudioNode<"sort">["data"];
          return (
            <>
              <div className="ps-field">
                <label htmlFor="ps-sort-field">{t.inspector.sortField}</label>
                <select
                  id="ps-sort-field"
                  value={d.field}
                  onChange={(e) => update({ field: e.target.value }, true)}
                >
                  <option value="addedAt">{t.inspector.sortFields.addedAt}</option>
                  <option value="releaseDate">{t.inspector.sortFields.releaseDate}</option>
                  <option value="name">{t.inspector.sortFields.name}</option>
                  <option value="artist">{t.inspector.sortFields.artist}</option>
                  <option value="album">{t.inspector.sortFields.album}</option>
                  <option value="duration">{t.inspector.sortFields.duration}</option>
                </select>
              </div>
              <div className="ps-field">
                <label htmlFor="ps-sort-dir">{t.inspector.sortDirection}</label>
                <select
                  id="ps-sort-dir"
                  value={d.direction}
                  onChange={(e) => update({ direction: e.target.value }, true)}
                >
                  <option value="asc">{t.inspector.sortAsc}</option>
                  <option value="desc">{t.inspector.sortDesc}</option>
                </select>
              </div>
            </>
          );
        })()}

        {node.type === "limit" && (() => {
          const d = node.data as StudioNode<"limit">["data"];
          return (
            <>
              <div className="ps-field">
                <label htmlFor="ps-limit-count">{t.inspector.limitLabel}</label>
                <input
                  id="ps-limit-count"
                  type="number"
                  min={1}
                  max={10000}
                  value={d.count}
                  onChange={(e) => update({ count: Math.max(1, Number(e.target.value) || 50) })}
                />
              </div>
              <div className="ps-field">
                <label htmlFor="ps-limit-offset">{t.inspector.offsetLabel}</label>
                <input
                  id="ps-limit-offset"
                  type="number"
                  min={0}
                  value={d.offset}
                  onChange={(e) => update({ offset: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
            </>
          );
        })()}

        {node.type === "output" && (() => {
          const d = node.data as StudioNode<"output">["data"];
          return (
            <div className="ps-field">
              <label htmlFor="ps-output-label">{t.inspector.outputLabel}</label>
              <input
                id="ps-output-label"
                type="text"
                value={d.label}
                onChange={(e) => update({ label: e.target.value })}
              />
            </div>
          );
        })()}

        {node.type === "addToPlaylist" && (() => {
          const d = node.data as StudioNode<"addToPlaylist">["data"];
          const isApplying = applyingNodeId === node.id;
          const hasUnapplied = Boolean(pendingPlan && pendingPlan.playlists.some((p) => !p.applied));
          return (
            <>
              <PlaylistMultiPicker
                lang={lang}
                idPrefix={`ps-node-mpl-${node.id}`}
                selectedTargets={d.targets || []}
                onChangeTargets={(targets) => update({ targets }, true)}
              />

              <div className="ps-field">
                <label htmlFor="ps-node-update-mode">{t.modals.updateMode}</label>
                <select
                  id="ps-node-update-mode"
                  value={d.mode}
                  onChange={(e) => update({ mode: e.target.value as "append" | "replace" }, true)}
                >
                  <option value="append">{t.modals.updateAppend}</option>
                  <option value="replace">{t.modals.updateReplace}</option>
                </select>
              </div>

              {d.mode === "append" && (
                <label className="ps-checkbox-row">
                  <input
                    type="checkbox"
                    checked={d.skipDuplicates}
                    onChange={(e) => update({ skipDuplicates: e.target.checked }, true)}
                  />
                  <span>{t.modals.skipDuplicates}</span>
                </label>
              )}

              {pendingPlan && pendingPlan.playlists.length > 0 && (
                <div className="ps-dryrun-box">
                  <div className="ps-dryrun-title">{t.inspector.pendingDryRunTitle}</div>
                  <div className="ps-dryrun-list">
                    {pendingPlan.playlists.map((pl) => (
                      <div key={pl.uri} className="ps-dryrun-row">
                        <span className="ps-dryrun-name single-line">{pl.name}</span>
                        <span className="ps-dryrun-stat">
                          {pl.applied
                            ? t.inspector.appliedBadge
                            : pendingPlan.mode === "replace"
                            ? fmt(t.inspector.previewReplace, {
                                n: pl.toAddCount,
                                existing: pl.existingCount,
                              })
                            : fmt(t.inspector.previewAddSkip, {
                                add: pl.toAddCount,
                                skip: pl.skippedCount,
                              })}
                        </span>
                      </div>
                    ))}
                  </div>
                  {hasUnapplied && onApplyPendingPlan && (
                    <button
                      type="button"
                      className="ps-btn-primary"
                      disabled={isApplying}
                      onClick={() => onApplyPendingPlan(node.id)}
                    >
                      {isApplying ? t.inspector.applyingPlaylists : t.inspector.applyToPlaylists}
                    </button>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </div>

      <div className="ps-inspector-footer">
        <button type="button" className="ps-btn-secondary" onClick={() => onDisconnectNode(node.id)}>
          {t.inspector.disconnectEdges}
        </button>
        <button type="button" className="ps-btn-danger" onClick={() => onDeleteNode(node.id)}>
          {t.inspector.deleteNode}
        </button>
      </div>
    </aside>
  );
}
