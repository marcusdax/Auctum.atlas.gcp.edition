/**
 * <PlacesAutocomplete /> — Google Places (New) address typeahead.
 *
 * Uses modern AutocompleteSuggestion.fetchAutocompleteSuggestions + AutocompleteSessionToken
 * + Place.fetchFields when the Google Maps JS API key is configured in the browser,
 * and falls back cleanly to the backend Places (New) proxy (/api/v1/google-maps/autocomplete).
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { isGoogleMapsConfigured } from '../services/googleMaps';
import { MapPin, Loader2, X } from 'lucide-react';
import clsx from 'clsx';

export interface PlaceResult {
  address: string;
  lat: number;
  lng: number;
}

interface Prediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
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
}: PlacesAutocompleteProps) {
  const [proxyPredictions, setProxyPredictions] = useState<Prediction[]>([]);
  const [proxyLoading, setProxyLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [sessionToken] = useState(newSessionToken);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const suppressFetchRef = useRef(false);

  const sdkEnabled = isGoogleMapsConfigured();
  const {
    placesLib,
    suggestions: sdkSuggestions,
    isLoading: sdkLoading,
    resetSession,
  } = useAutocompleteSuggestions(suppressFetchRef.current ? '' : value);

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
          suggestionRef: s,
        };
      });
  }, [usingSdk, sdkSuggestions]);

  const predictions = usingSdk ? sdkPredictions : proxyPredictions;
  const isLoading = usingSdk ? sdkLoading : proxyLoading;

  useEffect(() => {
    if (usingSdk) {
      setIsOpen(sdkPredictions.length > 0 && !suppressFetchRef.current);
      setHighlightIndex(-1);
    }
  }, [usingSdk, sdkPredictions.length]);

  const fetchProxyPredictions = useCallback(
    async (input: string) => {
      if (usingSdk) return;
      if (input.length < 3) {
        setProxyPredictions([]);
        setIsOpen(false);
        return;
      }
      setProxyLoading(true);
      try {
        const { data } = await api.get('/google-maps/autocomplete', {
          params: { input, sessiontoken: sessionToken },
        });
        const preds: Prediction[] = data.predictions ?? [];
        setProxyPredictions(preds);
        setIsOpen(preds.length > 0);
        setHighlightIndex(-1);
      } catch {
        setProxyPredictions([]);
        setIsOpen(false);
      } finally {
        setProxyLoading(false);
      }
    },
    [sessionToken, usingSdk]
  );

  const handleInputChange = (text: string) => {
    suppressFetchRef.current = false;
    onChange(text);
    if (usingSdk) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchProxyPredictions(text), 300);
  };

  const handleSelect = async (pred: Prediction) => {
    suppressFetchRef.current = true;
    onChange(pred.description);
    setProxyPredictions([]);
    setIsOpen(false);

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
        });
      }
    } catch {
      // Still set address text even if details fail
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

  useEffect(() => () => clearTimeout(debounceRef.current), []);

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
            'w-full rounded-lg border bg-[hsl(var(--background))] py-2 pl-9 pr-8 text-sm text-text-primary placeholder-[hsl(var(--text-tertiary))] transition-colors focus:outline-none focus:ring-1',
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
              setProxyPredictions([]);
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
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-border bg-[hsl(var(--background-card))] shadow-lg"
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
          <li className="border-t border-border px-3 py-1.5 text-right text-[10px] text-text-tertiary">
            Powered by Google
          </li>
        </ul>
      )}
    </div>
  );
}
