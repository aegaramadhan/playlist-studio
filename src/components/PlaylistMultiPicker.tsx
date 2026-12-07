import SpicetifyReact from "react";
import { fmt, getT } from "../i18n";
import { getLibraryPlaylists } from "../spotifyApi";
import type { Language, PlaylistSummary, PlaylistTargetRef } from "../types";

const React = SpicetifyReact;
const { useEffect, useMemo, useState } = React;

type PlaylistMultiPickerProps = {
  lang: Language;
  selectedTargets: PlaylistTargetRef[];
  onChangeTargets: (targets: PlaylistTargetRef[]) => void;
  idPrefix?: string;
};

export function PlaylistMultiPicker({
  lang,
  selectedTargets,
  onChangeTargets,
  idPrefix = "ps-mpl",
}: PlaylistMultiPickerProps) {
  const t = getT(lang);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getLibraryPlaylists()
      .then((list) => {
        if (cancelled) return;
        setPlaylists(list.filter((p) => p.isOwned));
      })
      .catch(() => {
        if (!cancelled) setPlaylists([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedSet = useMemo(
    () => new Set(selectedTargets.map((item) => item.uri)),
    [selectedTargets]
  );

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((p) => p.name.toLowerCase().includes(q));
  }, [playlists, filter]);

  const togglePlaylist = (p: PlaylistSummary) => {
    if (selectedSet.has(p.uri)) {
      onChangeTargets(selectedTargets.filter((item) => item.uri !== p.uri));
    } else {
      onChangeTargets([
        ...selectedTargets,
        { uri: p.uri, name: p.name, image: p.image },
      ]);
    }
  };

  const handleSelectAllVisible = () => {
    const next = [...selectedTargets];
    const seen = new Set(selectedSet);
    for (const p of filtered) {
      if (!seen.has(p.uri)) {
        seen.add(p.uri);
        next.push({ uri: p.uri, name: p.name, image: p.image });
      }
    }
    onChangeTargets(next);
  };

  return (
    <div className="ps-multi-picker">
      <div className="ps-field">
        <label htmlFor={`${idPrefix}-search`}>{t.inspector.chooseTargetPlaylists}</label>
        <input
          id={`${idPrefix}-search`}
          type="search"
          placeholder={t.inspector.searchPlaylists}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      <div className="ps-multi-picker-meta">
        <span className="ps-multi-picker-count">
          {fmt(t.inspector.selectedPlaylistsCount, { n: selectedTargets.length })}
        </span>
        <div className="ps-multi-picker-tools">
          {filtered.length > 0 && (
            <button
              type="button"
              className="ps-link-btn"
              onClick={handleSelectAllVisible}
            >
              {t.inspector.selectAllVisible}
            </button>
          )}
          {selectedTargets.length > 0 && (
            <button
              type="button"
              className="ps-link-btn"
              onClick={() => onChangeTargets([])}
            >
              {t.inspector.clearSelection}
            </button>
          )}
        </div>
      </div>

      <div
        className="ps-picker-list"
        role="group"
        aria-label={t.inspector.chooseTargetPlaylists}
      >
        {loading ? (
          <div className="ps-picker-empty">{t.inspector.loadingPlaylists}</div>
        ) : filtered.length === 0 ? (
          <div className="ps-picker-empty">{t.inspector.noOwnedPlaylists}</div>
        ) : (
          filtered.map((p) => {
            const checked = selectedSet.has(p.uri);
            return (
              <label
                key={p.uri}
                className={`ps-picker-item ps-picker-check-item ${checked ? "is-active" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => togglePlaylist(p)}
                />
                {p.image ? (
                  <img src={p.image} alt="" className="ps-picker-thumb" />
                ) : (
                  <div className="ps-picker-thumb ps-cover-placeholder" />
                )}
                <div className="ps-picker-text">
                  <span className="ps-picker-name single-line">{p.name}</span>
                  <span className="ps-picker-sub single-line">
                    {fmt(t.inspector.tracksCount, { n: p.total })}
                  </span>
                </div>
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}
