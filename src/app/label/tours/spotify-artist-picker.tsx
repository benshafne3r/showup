"use client";

import { useState, useRef, useEffect } from "react";
import { searchSpotifyArtistsAction, enrichArtistAction } from "../actions";
import { Input } from "@/components/ui/input";
import { Search, Loader2, Check } from "lucide-react";

export type PickedArtist = {
  name: string;
  genre: string;
  imageUrl: string | null;
  spotifyUrl: string;
  bio: string;
  instagram: string;
};

type SearchHit = Pick<PickedArtist, "name" | "genre" | "imageUrl" | "spotifyUrl"> & { thumbUrl: string | null };

/** Set alongside the (httpOnly) view-as cookie: "1" means read-only viewing. */
const isViewingAs = () => document.cookie.split("; ").includes("showup_viewing=1");

/**
 * Type-ahead over Spotify's artist catalog. On select it fills name/genre/photo
 * from Spotify and then enriches with a bio + Instagram from MusicBrainz +
 * Wikipedia (Spotify has neither).
 */
export function SpotifyArtistPicker({
  onSelect,
  selectedName,
  defaultQuery = "",
}: {
  onSelect: (artist: PickedArtist) => void;
  selectedName?: string;
  defaultQuery?: string;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only the newest search may fill the list or stop the spinner.
  const requestSeq = useRef(0);
  // The latest pick; a slower bio/Instagram lookup for an earlier pick is dropped.
  const latest = useRef("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function onChange(value: string) {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      requestSeq.current++;
      setResults([]);
      setOpen(false);
      setSearching(false);
      setFailed(null);
      return;
    }
    setSearching(true);
    setFailed(null);
    const request = ++requestSeq.current;
    timer.current = setTimeout(async () => {
      try {
        const found = await searchSpotifyArtistsAction(value);
        if (request !== requestSeq.current) return; // a newer keystroke owns the box
        setResults(
          found.map((a) => ({
            name: a.name,
            genre: a.genre,
            imageUrl: a.imageUrl,
            thumbUrl: a.thumbUrl,
            spotifyUrl: a.spotifyUrl,
          })),
        );
        setOpen(true);
      } catch {
        // "View as" refuses every server action, search included.
        if (request !== requestSeq.current) return;
        setResults([]);
        setOpen(false);
        setFailed(
          isViewingAs()
            ? "Search is off while you're using View as. Stop viewing to add an artist."
            : "Spotify search didn't respond. Try again.",
        );
      } finally {
        if (request === requestSeq.current) setSearching(false);
      }
    }, 300);
  }

  async function choose(hit: SearchHit) {
    setQuery(hit.name);
    setOpen(false);
    setEnriching(true);
    latest.current = hit.spotifyUrl;
    // Fill Spotify data immediately; layer bio + Instagram on once fetched.
    const picked = { name: hit.name, genre: hit.genre, imageUrl: hit.imageUrl, spotifyUrl: hit.spotifyUrl };
    onSelect({ ...picked, bio: "", instagram: "" });
    try {
      const extra = await enrichArtistAction(hit.name);
      if (latest.current === hit.spotifyUrl) onSelect({ ...picked, bio: extra.bio, instagram: extra.instagram });
    } catch {
      // Bio + Instagram are best-effort; the Spotify details are already filled.
    } finally {
      if (latest.current === hit.spotifyUrl) setEnriching(false);
    }
  }

  return (
    <div className="relative" ref={boxRef}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          placeholder="Search Spotify or paste an artist link"
          className="pl-8"
          aria-label="Search Spotify for an artist"
          autoComplete="off"
        />
        {searching || enriching ? (
          <Loader2 className="absolute top-2.5 right-2.5 size-4 animate-spin text-muted-foreground" aria-hidden />
        ) : null}
      </div>

      {selectedName ? (
        <p className="mt-1.5 flex items-center gap-1 text-xs text-emerald-400">
          <Check className="size-3.5" aria-hidden />
          {enriching ? `Fetching ${selectedName}'s details…` : `Using ${selectedName} from Spotify`}
        </p>
      ) : null}

      {failed ? (
        <p role="alert" className="mt-1.5 text-xs text-red-400">
          {failed}
        </p>
      ) : null}

      {open && !searching && results.length === 0 ? (
        <p className="absolute z-50 mt-1 w-full rounded-lg border bg-popover px-3 py-2 text-sm text-muted-foreground shadow-lg">
          No matches on Spotify
        </p>
      ) : null}

      {open && results.length > 0 ? (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-lg">
          {results.map((artist, i) => (
            <li key={`${artist.spotifyUrl}-${i}`}>
              <button
                type="button"
                onClick={() => choose(artist)}
                className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted"
              >
                {(artist.thumbUrl ?? artist.imageUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={(artist.thumbUrl ?? artist.imageUrl)!}
                    alt=""
                    className="size-9 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="size-9 shrink-0 rounded-full bg-muted" />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{artist.name}</span>
                  {artist.genre ? (
                    <span className="block truncate text-xs text-muted-foreground capitalize">
                      {artist.genre}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
