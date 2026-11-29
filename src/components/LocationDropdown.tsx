import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import type { LocationCategory, LocationCrowdSummary } from '../../shared/types';

interface LocationDropdownProps {
  locations: LocationCrowdSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const CATEGORY_LABELS: Record<LocationCategory, string> = {
  hospital: 'Hospital',
  public_office: 'Public Office',
  restaurant: 'Restaurant',
};

function crowdBadge(loc: LocationCrowdSummary): { label: string; className: string } {
  if (loc.reportsLastHour === 0) {
    return { label: 'No recent data', className: 'bg-slate-100 text-slate-600' };
  }
  switch (loc.currentCrowdLevel) {
    case 'less':
      return { label: 'Less crowd', className: 'bg-emerald-50 text-emerald-700' };
    case 'moderate':
      return { label: 'Moderate', className: 'bg-amber-50 text-amber-700' };
    case 'heavy':
      return { label: 'Very crowded', className: 'bg-rose-50 text-rose-700' };
    default:
      return { label: 'No recent data', className: 'bg-slate-100 text-slate-600' };
  }
}

export function LocationDropdown({
  locations,
  selectedId,
  onSelect,
}: LocationDropdownProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selected = locations.find((l) => l.locationId === selectedId) ?? null;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = locations.filter((loc) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      loc.locationName.toLowerCase().includes(q) ||
      loc.address.toLowerCase().includes(q) ||
      CATEGORY_LABELS[loc.category].toLowerCase().includes(q)
    );
  });

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor="location-search"
        className="block text-xs font-semibold uppercase tracking-wider text-[#5B626E] mb-1.5"
      >
        Coimbatore Locations ({locations.length})
      </label>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#5B626E]" />
        <input
          id="location-search"
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={
            selected
              ? `${selected.locationName} — search or pick another place...`
              : 'Search hospitals, public offices, restaurants...'
          }
          className="w-full rounded-xl border border-[#A9A39A]/60 bg-white pl-10 pr-10 py-3 text-sm text-[#2E3440] placeholder:text-[#5B626E] shadow-xs focus:border-[#B9572F] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle locations list"
          className="absolute right-2.5 rounded-lg p-1.5 text-[#5B626E] hover:bg-[#F2EFEA] transition"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute z-30 mt-1.5 w-full max-h-72 overflow-y-auto rounded-xl border border-[#A9A39A]/50 bg-white shadow-lg divide-y divide-[#A9A39A]/20"
        >
          {filtered.length === 0 ? (
            <div className="px-4 py-3 text-sm text-[#5B626E]">
              No matching Coimbatore location found.
            </div>
          ) : (
            filtered.map((loc) => {
              const badge = crowdBadge(loc);
              const isSelected = loc.locationId === selectedId;
              return (
                <button
                  key={loc.locationId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelect(loc.locationId);
                    setQuery('');
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition ${
                    isSelected ? 'bg-[#B9572F]/8' : 'hover:bg-[#F2EFEA]/70'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-[#2E3440]">
                      {loc.locationName}
                    </div>
                    <div className="text-xs text-[#5B626E]">
                      {CATEGORY_LABELS[loc.category]} · {loc.address}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
