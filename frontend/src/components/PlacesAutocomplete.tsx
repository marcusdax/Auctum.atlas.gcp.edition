/**
 * <PlacesAutocomplete /> — Hybrid Zero-Key Photon OSM (PRV-05) + optional Google Places typeahead.
 *
 * Resolution order:
 *  1. Google Places (New) JS SDK when VITE_GOOGLE_MAPS_API_KEY is configured and loaded.
 *  2. Backend Google Places proxy (/api/v1/google-maps/autocomplete) only if Google is active;
 *     otherwise immediately uses PRV-05 Photon OpenStreetMap Geocoder (Komoot) — ZERO KEYS.
 *  3. Any Google proxy error (e.g. 503 when optional key is unset) falls back transparently to Photon.
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { isGoogleMapsConfigured } from '../services/googleMaps';
import { searchPhotonAddresses } from '../services/photonGeocoder';
import { MapPin, Loader2, X } from 'lucide-react';
import clsx from 'clsx';

export interface PlaceResult {
  address: string;
  lat: number;
  lng: number;
  provider?: 'PRV-05' | 'google';
}

interface Prediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  lat?: number;
  lng?: number;
  source: 'google_sdk' | 'google_proxy' | 'photon';
  suggestionRef?: google.maps.places.AutocompleteSuggestion;
}

interface PlacesAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelect?: (place: PlaceResult) => void;
  placeholder?: string;
  hasError?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  preferZeroKey?: boolean;
}

let sessionTokenCounter = 0;
function newSessionToken() {
  sessionTokenCounter += 1;
  return `${Date.now()}-${sessionTokenCounter}`;
}

export default function PlacesAutocomplete({
  value,
  onChange,
  onPlaceSelect,
  placeholder = '123 Main St, City, State ZIP',
  hasError = false,
  disabled = false,
  id,
  className,
  preferZeroKey = false,
}: PlacesAutocompleteProps) {
  const [fallbackPredictions, setFallbackPredictions] = useState<Prediction[]>([]);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [sessionToken] = useState(newSessionToken);
  const [activeProvider, setActiveProvider] = useState<'google' | 'photon'>('photon');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const abortRef = useRef<AbortController | null>(null);
  const suppressFetchRef = useRef(false);

  const sdkEnabled = !preferZeroKey && isGoogleMapsConfigured();
  const {
    placesLib,
    suggestions: sdkSuggestions,
    isLoading: sdkLoading,
    resetSession,
  } = useAutocompleteSuggestions(sdkEnabled && !suppressFetchRef.current ? value : '');

  const usingSdk = Boolean(sdkEnabled && placesLib);

  const sdkPredictions: Prediction[] = React.useMemo(() => {
    if (!usingSdk) return [];
    return sdkSuggestions
      .filter((s) => Boolean(s.placePrediction))
      .map((s) => {
        const pred = s.placePrediction!;
        return {
          placeId: pred.placeId || pred.text.text,
          description: pred.text.text,
          mainText: pred.mainText?.text || pred.text.text,
          secondaryText: pred.secondaryText?.text || '',
          source: 'google_sdk' as const,
          suggestionRef: s,
        };
      });
  }, [usingSdk, sdkSuggestions]);

  const predictions = usingSdk ? sdkPredictions : fallbackPredictions;
  const isLoading = usingSdk ? sdkLoading : fallbackLoading;

  useEffect(() => {
    if (usingSdk) {
      setActiveProvider('google');
      setIsOpen(sdkPredictions.length > 0 && !suppressFetchRef.current);
      setHighlightIndex(-1);
    }
  }, [usingSdk, sdkPredictions.length]);

  const fetchFallbackPredictions = useCallback(
    async (input: string) => {
      if (usingSdk) return;
      if (input.trim().length < 3) {
        setFallbackPredictions([]);
        setIsOpen(false);
        return;
      }

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setFallbackLoading(true);

      try {
        // 1. Primary Zero-Key PRV-05 Photon OpenStreetMap Geocoder (Komoot)
        const photonHits = await searchPhotonAddresses(input, 6, ctrl.signal);
        if (ctrl.signal.aborted) return;

        if (photonHits.length > 0) {
          const preds: Prediction[] = photonHits.map((hit) => ({
            placeId: hit.id,
            description: hit.address,
            mainText: hit.mainText,
            secondaryText: hit.secondaryText,
            lat: hit.lat,
            lng: hit.lng,
            source: 'photon',
          }));
          setActiveProvider('photon');
          setFallbackPredictions(preds);
          setIsOpen(true);
          setHighlightIndex(-1);
          return;
        }

        // 2. Fallback to backend PRV-05 Photon proxy if direct browser request returned empty
        try {
          const { data } = await api.get('/maps/geocode', {
            params: { q: input, limit: 6 },
            signal: ctrl.signal,
          });
          const rows = Array.isArray(data?.results) ? data.results : [];
          if (rows.length > 0) {
            setActiveProvider('photon');
            setFallbackPredictions(
              rows.map((r: any) => ({
                placeId: r.id,
                description: r.address,
                mainText: r.mainText || r.address,
                secondaryText: r.secondaryText || '',
                lat: r.lat,
                lng: r.lng,
                source: 'photon' as const,
              }))
            );
            setIsOpen(true);
            setHighlightIndex(-1);
            return;
          }
        } catch {
          // continue to optional Google proxy fallback below
        }

        // 3. Optional Google Places proxy if server has GOOGLE_MAPS_API_KEY configured
        if (!preferZeroKey) {
          const { data } = await api.get('/google-maps/autocomplete', {
            params: { input, sessiontoken: sessionToken },
            signal: ctrl.signal,
          });
          const preds: Prediction[] = (data.predictions ?? []).map((p: any) => ({
            ...p,
            source: 'google_proxy' as const,
          }));
          setActiveProvider('google');
          setFallbackPredictions(preds);
          setIsOpen(preds.length > 0);
          setHighlightIndex(-1);
        } else {
          setFallbackPredictions([]);
          setIsOpen(false);
        }
      } catch {
        if (!ctrl.signal.aborted) {
          setFallbackPredictions([]);
          setIsOpen(false);
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setFallbackLoading(false);
        }
      }
    },
    [preferZeroKey, sessionToken, usingSdk]
  );

  const handleInputChange = (text: string) => {
    suppressFetchRef.current = false;
    onChange(text);
    if (usingSdk) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void fetchFallbackPredictions(text), 260);
  };

  const handleSelect = async (pred: Prediction) => {
    suppressFetchRef.current = true;
    onChange(pred.description);
    setFallbackPredictions([]);
    setIsOpen(false);

    if (pred.source === 'photon' && pred.lat != null && pred.lng != null) {
      onPlaceSelect?.({
        address: pred.description,
        lat: pred.lat,
        lng: pred.lng,
        provider: 'PRV-05',
      });
      return;
    }

    if (usingSdk && pred.suggestionRef?.placePrediction) {
      try {
        const place = pred.suggestionRef.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['formattedAddress', 'location'],
        });
        const formatted = place.formattedAddress || pred.description;
        onChange(formatted);
        if (onPlaceSelect && place.location) {
          onPlaceSelect({
            address: formatted,
            lat: place.location.lat(),
            lng: place.location.lng(),
            provider: 'google',
          });
        }
        resetSession();
        return;
      } catch {
        // Fallback to backend proxy below if client fetchFields fails
      }
    }

    if (!onPlaceSelect) return;
    try {
      const { data } = await api.get('/google-maps/place-details', {
        params: { place_id: pred.placeId, sessiontoken: sessionToken },
      });
      if (data.lat != null && data.lng != null) {
        onPlaceSelect({
          address: data.formattedAddress ?? pred.description,
          lat: data.lat,
          lng: data.lng,
          provider: 'google',
        });
      }
    } catch {
      // Still keep address text even if details fail
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen || predictions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((i) => (i < predictions.length - 1 ? i + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((i) => (i > 0 ? i - 1 : predictions.length - 1));
    } else if (e.key === 'Enter' && highlightIndex >= 0) {
      e.preventDefault();
      void handleSelect(predictions[highlightIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(
    () => () => {
      clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    },
    []
  );

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <MapPin size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => predictions.length > 0 && setIsOpen(true)}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          className={clsx(
            'w-full rounded-sm border bg-[hsl(var(--background))] py-2 pl-9 pr-8 text-sm text-text-primary placeholder-[hsl(var(--text-tertiary))] transition-colors focus:outline-none focus:ring-1',
            hasError
              ? 'border-red focus:border-red focus:ring-red/20'
              : 'border-border focus:border-primary focus:ring-primary/20',
            className
          )}
        />
        {isLoading && (
          <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-text-tertiary" />
        )}
        {!isLoading && value && (
          <button
            type="button"
            onClick={() => {
              suppressFetchRef.current = false;
              onChange('');
              setFallbackPredictions([]);
              resetSession();
              setIsOpen(false);
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-secondary"
            aria-label="Clear address"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && predictions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-sm border border-border bg-[hsl(var(--background-card))] shadow-lg"
        >
          {predictions.map((pred, i) => (
            <li
              key={pred.placeId}
              role="option"
              aria-selected={i === highlightIndex}
              onMouseDown={() => void handleSelect(pred)}
              onMouseEnter={() => setHighlightIndex(i)}
              className={clsx(
                'flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm transition-colors',
                i === highlightIndex
                  ? 'bg-[hsl(var(--background-accent))]'
                  : 'hover:bg-[hsl(var(--background-accent))]'
              )}
            >
              <MapPin size={14} className="mt-0.5 shrink-0 text-primary" />
              <div className="min-w-0">
                <span className="font-medium text-text-primary">{pred.mainText}</span>
                {pred.secondaryText && (
                  <span className="ml-1 text-text-tertiary">{pred.secondaryText}</span>
                )}
              </div>
            </li>
          ))}
          <li className="border-t border-border px-3 py-1.5 text-right font-mono text-[10px] text-text-tertiary">
            {activeProvider === 'google'
              ? 'Powered by Google Places'
              : 'PRV-05 · Photon OSM Geocoder (Komoot) · ✓ ZERO KEYS'}
          </li>
        </ul>
      )}
    </div>
  );
}
