"use client";

import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";

export type LocationSuggestion = { label: string; latitude: number; longitude: number };

export function LocationSearch({ value, onChange, onSelect, error, className }: {
  value: string;
  onChange: (value: string) => void;
  onSelect: (location: LocationSuggestion) => void;
  error?: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState("");
  const [active, setActive] = useState(-1);
  const [response, setResponse] = useState<{ query: string; suggestions: LocationSuggestion[]; failed?: boolean }>();
  const query = open && value.trim().length >= 3 && value !== selectedLabel ? value.trim() : "";
  const result = response?.query === query ? response : undefined;
  const suggestions = result?.suggestions ?? [];
  const expanded = Boolean(query && suggestions.length);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/reports/locations?${new URLSearchParams({ q: query })}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Map search failed");
        const { suggestions } = await response.json() as { suggestions: LocationSuggestion[] };
        if (!controller.signal.aborted) setResponse({ query, suggestions });
      } catch {
        if (!controller.signal.aborted) setResponse({ query, suggestions: [], failed: true });
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  function select(suggestion: LocationSuggestion) {
    setSelectedLabel(suggestion.label);
    setOpen(false);
    setActive(-1);
    onSelect(suggestion);
  }

  return (
    <div className="grid gap-2">
      <label htmlFor="location" className="text-sm font-semibold">Location</label>
      <div className="relative">
        <input
          id="location" name="location" required minLength={3} maxLength={250} autoComplete="off"
          role="combobox" aria-autocomplete="list" aria-expanded={expanded}
          aria-controls={expanded ? "location-options" : undefined}
          aria-activedescendant={expanded && active >= 0 ? `location-option-${active}` : undefined}
          aria-invalid={Boolean(error)} aria-describedby={error ? "location-hint location-error" : "location-hint"}
          className={className} value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setActive(-1); }}
          onChange={(event) => {
            setOpen(true);
            setActive(-1);
            setSelectedLabel("");
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              setOpen(false);
              setActive(-1);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              setOpen(true);
              if (!suggestions.length) return;
              event.preventDefault();
              const offset = event.key === "ArrowDown" ? 1 : -1;
              setActive((index) => index < 0 && offset < 0 ? suggestions.length - 1 : (index + offset + suggestions.length) % suggestions.length);
            } else if (event.key === "Enter" && expanded && suggestions[active]) {
              event.preventDefault();
              select(suggestions[active]);
            }
          }}
        />
        {expanded && (
          <ul id="location-options" role="listbox" aria-label="Suggested locations" className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-card py-1 shadow-lg">
            {suggestions.map((suggestion, index) => (
              <li key={`${suggestion.label}-${suggestion.latitude}-${suggestion.longitude}-${index}`}
                id={`location-option-${index}`} role="option" aria-selected={active === index}
                onMouseDown={(event) => event.preventDefault()} onClick={() => select(suggestion)}
                className="flex cursor-pointer items-start gap-2 px-3 py-2.5 text-sm hover:bg-muted aria-selected:bg-muted">
                <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                <span className="min-w-0 wrap-anywhere">{suggestion.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p id="location-hint" className="text-sm text-muted-foreground">
        Search for a street, address, or landmark. Choose a match to fill in its coordinates.
      </p>
      {query && (!result || result.failed || !suggestions.length) && (
        <p role="status" className="text-sm text-muted-foreground">
          {!result ? "Searching the map…" : result.failed ? "Map suggestions are unavailable. You can still enter the location manually." : "No map matches. Try adding the city or enter the location manually."}
        </p>
      )}
      <p className="text-xs text-muted-foreground">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap contributors</a></p>
      {error && <p id="location-error" role="alert" className="text-sm text-red-800">{error}</p>}
    </div>
  );
}
