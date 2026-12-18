import React, { useState, useEffect, useRef } from 'react';
import { MapPin, Loader2 } from 'lucide-react';
import { searchLocations } from '../services/api';

export default function LocationAutocomplete({
  id,
  label,
  placeholder,
  value,
  onChange,
  demoMode,
  error,
}) {
  const [query, setQuery] = useState(value?.name || '');
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const containerRef = useRef(null);
  const skipNextFetch = useRef(false);

  useEffect(() => {
    if ((value?.name || '') !== query) {
      skipNextFetch.current = true;
      setQuery(value?.name || '');
    }
  }, [value?.name]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (skipNextFetch.current) {
      skipNextFetch.current = false;
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchLocations(trimmed, demoMode);
        setSuggestions(res.results || []);
        setOpen((res.results || []).length > 0);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query, demoMode]);

  const handleInputChange = (e) => {
    const text = e.target.value;
    setQuery(text);
    // Clear locked lat/lon when user edits text manually
    onChange({ name: text, lat: null, lon: null });
  };

  const handleSelect = (item) => {
    skipNextFetch.current = true;
    setQuery(item.name);
    setOpen(false);
    setSuggestions([]);
    onChange({ name: item.name, lat: item.lat, lon: item.lon });
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
      >
        {label}
      </label>
      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={id}
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full pl-9 pr-9 py-2.5 text-sm rounded-xl border bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-shadow ${
            error
              ? 'border-red-400 focus:ring-red-500/20 focus:border-red-500'
              : 'border-slate-200 focus:ring-teal-500/20 focus:border-teal-600'
          }`}
        />
        {searching && (
          <Loader2 className="w-4 h-4 text-teal-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {value?.lat != null && value?.lon != null && (
        <p className="mt-1 text-[11px] text-emerald-700 font-medium">
          Locked: {value.lat.toFixed(3)}, {value.lon.toFixed(3)}
        </p>
      )}
      {error && <p className="mt-1 text-xs text-red-600 font-medium">{error}</p>}

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-40 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100"
        >
          {suggestions.map((item, idx) => (
            <li key={`${item.name}-${idx}`}>
              <button
                type="button"
                onClick={() => handleSelect(item)}
                className="w-full text-left px-3.5 py-2.5 text-sm hover:bg-teal-50/70 transition-colors flex items-start justify-between gap-2"
              >
                <span className="text-slate-800 font-medium truncate">
                  {item.name}
                </span>
                <span className="text-[11px] text-slate-400 shrink-0 mt-0.5">
                  {item.lat.toFixed(2)}, {item.lon.toFixed(2)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
