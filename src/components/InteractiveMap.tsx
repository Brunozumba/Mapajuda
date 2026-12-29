import React, { useEffect, useMemo, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import L from 'leaflet';
import {
  Search,
  MapPin,
  LocateFixed,
  RefreshCw,
  Phone,
  Navigation,
  HeartHandshake,
  ShieldCheck,
  X,
  Plus,
  Clock,
  Users,
  CheckCircle2,
  Layers,
  Building2,
  Package,
  Share2,
  Flag,
  KeyRound,
  Heart,
} from 'lucide-react';
import type {
  HelpRequest,
  DistributionPoint,
  FoodSurplus,
  Organization,
  Campaign,
  SocialCategory,
} from '../types';
import { REGIONS_ANGOLA } from '../services/territory';
import { SOCIAL_CATEGORIES, getCategoryMeta } from '../services/categories';

export type FeedScope = 'all' | 'requests' | 'points' | 'surpluses';

type SelectedMapItem =
  | { kind: 'request'; data: HelpRequest }
  | { kind: 'point'; data: DistributionPoint }
  | { kind: 'campaign'; data: Campaign }
  | { kind: 'surplus'; data: FoodSurplus };

interface InteractiveMapProps {
  helpRequests: HelpRequest[];
  distributionPoints: DistributionPoint[];
  surpluses: FoodSurplus[];
  campaigns?: Campaign[];
  organizations: Organization[];
  mapboxToken: string;
  isSyncing: boolean;
  onRefresh: () => void;
  onOpenHelpWizard: () => void;
  onOpenDonationModal: () => void;
  onOpenSupportPointModal: () => void;
  onOfferHelpToRequest: (request: HelpRequest) => void;
  onMarkRequestFulfilled: (requestId: string) => void;
  onConfirmAnonymousPin?: (requestId: string, pin: string) => Promise<boolean>;
  onReportSpam?: (requestId: string) => void;
  onReserveSurplus: (surplusId: string) => void;
  focusedPoint?: DistributionPoint | null;
  externalCategoryFilter?: SocialCategory | 'all' | null;
  externalScopeFilter?: FeedScope | null;
  sectionTitle?: string;
  sectionSubtitle?: string;
}

function createCirclePolygon(lng: number, lat: number, radiusMeters = 600, steps = 40) {
  const coords: [number, number][] = [];
  const earthRadius = 6378137;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dx = radiusMeters * Math.cos(angle);
    const dy = radiusMeters * Math.sin(angle);
    const dLat = (dy / earthRadius) * (180 / Math.PI);
    const dLng = (dx / (earthRadius * Math.cos(latRad))) * (180 / Math.PI);
    coords.push([lng + dLng, lat + dLat]);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [coords],
        },
      },
    ],
  };
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  return `há ${days}d`;
}

function urgencyLabel(urgency: HelpRequest['urgency']): string {
  switch (urgency) {
    case 'urgent':
      return 'Urgente';
    case 'high':
      return 'Prioridade alta';
    case 'normal':
      return 'Normal';
    default:
      return 'Baixa';
  }
}

function sanitizePhoneForWhatsApp(raw?: string): string {
  const digits = (raw || '+244923410220').replace(/\D/g, '');
  return digits.length >= 9 ? digits : '244923410220';
}

/**
 * 6-Color Semantic Map Pin System:
 * - Yellow (#EAB308): Active Social Help Request (Anonymous / Public)
 * - Orange (#F97316): In Progress (Assumed by Volunteer or Organization)
 * - Red (#DC2626): Public Safety Alert / Immediate Risk
 * - Purple (#7C3AED): Public Infrastructure / Water / Energy Report
 * - Blue (#2563EB): Verified Organization Fixed Point or Active Campaign
 * - Green (#0284C7): Resolved / Fulfilled History ("Ver Impacto Realizado")
 */
export function getPinColorSpec(item: SelectedMapItem): {
  bgColor: string;
  textColor: string;
  labelLetter: string;
  statusTag: string;
  ariaTitle: string;
} {
  if (item.kind === 'request') {
    const req = item.data;
    if (req.status === 'fulfilled') {
      return {
        bgColor: '#0284C7',
        textColor: '#ffffff',
        labelLetter: '✓',
        statusTag: 'Resolvido / Ajudado',
        ariaTitle: req.safeDisplayName,
      };
    }
    if (req.status === 'in_progress' || req.status === 'matched') {
      return {
        bgColor: '#F97316',
        textColor: '#ffffff',
        labelLetter: 'A',
        statusTag: req.matchedOrgName ? `Em atendimento · ${req.matchedOrgName}` : 'Em atendimento',
        ariaTitle: req.safeDisplayName,
      };
    }
    if (req.category === 'seguranca') {
      return {
        bgColor: '#DC2626',
        textColor: '#ffffff',
        labelLetter: '!',
        statusTag: 'Alerta de Segurança',
        ariaTitle: req.safeDisplayName,
      };
    }
    if (req.category === 'agua' || req.category === 'energia') {
      return {
        bgColor: '#7C3AED',
        textColor: '#ffffff',
        labelLetter: 'S',
        statusTag: 'Denúncia Pública / Serviços',
        ariaTitle: req.safeDisplayName,
      };
    }
    return {
      bgColor: '#EAB308',
      textColor: '#0F172A',
      labelLetter: 'P',
      statusTag: 'Pedido Social Ativo',
      ariaTitle: req.safeDisplayName,
    };
  }
  if (item.kind === 'point') {
    return {
      bgColor: '#2563EB',
      textColor: '#ffffff',
      labelLetter: '+',
      statusTag: item.data.verifiedEntity ? 'Entidade Verificada ✓' : 'Ponto de Apoio',
      ariaTitle: item.data.name,
    };
  }
  if (item.kind === 'campaign') {
    return {
      bgColor: '#2563EB',
      textColor: '#ffffff',
      labelLetter: 'C',
      statusTag: 'Campanha Ativa',
      ariaTitle: item.data.title,
    };
  }
  return {
    bgColor: '#F97316',
    textColor: '#ffffff',
    labelLetter: 'D',
    statusTag: 'Doação Disponível',
    ariaTitle: item.data.title,
  };
}

interface MapCluster {
  id: string;
  lat: number;
  lng: number;
  items: SelectedMapItem[];
}

function clusterItemsByZoom(items: SelectedMapItem[], zoom: number): MapCluster[] {
  // No clustering at city/neighborhood zoom >= 11.5
  if (zoom >= 11.5) {
    return items.map((item) => {
      const lat = item.kind === 'campaign' ? item.data.lat ?? -8.8383 : item.data.lat;
      const lng = item.kind === 'campaign' ? item.data.lng ?? 13.2344 : item.data.lng;
      return { id: `${item.kind}-${item.data.id}`, lat, lng, items: [item] };
    });
  }

  // Lightweight grid clustering for fast 3G/4G performance
  const cellSize = zoom < 7 ? 1.4 : zoom < 9.5 ? 0.35 : 0.08;
  const buckets = new Map<string, SelectedMapItem[]>();

  for (const item of items) {
    const lat = item.kind === 'campaign' ? item.data.lat : item.data.lat;
    const lng = item.kind === 'campaign' ? item.data.lng : item.data.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const key = `${Math.floor(lat! / cellSize)}_${Math.floor(lng! / cellSize)}`;
    const list = buckets.get(key) || [];
    list.push(item);
    buckets.set(key, list);
  }

  const clusters: MapCluster[] = [];
  for (const [key, list] of buckets.entries()) {
    let sumLat = 0;
    let sumLng = 0;
    for (const item of list) {
      const lat = item.kind === 'campaign' ? item.data.lat ?? -8.8383 : item.data.lat;
      const lng = item.kind === 'campaign' ? item.data.lng ?? 13.2344 : item.data.lng;
      sumLat += lat;
      sumLng += lng;
    }
    clusters.push({
      id: `cl-${key}`,
      lat: sumLat / list.length,
      lng: sumLng / list.length,
      items: list,
    });
  }
  return clusters;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  helpRequests,
  distributionPoints,
  surpluses,
  campaigns = [],
  mapboxToken,
  isSyncing,
  onRefresh,
  onOpenHelpWizard,
  onOpenDonationModal,
  onOpenSupportPointModal,
  onOfferHelpToRequest,
  onMarkRequestFulfilled,
  onConfirmAnonymousPin,
  onReportSpam,
  onReserveSurplus,
  focusedPoint,
  externalCategoryFilter,
  externalScopeFilter,
  sectionTitle,
  sectionSubtitle,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProvince, setSelectedProvince] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<SocialCategory | 'all'>('all');
  const [feedScope, setFeedScope] = useState<FeedScope>('all');
  const [showResolvedImpact, setShowResolvedImpact] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<SelectedMapItem | null>(null);
  const [mapStyleMode, setMapStyleMode] = useState<'streets' | 'satellite'>('streets');
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [mapboxFailed, setMapboxFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [currentZoom, setCurrentZoom] = useState<number>(11);

  // Anonymous PIN confirmation input inside selected pin drawer
  const [pinInputOpen, setPinInputOpen] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapboxRef = useRef<mapboxgl.Map | null>(null);
  const mapboxMarkersRef = useRef<mapboxgl.Marker[]>([]);

  const leafletRef = useRef<L.Map | null>(null);
  const leafletLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const leafletCircleRef = useRef<L.Circle | null>(null);
  const hasMountedProvinceRef = useRef(false);

  const useMapboxEngine = Boolean(mapboxToken && mapboxToken.startsWith('pk.') && !mapboxFailed);

  useEffect(() => {
    if (externalCategoryFilter) {
      setSelectedCategory(externalCategoryFilter);
    }
  }, [externalCategoryFilter]);

  useEffect(() => {
    if (externalScopeFilter) {
      setFeedScope(externalScopeFilter);
    }
  }, [externalScopeFilter]);

  useEffect(() => {
    setPinInputOpen(false);
    setPinValue('');
    setPinFeedback(null);
  }, [selectedItem]);

  const resolvedCount = useMemo(
    () => helpRequests.filter((r) => r.status === 'fulfilled').length,
    [helpRequests]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return helpRequests.filter((req) => {
      if (req.status === 'cancelled' || req.status === 'rejected') return false;
      // Green history pins controlled by "Ver Impacto Realizado" switch
      if (req.status === 'fulfilled' && !showResolvedImpact) return false;
      if (selectedProvince !== 'all' && req.province.toLowerCase() !== selectedProvince.toLowerCase()) {
        return false;
      }
      if (selectedCategory !== 'all' && req.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        req.safeDisplayName.toLowerCase().includes(q) ||
        req.province.toLowerCase().includes(q) ||
        req.municipality.toLowerCase().includes(q) ||
        req.neighborhood.toLowerCase().includes(q) ||
        req.needs.some((n) => n.toLowerCase().includes(q)) ||
        (req.notes || '').toLowerCase().includes(q)
      );
    });
  }, [helpRequests, searchQuery, selectedProvince, selectedCategory, showResolvedImpact]);

  const filteredPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return distributionPoints.filter((pt) => {
      if (selectedProvince !== 'all' && pt.province.toLowerCase() !== selectedProvince.toLowerCase()) {
        return false;
      }
      if (selectedCategory !== 'all' && pt.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        pt.name.toLowerCase().includes(q) ||
        pt.organizationName.toLowerCase().includes(q) ||
        pt.province.toLowerCase().includes(q) ||
        pt.municipality.toLowerCase().includes(q) ||
        pt.supportType.toLowerCase().includes(q)
      );
    });
  }, [distributionPoints, searchQuery, selectedProvince, selectedCategory]);

  const filteredCampaignsOnMap = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (c.status !== 'active' || !Number.isFinite(c.lat) || !Number.isFinite(c.lng)) return false;
      if (selectedProvince !== 'all' && c.province.toLowerCase() !== selectedProvince.toLowerCase()) {
        return false;
      }
      if (selectedCategory !== 'all' && c.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.organizationName.toLowerCase().includes(q) ||
        c.province.toLowerCase().includes(q)
      );
    });
  }, [campaigns, searchQuery, selectedProvince, selectedCategory]);

  const filteredSurpluses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return surpluses.filter((s) => {
      if (s.status !== 'available') return false;
      if (selectedProvince !== 'all' && s.province.toLowerCase() !== selectedProvince.toLowerCase()) {
        return false;
      }
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.companyName.toLowerCase().includes(q) ||
        s.province.toLowerCase().includes(q) ||
        s.municipality.toLowerCase().includes(q)
      );
    });
  }, [surpluses, searchQuery, selectedProvince, selectedCategory]);

  const visibleItems: SelectedMapItem[] = useMemo(() => {
    const list: SelectedMapItem[] = [];
    if (feedScope === 'all' || feedScope === 'requests') {
      filteredRequests.forEach((data) => list.push({ kind: 'request', data }));
    }
    if (feedScope === 'all' || feedScope === 'points') {
      filteredPoints.forEach((data) => list.push({ kind: 'point', data }));
      filteredCampaignsOnMap.forEach((data) => list.push({ kind: 'campaign', data }));
    }
    if (feedScope === 'all' || feedScope === 'surpluses') {
      filteredSurpluses.forEach((data) => list.push({ kind: 'surplus', data }));
    }
    return list;
  }, [feedScope, filteredRequests, filteredPoints, filteredCampaignsOnMap, filteredSurpluses]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    helpRequests.forEach((r) => {
      if (r.status === 'cancelled' || r.status === 'rejected') return;
      if (r.status === 'fulfilled' && !showResolvedImpact) return;
      if (selectedProvince === 'all' || r.province.toLowerCase() === selectedProvince.toLowerCase()) {
        counts[r.category] = (counts[r.category] || 0) + 1;
      }
    });
    distributionPoints.forEach((p) => {
      if (selectedProvince === 'all' || p.province.toLowerCase() === selectedProvince.toLowerCase()) {
        counts[p.category] = (counts[p.category] || 0) + 1;
      }
    });
    return counts;
  }, [helpRequests, distributionPoints, selectedProvince, showResolvedImpact]);

  const safeFlyTo = (lat: number, lng: number, zoom = 13) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    if (mapboxRef.current) {
      try {
        mapboxRef.current.flyTo({ center: [lng, lat], zoom, duration: 850, essential: true });
      } catch {
        mapboxRef.current.jumpTo({ center: [lng, lat], zoom });
      }
      return;
    }

    if (leafletRef.current) {
      const targetZoom = Math.round(zoom);
      const size = leafletRef.current.getSize();
      if (size && size.x > 0 && size.y > 0) {
        try {
          leafletRef.current.flyTo([lat, lng], targetZoom, { duration: 0.7 });
        } catch {
          leafletRef.current.setView([lat, lng], targetZoom, { animate: false });
        }
      } else {
        leafletRef.current.setView([lat, lng], targetZoom, { animate: false });
      }
    }
  };

  // Initialize Map Engine
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    container.innerHTML = '';
    setMapReady(false);

    if (useMapboxEngine) {
      try {
        mapboxgl.accessToken = mapboxToken;
        const styleUrl =
          mapStyleMode === 'satellite'
            ? 'mapbox://styles/mapbox/satellite-streets-v12'
            : 'mapbox://styles/mapbox/streets-v12';

        const map = new mapboxgl.Map({
          container,
          style: styleUrl,
          center: [13.2344, -8.8383],
          zoom: 11,
          attributionControl: true,
        });

        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

        const observer = new ResizeObserver(() => {
          map.resize();
        });
        observer.observe(container);

        map.on('load', () => {
          map.resize();
          setCurrentZoom(map.getZoom());
          setMapReady(true);
        });
        map.on('zoomend', () => {
          setCurrentZoom(map.getZoom());
        });
        map.on('error', () => {
          setMapboxFailed(true);
        });

        mapboxRef.current = map;

        return () => {
          observer.disconnect();
          mapboxMarkersRef.current.forEach((m) => m.remove());
          mapboxMarkersRef.current = [];
          map.remove();
          mapboxRef.current = null;
          setMapReady(false);
        };
      } catch {
        setMapboxFailed(true);
        return;
      }
    }

    // Resilient Interactive Leaflet Map
    const lMap = L.map(container, {
      center: [-8.8383, 13.2344],
      zoom: 11,
      zoomControl: false,
    });

    L.control.zoom({ position: 'topright' }).addTo(lMap);

    const tileUrl =
      mapStyleMode === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution =
      mapStyleMode === 'satellite' ? '© Esri World Imagery' : '© OpenStreetMap contributors';

    L.tileLayer(tileUrl, {
      attribution,
      maxZoom: 19,
    }).addTo(lMap);

    const group = L.layerGroup().addTo(lMap);
    leafletRef.current = lMap;
    leafletLayerGroupRef.current = group;

    lMap.on('zoomend', () => {
      setCurrentZoom(lMap.getZoom());
    });

    const observer = new ResizeObserver(() => {
      lMap.invalidateSize();
    });
    observer.observe(container);

    const resizeTimer = window.setTimeout(() => {
      lMap.invalidateSize();
      setCurrentZoom(lMap.getZoom());
      setMapReady(true);
    }, 100);

    return () => {
      observer.disconnect();
      window.clearTimeout(resizeTimer);
      if (leafletCircleRef.current) {
        leafletCircleRef.current.remove();
        leafletCircleRef.current = null;
      }
      group.clearLayers();
      lMap.remove();
      leafletRef.current = null;
      leafletLayerGroupRef.current = null;
      setMapReady(false);
    };
  }, [useMapboxEngine, mapboxToken, mapStyleMode]);

  useEffect(() => {
    if (focusedPoint) {
      setSelectedItem({ kind: 'point', data: focusedPoint });
      safeFlyTo(focusedPoint.lat, focusedPoint.lng, 13);
    }
  }, [focusedPoint]);

  useEffect(() => {
    if (!mapReady) return;
    if (!hasMountedProvinceRef.current) {
      hasMountedProvinceRef.current = true;
      if (selectedProvince === 'all') return;
    }
    if (selectedProvince === 'all') {
      safeFlyTo(-11.2, 15.2, 6);
      return;
    }
    const region = REGIONS_ANGOLA.find(
      (r) => r.name.toLowerCase() === selectedProvince.toLowerCase()
    );
    if (region) {
      safeFlyTo(region.centerLat, region.centerLng, 11.5);
    }
  }, [selectedProvince, mapReady]);

  const clusters = useMemo(
    () => clusterItemsByZoom(visibleItems, currentZoom),
    [visibleItems, currentZoom]
  );

  // Sync Clustered & 6-Color Markers + Privacy Circle
  useEffect(() => {
    if (!mapReady) return;

    // 1. Mapbox GL Engine
    if (mapboxRef.current) {
      const map = mapboxRef.current;
      mapboxMarkersRef.current.forEach((m) => m.remove());
      mapboxMarkersRef.current = [];

      clusters.forEach((cluster) => {
        if (cluster.items.length > 1) {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'mapajuda-marker';
          el.style.width = '38px';
          el.style.height = '38px';
          el.style.backgroundColor = '#0F172A';
          el.style.color = '#ffffff';
          el.style.fontWeight = '800';
          el.style.fontSize = '13px';
          el.style.border = '3px solid #ffffff';
          el.setAttribute('aria-label', `${cluster.items.length} ocorrências agrupadas`);
          el.textContent = String(cluster.items.length);

          el.addEventListener('click', (e) => {
            e.stopPropagation();
            safeFlyTo(cluster.lat, cluster.lng, Math.min(14, currentZoom + 2.5));
          });

          const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
            .setLngLat([cluster.lng, cluster.lat])
            .addTo(map);
          mapboxMarkersRef.current.push(marker);
          return;
        }

        const item = cluster.items[0];
        const lat = cluster.lat;
        const lng = cluster.lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const isSelected =
          selectedItem?.kind === item.kind && selectedItem?.data.id === item.data.id;
        const { bgColor, textColor, labelLetter, ariaTitle } = getPinColorSpec(item);

        const el = document.createElement('button');
        el.type = 'button';
        el.className = `mapajuda-marker ${isSelected ? 'mapajuda-marker-selected' : ''}`;
        el.style.width = isSelected ? '38px' : '30px';
        el.style.height = isSelected ? '38px' : '30px';
        el.style.backgroundColor = bgColor;
        el.style.color = textColor;
        el.style.fontWeight = '800';
        el.style.fontSize = isSelected ? '15px' : '12px';
        el.setAttribute('aria-label', ariaTitle);
        el.textContent = labelLetter;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          setSelectedItem(item);
          safeFlyTo(lat, lng, 13.5);
        });

        const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([lng, lat])
          .addTo(map);
        mapboxMarkersRef.current.push(marker);
      });

      if (map.isStyleLoaded()) {
        const sourceId = 'privacy-radius-source';
        const fillLayerId = 'privacy-radius-fill';
        const lineLayerId = 'privacy-radius-line';

        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
        if (map.getLayer(lineLayerId)) map.removeLayer(lineLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);

        if (selectedItem?.kind === 'request') {
          const { lat, lng } = selectedItem.data;
          const { bgColor } = getPinColorSpec(selectedItem);
          map.addSource(sourceId, {
            type: 'geojson',
            data: createCirclePolygon(lng, lat, 600),
          });
          map.addLayer({
            id: fillLayerId,
            type: 'fill',
            source: sourceId,
            paint: { 'fill-color': bgColor, 'fill-opacity': 0.16 },
          });
          map.addLayer({
            id: lineLayerId,
            type: 'line',
            source: sourceId,
            paint: { 'line-color': bgColor, 'line-width': 1.5, 'line-dasharray': [3, 2] },
          });
        }
      }
      return;
    }

    // 2. Leaflet Engine
    if (leafletRef.current && leafletLayerGroupRef.current) {
      const lMap = leafletRef.current;
      const group = leafletLayerGroupRef.current;
      group.clearLayers();

      if (leafletCircleRef.current) {
        leafletCircleRef.current.remove();
        leafletCircleRef.current = null;
      }

      clusters.forEach((cluster) => {
        if (cluster.items.length > 1) {
          const icon = L.divIcon({
            className: 'mapajuda-leaflet-icon',
            iconSize: [38, 38],
            iconAnchor: [19, 19],
            html: `<div class="mapajuda-marker" style="width:38px;height:38px;background:#0F172A;color:#fff;font-weight:800;font-size:13px;border:3px solid #fff;">${cluster.items.length}</div>`,
          });
          const marker = L.marker([cluster.lat, cluster.lng], { icon }).addTo(group);
          marker.on('click', () => {
            safeFlyTo(cluster.lat, cluster.lng, Math.min(14, currentZoom + 2));
          });
          return;
        }

        const item = cluster.items[0];
        const lat = cluster.lat;
        const lng = cluster.lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const isSelected =
          selectedItem?.kind === item.kind && selectedItem?.data.id === item.data.id;
        const { bgColor, textColor, labelLetter } = getPinColorSpec(item);
        const size = isSelected ? 38 : 30;

        const icon = L.divIcon({
          className: 'mapajuda-leaflet-icon',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          html: `<div class="mapajuda-marker ${
            isSelected ? 'mapajuda-marker-selected' : ''
          }" style="width:${size}px;height:${size}px;background:${bgColor};color:${textColor};font-weight:800;font-size:${
            isSelected ? 15 : 12
          }px;">${labelLetter}</div>`,
        });

        const marker = L.marker([lat, lng], { icon }).addTo(group);
        marker.on('click', () => {
          setSelectedItem(item);
          safeFlyTo(lat, lng, 13.5);
        });
      });

      if (selectedItem?.kind === 'request') {
        const { lat, lng } = selectedItem.data;
        const { bgColor } = getPinColorSpec(selectedItem);
        leafletCircleRef.current = L.circle([lat, lng], {
          radius: 600,
          color: bgColor,
          weight: 1.5,
          dashArray: '4 4',
          fillColor: bgColor,
          fillOpacity: 0.16,
        }).addTo(lMap);
      }
    }
  }, [clusters, selectedItem, mapReady, currentZoom]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS indisponível.');
      return;
    }
    setGpsStatus('A localizar...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        safeFlyTo(pos.coords.latitude, pos.coords.longitude, 13);
        setGpsStatus('Centrado perto de si');
        setTimeout(() => setGpsStatus(null), 3000);
      },
      () => {
        setGpsStatus('Ative o GPS no navegador');
        setTimeout(() => setGpsStatus(null), 3500);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSelectCard = (item: SelectedMapItem) => {
    setSelectedItem(item);
    const lat = item.kind === 'campaign' ? item.data.lat ?? -8.8383 : item.data.lat;
    const lng = item.kind === 'campaign' ? item.data.lng ?? 13.2344 : item.data.lng;
    safeFlyTo(lat, lng, 13.5);
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedProvince('all');
    setSelectedCategory('all');
    setFeedScope('all');
  };

  const handlePinConfirmSubmit = async (e: React.FormEvent, requestId: string) => {
    e.preventDefault();
    if (!onConfirmAnonymousPin || !pinValue.trim()) return;
    const ok = await onConfirmAnonymousPin(requestId, pinValue.trim());
    if (ok) {
      setPinFeedback('Ajuda confirmada com o seu PIN! O pino passou para Azul Claro (Resolvido).');
      setPinInputOpen(false);
      setPinValue('');
    } else {
      setPinFeedback('PIN incorreto. Verifique o código gerado quando criou o pedido.');
    }
  };

  return (
    <section
      id="mapa-interativo"
      className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 space-y-5 scroll-mt-20"
    >
      {/* Clear Section Title + Action Buttons */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
            {sectionTitle?.trim() || 'Mapa colaborativo em tempo real — Angola'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600">
            {sectionSubtitle?.trim() ||
              'Pesquise o seu município à esquerda e clique em qualquer pino colorido no mapa ao lado para ajudar, partilhar no WhatsApp ou ver o impacto resolvido.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Ver Impacto Realizado Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={showResolvedImpact}
            onClick={() => setShowResolvedImpact((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              showResolvedImpact
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                showResolvedImpact ? 'bg-white' : 'bg-blue-600'
              }`}
              aria-hidden="true"
            />
            <span>Ver Impacto Realizado ({resolvedCount})</span>
          </button>

          <button
            type="button"
            onClick={onOpenSupportPointModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Registar Ponto</span>
          </button>

          <button
            type="button"
            onClick={onOpenDonationModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-blue-700 text-white hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Fazer Doação</span>
          </button>
        </div>
      </div>

      {/* Side-by-Side Split Layout: Left Panel (Filters & List) + Right Panel (Framed Map) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="relative sm:col-span-7">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Procurar bairro, água, comida..."
                  aria-label="Pesquisar pedidos e pontos de apoio"
                  className="w-full pl-10 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-5">
                <select
                  value={selectedProvince}
                  onChange={(e) => setSelectedProvince(e.target.value)}
                  aria-label="Escolher província de Angola"
                  className="w-full px-3 py-2.5 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  <option value="all">Toda Angola (18 províncias)</option>
                  {REGIONS_ANGOLA.map((region) => (
                    <option key={region.id} value={region.name}>
                      {region.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Segmented Filter */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
              {[
                {
                  id: 'all' as FeedScope,
                  label: 'Tudo',
                  count:
                    filteredRequests.length +
                    filteredPoints.length +
                    filteredCampaignsOnMap.length +
                    filteredSurpluses.length,
                },
                { id: 'requests' as FeedScope, label: 'Alertas', count: filteredRequests.length },
                {
                  id: 'points' as FeedScope,
                  label: 'Pontos',
                  count: filteredPoints.length + filteredCampaignsOnMap.length,
                },
                { id: 'surpluses' as FeedScope, label: 'Doações', count: filteredSurpluses.length },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeedScope(tab.id)}
                  className={`py-2 px-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate ${
                    feedScope === tab.id
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label} <span className="tabular-nums opacity-75">({tab.count})</span>
                </button>
              ))}
            </div>

            {/* Categories Filter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Filtrar por tipo de necessidade</span>
                {(selectedCategory !== 'all' || selectedProvince !== 'all' || searchQuery) && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-blue-700 hover:text-blue-800 font-semibold cursor-pointer"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedCategory === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Todas as áreas
                </button>

                {SOCIAL_CATEGORIES.map((cat) => {
                  const isActive = selectedCategory === cat.id;
                  const count = categoryCounts[cat.id] || 0;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(isActive ? 'all' : cat.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: isActive ? '#ffffff' : cat.pinColor }}
                        aria-hidden="true"
                      />
                      <span>{cat.shortLabel}</span>
                      {count > 0 && <span className="tabular-nums opacity-70">{count}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Count */}
          <div className="flex items-center justify-between px-1 text-xs text-slate-600">
            <span className="font-medium tabular-nums">
              {visibleItems.length === 1
                ? '1 registo encontrado'
                : `${visibleItems.length} registos encontrados`}
            </span>
            <span className="text-slate-500">Toque num cartão para focar no mapa</span>
          </div>

          {/* Scrollable List */}
          <div className="space-y-3 lg:max-h-[530px] lg:overflow-y-auto lg:pr-1">
            {visibleItems.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                <p className="text-base font-semibold text-slate-900">
                  Nenhum registo nesta pesquisa
                </p>
                <p className="text-sm text-slate-600">
                  Pode limpar os filtros para ver toda Angola ou publicar um pedido anónimo agora.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
                  >
                    Mostrar tudo
                  </button>
                  <button
                    type="button"
                    onClick={onOpenHelpWizard}
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                  >
                    Pedir Ajuda
                  </button>
                </div>
              </div>
            ) : (
              visibleItems.map((item) => {
                const isSelected =
                  selectedItem?.kind === item.kind && selectedItem?.data.id === item.data.id;
                const pinSpec = getPinColorSpec(item);

                if (item.kind === 'request') {
                  const req = item.data;
                  const meta = getCategoryMeta(req.category);
                  const isFulfilled = req.status === 'fulfilled';

                  return (
                    <article
                      key={`req-${req.id}`}
                      onClick={() => handleSelectCard(item)}
                      className={`bg-white rounded-2xl border p-4 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-slate-900 ring-1 ring-slate-900'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-950 leading-snug">
                          {req.safeDisplayName}
                        </h3>
                        <span
                          className="w-3 h-3 rounded-full shrink-0 mt-1.5"
                          style={{ backgroundColor: pinSpec.bgColor }}
                          title={pinSpec.statusTag}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1">
                        <span className="font-semibold text-slate-800">{pinSpec.statusTag}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${meta.textColor}`}>{meta.shortLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {req.municipality}, {req.province}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatRelativeTime(req.createdAt)}</span>
                      </div>

                      {req.notes && (
                        <p className="text-sm text-slate-600 mt-2.5 leading-relaxed line-clamp-2">
                          {req.notes}
                        </p>
                      )}

                      {isFulfilled && req.resolutionSummary && (
                        <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 mt-2">
                          Resolução ({req.resolvedBy || 'Rede MapaJuda'}): {req.resolutionSummary}
                        </p>
                      )}

                      <div className="mt-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">Precisa de: </span>
                        {req.needs.slice(0, 4).join(', ')}
                      </div>

                      <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 tabular-nums">
                          {req.householdTotal} {req.householdTotal === 1 ? 'pessoa' : 'pessoas'}
                          {req.childrenCount > 0 ? ` · ${req.childrenCount} crianças` : ''}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectCard(item);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer whitespace-nowrap"
                          >
                            Ver no mapa
                          </button>

                          {!isFulfilled && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOfferHelpToRequest(req);
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                            >
                              Ajudar
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                }

                if (item.kind === 'point') {
                  const pt = item.data;
                  const meta = getCategoryMeta(pt.category);

                  return (
                    <article
                      key={`pt-${pt.id}`}
                      onClick={() => handleSelectCard(item)}
                      className={`bg-white rounded-2xl border p-4 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-blue-700 ring-1 ring-blue-700'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-950 leading-snug">{pt.name}</h3>
                        <span
                          className="w-3 h-3 rounded-full shrink-0 mt-1.5 bg-blue-600"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1">
                        <span className="font-semibold text-blue-700">
                          {pt.verifiedEntity ? 'Entidade Verificada ✓' : 'Ponto de Apoio'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={meta.textColor}>{meta.shortLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {pt.municipality}, {pt.province}
                        </span>
                      </div>

                      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{pt.supportType}</p>

                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-600">
                        <span className="truncate">
                          {pt.daysOfWeek} · {pt.operatingHours}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectCard(item);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Ver no mapa
                        </button>
                      </div>
                    </article>
                  );
                }

                if (item.kind === 'campaign') {
                  const camp = item.data;
                  return (
                    <article
                      key={`camp-${camp.id}`}
                      onClick={() => handleSelectCard(item)}
                      className={`bg-white rounded-2xl border p-4 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-blue-700 ring-1 ring-blue-700'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-950 leading-snug">
                          {camp.title}
                        </h3>
                        <span
                          className="w-3 h-3 rounded-full shrink-0 mt-1.5 bg-blue-600"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1">
                        <span className="font-semibold text-blue-700">Campanha Ativa</span>
                        <span aria-hidden="true">·</span>
                        <span>{camp.organizationName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {camp.municipality}, {camp.province}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 mt-2 line-clamp-2">{camp.description}</p>
                    </article>
                  );
                }

                const surp = item.data;
                return (
                  <article
                    key={`surp-${surp.id}`}
                    onClick={() => handleSelectCard(item)}
                    className={`bg-white rounded-2xl border p-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-orange-600 ring-1 ring-orange-600'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <h3 className="text-base font-bold text-slate-950 leading-snug">{surp.title}</h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1">
                      <span className="font-semibold text-orange-700">Doação Disponível</span>
                      <span aria-hidden="true">·</span>
                      <span>{surp.companyName}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {surp.municipality}, {surp.province}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 mt-2">{surp.description}</p>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">Recolha: {surp.pickupWindow}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReserveSurplus(surp.id);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 cursor-pointer whitespace-nowrap"
                      >
                        Reservar recolha
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: Framed Side-by-Side Interactive Map */}
        <div className="lg:col-span-7 lg:sticky lg:top-20 space-y-3">
          <div className="relative h-[460px] sm:h-[540px] lg:h-[650px] w-full rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden shadow-xs">
            <div ref={mapContainerRef} className="w-full h-full z-0" />

            {/* Top-Left Map Controls */}
            <div className="absolute top-3 left-3 z-[410] flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUseGps}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 text-xs font-semibold border border-slate-200 shadow-xs cursor-pointer transition-colors"
              >
                <LocateFixed className="w-3.5 h-3.5 text-blue-700" />
                <span>{gpsStatus || 'Perto de mim'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMapStyleMode((prev) => (prev === 'streets' ? 'satellite' : 'streets'))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 text-xs font-semibold border border-slate-200 shadow-xs cursor-pointer transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-slate-600" />
                <span>{mapStyleMode === 'streets' ? 'Ver Satélite' : 'Ver Ruas'}</span>
              </button>

              <button
                type="button"
                onClick={onRefresh}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 text-xs font-semibold border border-slate-200 shadow-xs cursor-pointer transition-colors disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-600 ${isSyncing ? 'animate-spin' : ''}`}
                />
                <span>Atualizar</span>
              </button>
            </div>

            {/* Selected Pin Detail Drawer */}
            {selectedItem && (
              <div className="absolute bottom-3 left-3 right-3 sm:left-4 sm:right-4 z-[420] bg-white rounded-2xl border border-slate-200 shadow-lg p-4 sm:p-5 max-h-[72%] overflow-y-auto">
                <button
                  type="button"
                  aria-label="Fechar detalhes"
                  onClick={() => setSelectedItem(null)}
                  className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>

                {selectedItem.kind === 'request' &&
                  (() => {
                    const req = selectedItem.data;
                    const meta = getCategoryMeta(req.category);
                    const spec = getPinColorSpec(selectedItem);
                    const waPhone = sanitizePhoneForWhatsApp(req.whatsappPublic);
                    const shareUrl =
                      typeof window !== 'undefined' ? window.location.origin : 'https://mapajuda.ao';
                    const waShareText = encodeURIComponent(
                      `MapaJuda Angola: ${req.safeDisplayName} em ${req.municipality}, ${req.province}. Necessidade: ${req.needs.join(', ')}. Ajude ou partilhe: ${shareUrl}`
                    );
                    const waContactText = encodeURIComponent(
                      `Olá! Vi no MapaJuda o registo "${req.safeDisplayName}" (${req.municipality}, ${req.province}) e quero ajudar.`
                    );
                    const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${req.lat},${req.lng}`;

                    return (
                      <div className="space-y-3 pr-6">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: spec.bgColor }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-bold text-slate-700">{spec.statusTag}</span>
                          </div>
                          <h3 className="text-lg font-bold text-slate-950 mt-0.5">
                            {req.safeDisplayName}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                            <span className={`font-semibold ${meta.textColor}`}>{meta.label}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {req.neighborhood}, {req.municipality} ({req.province})
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-red-700">
                              {urgencyLabel(req.urgency)}
                            </span>
                          </div>
                        </div>

                        {req.category === 'seguranca' && req.status !== 'fulfilled' && (
                          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-950 flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">Emergência ativa? Ligue já:</span>
                            <div className="flex flex-wrap items-center gap-2.5 font-bold tabular-nums">
                              <a href="tel:111" className="underline">111 CISP</a>
                              <a href="tel:113" className="underline">113 Polícia</a>
                              <a href="tel:115" className="underline">115 Bombeiros</a>
                              <a href="tel:112" className="underline">112 Emergência Médica</a>
                            </div>
                          </div>
                        )}

                        {req.notes && (
                          <p className="text-sm text-slate-700 leading-relaxed">{req.notes}</p>
                        )}

                        {Array.isArray(req.mediaAttachments) && req.mediaAttachments.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {req.mediaAttachments.map((media) => {
                              if (
                                media.type === 'image' &&
                                media.dataUrl.startsWith('data:image/')
                              ) {
                                return (
                                  <img
                                    key={media.id}
                                    src={media.dataUrl}
                                    alt={media.fileName || 'Fotografia anexada'}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-36 object-cover rounded-xl border border-slate-200"
                                  />
                                );
                              }
                              if (
                                media.type === 'video' &&
                                media.dataUrl.startsWith('data:video/')
                              ) {
                                return (
                                  <video
                                    key={media.id}
                                    src={media.dataUrl}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="w-full max-h-44 rounded-xl border border-slate-200 bg-slate-950"
                                  />
                                );
                              }
                              return null;
                            })}
                          </div>
                        )}

                        {req.status === 'fulfilled' && (
                          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2 text-xs text-blue-950">
                            <div className="font-bold">
                              Resolvido por: {req.resolvedBy || req.matchedOrgName || 'Rede MapaJuda'}
                            </div>
                            {req.resolutionSummary && <p>{req.resolutionSummary}</p>}
                            {req.resolutionPhotoUrl && (
                              <img
                                src={req.resolutionPhotoUrl}
                                alt="Comprovativo fotográfico de resolução sem rostos"
                                referrerPolicy="no-referrer"
                                className="w-full max-h-40 object-cover rounded-lg border border-blue-200"
                              />
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100">
                          <div className="flex items-center gap-2">
                            <Users className="w-4 h-4 text-slate-400 shrink-0" />
                            <span className="tabular-nums">
                              {req.householdTotal} pessoas ({req.childrenCount} crianças,{' '}
                              {req.elderlyCount} idosos)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                            <span>Raio aproximado (~600m) · Privacidade protegida</span>
                          </div>
                        </div>

                        <div className="text-xs text-slate-700">
                          <span className="font-semibold text-slate-900">Necessidades: </span>
                          {req.needs.join(' · ')}
                        </div>

                        {pinFeedback && (
                          <p className="text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                            {pinFeedback}
                          </p>
                        )}

                        {pinInputOpen && onConfirmAnonymousPin && (
                          <form
                            onSubmit={(e) => handlePinConfirmSubmit(e, req.id)}
                            className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                          >
                            <input
                              type="text"
                              value={pinValue}
                              onChange={(e) => setPinValue(e.target.value)}
                              placeholder="Digite o PIN (ex: MJ-4821)"
                              className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            />
                            <button
                              type="submit"
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
                            >
                              Confirmar
                            </button>
                          </form>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {req.status !== 'fulfilled' && (
                            <button
                              type="button"
                              onClick={() => onOfferHelpToRequest(req)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                            >
                              <HeartHandshake className="w-4 h-4" />
                              <span>Assumir Ajuda</span>
                            </button>
                          )}

                          <a
                            href={`https://wa.me/?text=${waShareText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8]"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>

                          <a
                            href={`https://wa.me/${waPhone}?text=${waContactText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200"
                          >
                            <Phone className="w-3.5 h-3.5 text-blue-700" />
                            <span>Rede Local</span>
                          </a>

                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200"
                          >
                            <Navigation className="w-3.5 h-3.5 text-sky-700" />
                            <span>Rota</span>
                          </a>

                          {req.status !== 'fulfilled' && onConfirmAnonymousPin && (
                            <button
                              type="button"
                              onClick={() => setPinInputOpen((prev) => !prev)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Confirmar com PIN</span>
                            </button>
                          )}

                          {req.status !== 'fulfilled' && (
                            <button
                              type="button"
                              onClick={() => onMarkRequestFulfilled(req.id)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Já resolvido</span>
                            </button>
                          )}

                          {onReportSpam && (
                            <button
                              type="button"
                              onClick={() => onReportSpam(req.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              title="Reportar conteúdo falso ou spam"
                            >
                              <Flag className="w-3.5 h-3.5" />
                              <span>Spam</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                {selectedItem.kind === 'point' &&
                  (() => {
                    const pt = selectedItem.data;
                    const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${pt.lat},${pt.lng}`;
                    return (
                      <div className="space-y-3 pr-6">
                        <div>
                          <h3 className="text-lg font-bold text-slate-950">{pt.name}</h3>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mt-0.5">
                            <span className="font-semibold text-blue-700">
                              {pt.verifiedEntity
                                ? 'Entidade Verificada ✓'
                                : 'Ponto de Apoio Gratuito'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{pt.organizationName}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {pt.municipality}, {pt.province}
                            </span>
                          </div>
                        </div>

                        <p className="text-sm text-slate-700">{pt.supportType}</p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                            <span>
                              {pt.daysOfWeek}, {pt.operatingHours}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                            <span>{pt.addressApprox}</span>
                          </div>
                        </div>

                        <p className="text-xs text-slate-600">{pt.instructions}</p>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>Como Chegar</span>
                          </a>
                          <a
                            href={`tel:${pt.contactPhone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{pt.contactPhone}</span>
                          </a>
                        </div>
                      </div>
                    );
                  })()}

                {selectedItem.kind === 'campaign' &&
                  (() => {
                    const camp = selectedItem.data;
                    const waText = encodeURIComponent(
                      `Participe na campanha "${camp.title}" (${camp.organizationName}) no MapaJuda Angola — ${camp.municipality}, ${camp.province}.`
                    );
                    return (
                      <div className="space-y-3 pr-6">
                        <div>
                          <span className="text-xs font-bold text-blue-700">
                            Campanha Ativa no Mapa
                          </span>
                          <h3 className="text-lg font-bold text-slate-950">{camp.title}</h3>
                          <p className="text-xs text-slate-500">
                            {camp.organizationName} · {camp.municipality}, {camp.province}
                          </p>
                        </div>
                        <p className="text-sm text-slate-700">{camp.description}</p>
                        {camp.collectionPoint && (
                          <p className="text-xs text-slate-600 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                            Ponto de recolha: {camp.collectionPoint}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={onOpenDonationModal}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                          >
                            <Heart className="w-3.5 h-3.5" />
                            <span>Apoiar Campanha</span>
                          </button>
                          <a
                            href={`https://wa.me/?text=${waText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8]"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Partilhar no WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    );
                  })()}

                {selectedItem.kind === 'surplus' &&
                  (() => {
                    const surp = selectedItem.data;
                    const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${surp.lat},${surp.lng}`;
                    return (
                      <div className="space-y-3 pr-6">
                        <div>
                          <h3 className="text-lg font-bold text-slate-950">{surp.title}</h3>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mt-0.5">
                            <span className="font-semibold text-orange-700">Doação Disponível</span>
                            <span aria-hidden="true">·</span>
                            <span>{surp.companyName}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {surp.municipality}, {surp.province}
                            </span>
                          </div>
                        </div>
                        <p className="text-sm text-slate-700">{surp.description}</p>
                        <div className="text-xs text-slate-600 flex items-center gap-2 bg-slate-50 rounded-xl p-3 border border-slate-100">
                          <Package className="w-4 h-4 text-orange-600 shrink-0" />
                          <span>
                            Recolha: {surp.pickupWindow} · {surp.address}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onReserveSurplus(surp.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Reservar para Recolha</span>
                          </button>
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>Ver Local</span>
                          </a>
                        </div>
                      </div>
                    );
                  })()}
              </div>
            )}
          </div>

          {/* 6-Color Semantic Map Legend */}
          <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 space-y-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="w-3 h-3 rounded-full bg-yellow-500 inline-block" aria-hidden="true" />
                Pedido Social (Anónimo)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="w-3 h-3 rounded-full bg-orange-500 inline-block" aria-hidden="true" />
                Em Atendimento
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="w-3 h-3 rounded-full bg-red-600 inline-block" aria-hidden="true" />
                Segurança Pública
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="w-3 h-3 rounded-full bg-violet-600 inline-block" aria-hidden="true" />
                Água / Luz / Serviços
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" aria-hidden="true" />
                Entidade Verificada / Campanha
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span className="w-3 h-3 rounded-full bg-sky-600 inline-block" aria-hidden="true" />
                Resolvido (Impacto)
              </span>
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span>
                Moradas de famílias são aproximadas (~600m) por privacidade · Zoom automático agrupa pinos para redes 3G/4G.
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
