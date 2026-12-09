import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ArrowDownToLine,
  Compass,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import {
  MapsGroundedPlace,
  NoteItem,
  ResearchMode,
  SearchSource,
} from '../types';
import { stripHtmlToText } from '../utils/sanitizeHtml';

interface ResearchMapViewProps {
  mode: ResearchMode;
  initialQuery: string;
  activeNote: NoteItem | null;
  onChangeMode: (mode: ResearchMode) => void;
  onInsertIntoNote: (text: string) => void;
}

interface LatLngLiteral {
  lat: number;
  lng: number;
}

interface ResolvedPin {
  key: string;
  title: string;
  uri: string;
  address?: string;
  position: LatLngLiteral;
}

const DEFAULT_MAP_CENTER: LatLngLiteral = {
  lat: 37.7749,
  lng: -122.4194,
};

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

function PlaceMarkerWithInfo({
  pin,
  isSelected,
  onSelect,
  onClose,
}: {
  pin: ResolvedPin;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={pin.position}
        title={pin.title}
        onClick={onSelect}
      >
        <Pin background="#2563eb" borderColor="#1d4ed8" glyphColor="#ffffff" />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={240} onCloseClick={onClose}>
          <div className="p-1 text-slate-900">
            <p className="text-xs font-semibold">{pin.title}</p>
            {pin.address && (
              <p className="mt-0.5 text-[11px] text-slate-600">{pin.address}</p>
            )}
            {pin.uri && (
              <a
                href={pin.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-[11px] font-semibold text-blue-600 underline"
              >
                Open in Google Maps
              </a>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function GroundedMapSurface({
  places,
  userCoords,
  onPinsUpdated,
}: {
  places: MapsGroundedPlace[];
  userCoords: LatLngLiteral | null;
  onPinsUpdated: (pins: ResolvedPin[]) => void;
}) {
  const loadingStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const [pins, setPins] = useState<ResolvedPin[]>([]);
  const [selectedPinKey, setSelectedPinKey] = useState<string | null>(null);

  const lastLookupKeyRef = useRef<string>('');
  const onPinsUpdatedRef = useRef(onPinsUpdated);
  onPinsUpdatedRef.current = onPinsUpdated;

  useEffect(() => {
    if (
      loadingStatus === APILoadingStatus.AUTH_FAILURE ||
      loadingStatus === APILoadingStatus.FAILED
    ) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [loadingStatus]);

  const placeKey = places
    .map((p) => p.placeId || p.uri || p.title)
    .filter(Boolean)
    .join('|');

  useEffect(() => {
    if (!placesLib || !placeKey) {
      if (!placeKey) {
        setPins([]);
        onPinsUpdatedRef.current([]);
      }
      return;
    }

    if (lastLookupKeyRef.current === placeKey) return;
    lastLookupKeyRef.current = placeKey;

    let cancelled = false;
    const candidates = places.filter((p) => p.placeId.trim()).slice(0, 5);
    if (candidates.length === 0) {
      setPins([]);
      onPinsUpdatedRef.current([]);
      return;
    }

    const resolveLocations = async () => {
      const nextPins: ResolvedPin[] = [];
      for (const candidate of candidates) {
        if (cancelled) return;
        try {
          const cleanId = candidate.placeId.replace(/^places\//, '');
          const place = new placesLib.Place({ id: cleanId });
          await place.fetchFields({
            fields: ['location', 'displayName', 'formattedAddress'],
          });
          if (place.location) {
            nextPins.push({
              key: cleanId,
              title: place.displayName || candidate.title,
              uri: candidate.uri,
              address: place.formattedAddress || undefined,
              position: {
                lat: place.location.lat(),
                lng: place.location.lng(),
              },
            });
          }
        } catch (err) {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            break;
          }
        }
      }
      if (!cancelled) {
        setPins(nextPins);
        onPinsUpdatedRef.current(nextPins);
        if (nextPins[0]) {
          setSelectedPinKey(nextPins[0].key);
        }
      }
    };

    void resolveLocations();

    return () => {
      cancelled = true;
    };
  }, [placesLib, placeKey, places]);

  const mapCenter =
    pins[0]?.position ?? userCoords ?? DEFAULT_MAP_CENTER;
  const mapZoom = pins.length > 0 ? 13 : userCoords ? 13 : 11;

  return (
    <div className="h-[300px] sm:h-[360px] w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        center={mapCenter}
        zoom={mapZoom}
        gestureHandling="greedy"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        {userCoords && (
          <AdvancedMarker position={userCoords} title="Your location">
            <Pin
              background="#0f766e"
              borderColor="#115e59"
              glyphColor="#ffffff"
            />
          </AdvancedMarker>
        )}
        {pins.map((pin) => (
          <PlaceMarkerWithInfo
            key={pin.key}
            pin={pin}
            isSelected={selectedPinKey === pin.key}
            onSelect={() => setSelectedPinKey(pin.key)}
            onClose={() => setSelectedPinKey(null)}
          />
        ))}
      </GoogleMap>
    </div>
  );
}

export function ResearchMapView({
  mode,
  initialQuery,
  activeNote,
  onChangeMode,
  onInsertIntoNote,
}: ResearchMapViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [useNoteContext, setUseNoteContext] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchResultText, setSearchResultText] = useState('');
  const [searchSources, setSearchSources] = useState<SearchSource[]>([]);

  const [mapsResultText, setMapsResultText] = useState('');
  const [mapsPlaces, setMapsPlaces] = useState<MapsGroundedPlace[]>([]);
  const [userCoords, setUserCoords] = useState<LatLngLiteral | null>(
    null,
  );
  const [isLocating, setIsLocating] = useState(false);
  const [resolvedPins, setResolvedPins] = useState<ResolvedPin[]>([]);

  useEffect(() => {
    if (initialQuery.trim()) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const handleRequestLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setIsLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setIsLocating(false);
      },
      () => {
        setError('Unable to access your current location.');
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, []);

  const handleRunQuery = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setError(null);

    const noteContextText =
      useNoteContext && activeNote
        ? `${activeNote.title}\n${stripHtmlToText(activeNote.content)}`
        : '';

    try {
      if (mode === 'search') {
        const res = await fetch('/api/ai/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: trimmed,
            noteContext: noteContextText,
          }),
        });
        const data = (await res.json()) as {
          text?: string;
          sources?: SearchSource[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Google Search grounding failed.');
        }
        setSearchResultText(data.text || '');
        setSearchSources(Array.isArray(data.sources) ? data.sources : []);
      } else {
        const res = await fetch('/api/ai/maps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: trimmed,
            lat: userCoords?.lat,
            lng: userCoords?.lng,
            noteContext: noteContextText,
          }),
        });
        if (res.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const data = (await res.json()) as {
          text?: string;
          places?: MapsGroundedPlace[];
          error?: string;
          status?: string;
        };
        if (data.status === 'RESOURCE_EXHAUSTED') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!res.ok) {
          throw new Error(data.error || 'Google Maps grounding failed.');
        }
        setMapsResultText(data.text || '');
        setMapsPlaces(Array.isArray(data.places) ? data.places : []);
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      aria-label="Search and Google Maps Grounding"
      className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Search &amp; Google Maps
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Verify facts with Google Search or discover real places on Google Maps.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => onChangeMode('search')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'search'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Web Search</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('maps')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'maps'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Google Maps</span>
          </button>
        </div>
      </div>

      {/* Search Form */}
      <form onSubmit={handleRunQuery} className="mt-4 space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <label htmlFor="research-query-input" className="sr-only">
            {mode === 'search' ? 'Google Search query' : 'Google Maps query'}
          </label>
          <input
            id="research-query-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'search'
                ? 'Search current web info, dates, or references...'
                : 'Find coffee shops, stores, or restaurants nearby...'
            }
            className="h-11 flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />

          {mode === 'maps' && (
            <button
              type="button"
              onClick={handleRequestLocation}
              disabled={isLocating}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>
                {isLocating
                  ? 'Locating...'
                  : userCoords
                    ? 'Location Ready'
                    : 'Use Location'}
              </span>
            </button>
          )}

          <button
            type="submit"
            disabled={!query.trim() || isLoading}
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-sm font-medium hover:opacity-95 disabled:opacity-50"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isLoading ? 'Searching...' : 'Search'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={useNoteContext}
              onChange={(e) => setUseNoteContext(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>Use active note as context</span>
          </label>
          {activeNote && (activeNote.title.trim() || activeNote.content.trim()) && (
            <button
              type="button"
              onClick={() =>
                setQuery(
                  activeNote.title.trim() ||
                    stripHtmlToText(activeNote.content).slice(0, 80),
                )
              }
              style={{ color: 'var(--accent-soft-text)' }}
              className="font-medium hover:underline"
            >
              Fill from active note
            </button>
          )}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Search Mode Results */}
      {mode === 'search' && (searchResultText || searchSources.length > 0) && (
        <div className="mt-4 space-y-4">
          {searchResultText && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Grounded Answer
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const sourceLines = searchSources
                      .slice(0, 4)
                      .map((s) => `- ${s.title}: ${s.uri}`)
                      .join('\n');
                    onInsertIntoNote(
                      sourceLines
                        ? `${searchResultText}\n\nSources:\n${sourceLines}`
                        : searchResultText,
                    );
                  }}
                  style={{ color: 'var(--accent-soft-text)' }}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold hover:underline"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Insert into Note</span>
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {searchResultText}
              </p>
            </div>
          )}

          {searchSources.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h2 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Web Citations ({searchSources.length})
              </h2>
              <ul className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                {searchSources.map((src) => (
                  <li key={src.uri} className="py-2">
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:underline"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink
                        className="h-3.5 w-3.5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Google Maps Mode Results + Interactive Map */}
      {mode === 'maps' && (
        <div className="mt-4 space-y-4">
          {mapsApiKey ? (
            <APIProvider apiKey={mapsApiKey} libraries={['places', 'marker']}>
              <GroundedMapSurface
                places={mapsPlaces}
                userCoords={userCoords}
                onPinsUpdated={setResolvedPins}
              />
            </APIProvider>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 text-xs text-slate-600 dark:text-slate-300">
              Interactive map preview requires <code>VITE_GOOGLE_MAPS_API_KEY</code>. Place search links below remain active.
            </div>
          )}

          {mapsResultText && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Maps Summary
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const placeLines = mapsPlaces
                      .map((p) => (p.uri ? `- ${p.title}: ${p.uri}` : `- ${p.title}`))
                      .join('\n');
                    onInsertIntoNote(
                      placeLines
                        ? `${mapsResultText}\n\nGoogle Maps:\n${placeLines}`
                        : mapsResultText,
                    );
                  }}
                  style={{ color: 'var(--accent-soft-text)' }}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold hover:underline"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Insert into Note</span>
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {mapsResultText}
              </p>
            </div>
          )}

          {mapsPlaces.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h2 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                Google Maps Places ({mapsPlaces.length})
              </h2>
              <ul className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                {mapsPlaces.map((place, idx) => {
                  const pinMatch = resolvedPins.find(
                    (p) =>
                      p.key === place.placeId.replace(/^places\//, '') ||
                      p.title === place.title,
                  );
                  return (
                    <li
                      key={place.uri || `${place.title}-${idx}`}
                      className="py-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          {place.uri ? (
                            <a
                              href={place.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                            >
                              <span>{place.title}</span>
                              <ExternalLink
                                className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {place.title}
                            </p>
                          )}
                          {pinMatch?.address && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {pinMatch.address}
                            </p>
                          )}
                          {place.text && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              {place.text}
                            </p>
                          )}
                        </div>
                      </div>

                      {place.reviewSnippets.length > 0 && (
                        <div className="pl-3 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
                          {place.reviewSnippets.map((snippet, sIdx) => (
                            <div key={snippet.reviewId || sIdx} className="text-xs">
                              {snippet.googleMapsUri ? (
                                <a
                                  href={snippet.googleMapsUri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: 'var(--accent-soft-text)' }}
                                  className="hover:underline"
                                >
                                  Review: {snippet.title || 'View on Google Maps'}
                                </a>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400">
                                  Review: {snippet.title}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
