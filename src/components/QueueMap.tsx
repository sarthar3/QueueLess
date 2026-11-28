import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { CrowdLevel, LocationSummary } from '../../shared/types';

interface QueueMapProps {
  locations: LocationSummary[];
  selectedId: string | null;
  matchedIds: string[];
  onSelect: (id: string) => void;
}

const CROWD_COLORS: Record<CrowdLevel, string> = {
  short: '#059669',
  moderate: '#d97706',
  heavy: '#e11d48',
  unknown: '#64748b',
};

export function QueueMap({
  locations,
  selectedId,
  matchedIds,
  onSelect,
}: QueueMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [11.012, 76.975],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    for (const loc of locations) {
      const isSelected = loc.id === selectedId;
      const isMatched = matchedIds.includes(loc.id);
      const color = CROWD_COLORS[loc.crowdLevel];

      const marker = L.circleMarker([loc.lat, loc.lng], {
        radius: isSelected ? 13 : isMatched ? 11 : 9,
        color: isSelected ? '#2E3440' : isMatched ? '#B9572F' : '#ffffff',
        weight: isSelected ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const waitLabel =
        loc.nowServingToken !== null
          ? `Now serving: Token #${loc.nowServingToken}`
          : loc.overallWaitMinutes !== null
            ? `${loc.overallWaitMinutes} min wait (Reported)`
            : 'No current report';
      const predLabel =
        loc.estimated30Min !== null ? `~${loc.estimated30Min} min in 30m (Est.)` : '';

      marker.bindPopup(
        `<div style="min-width:170px">
          <div style="font-weight:700;font-size:13px;margin-bottom:2px;color:#2E3440">${loc.name}</div>
          <div style="font-size:11px;color:#5B626E;margin-bottom:4px">${loc.category.toUpperCase()} · ${loc.distanceKm} km</div>
          <div style="font-size:12px;font-weight:600;color:${color}">${waitLabel}</div>
          ${predLabel ? `<div style="font-size:11px;color:#B9572F;font-weight:600">${predLabel}</div>` : ''}
        </div>`
      );

      marker.on('click', () => onSelect(loc.id));
      marker.addTo(group);

      if (isSelected) {
        map.panTo([loc.lat, loc.lng], { animate: true });
      }
    }
  }, [locations, selectedId, matchedIds, onSelect]);

  return (
    <div className="relative rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 bg-white">
        <span className="text-sm font-bold text-slate-800">
          Interactive Queue Map (Coimbatore)
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Short (&le;15m)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Moderate (16-30m)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Heavy (&gt;30m)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Expired / None
          </span>
        </div>
      </div>
      <div ref={containerRef} className="h-[320px] w-full bg-slate-100" />
    </div>
  );
}
