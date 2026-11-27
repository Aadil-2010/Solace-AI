import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { Crosshair, MapPin, ShieldAlert, ShieldCheck } from 'lucide-react';

interface MapsRuntimeContextValue {
  hasApiKey: boolean;
  quotaExceeded: boolean;
}

export const MapsRuntimeContext = createContext<MapsRuntimeContextValue>({
  hasApiKey: false,
  quotaExceeded: false,
});

export function useMapsRuntime() {
  return useContext(MapsRuntimeContext);
}

export interface SolaceLiveLocationMapProps {
  memberName: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  updatedAtLabel: string;
  accessScopeLabel: string;
  isCrisisActive?: boolean;
  crisisNote?: string;
  heightClassName?: string;
}

function RecenterControl({
  lat,
  lng,
}: {
  lat: number;
  lng: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, lat, lng]);

  return (
    <button
      type="button"
      onClick={() => {
        if (!map) return;
        map.panTo({ lat, lng });
        map.setZoom(15);
      }}
      aria-label="Recenter map on live location"
      className="absolute bottom-3 left-3 z-10 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/95 backdrop-blur-xs border border-[#E5E7EB] hover:border-[#EA580C] shadow-sm text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 cursor-pointer"
    >
      <Crosshair className="w-3.5 h-3.5 text-[#EA580C]" />
      <span>Recenter Pin</span>
    </button>
  );
}

function LivePinContent({
  memberName,
  latitude,
  longitude,
  accuracyMeters,
  updatedAtLabel,
  accessScopeLabel,
  isCrisisActive,
  crisisNote,
}: SolaceLiveLocationMapProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(true);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: latitude, lng: longitude }}
        title={`${memberName} — ${accessScopeLabel}`}
        onClick={() => setInfoOpen((open) => !open)}
      >
        <Pin
          background={isCrisisActive ? '#DC2626' : '#059669'}
          borderColor={isCrisisActive ? '#991B1B' : '#065F46'}
          glyphColor="#FFFFFF"
        />
      </AdvancedMarker>

      {infoOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setInfoOpen(false)}>
          <div className="p-1 max-w-[230px] space-y-1 text-[#1F2937]">
            <p className="text-xs font-bold leading-snug">{memberName}</p>
            <p
              className={`text-[11px] font-semibold ${
                isCrisisActive ? 'text-[#DC2626]' : 'text-emerald-700'
              }`}
            >
              {accessScopeLabel}
            </p>
            <p className="text-[11px] font-mono text-gray-600">
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
              {accuracyMeters !== undefined ? ` (±${accuracyMeters}m)` : ''}
            </p>
            <p className="text-[10px] text-gray-500">Updated {updatedAtLabel}</p>
            {crisisNote && crisisNote.trim().length > 0 && (
              <p className="text-[11px] text-[#B91C1C] bg-red-50 rounded px-1.5 py-1 border border-red-200">
                Crisis note: {crisisNote}
              </p>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapsCanvasInner(props: SolaceLiveLocationMapProps) {
  const apiStatus = useApiLoadingStatus();
  const { quotaExceeded } = useMapsRuntime();

  const isUnavailable =
    quotaExceeded ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  if (isUnavailable) {
    return (
      <div
        className={`${props.heightClassName || 'h-72 sm:h-80'} w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-5 flex flex-col justify-center items-center text-center space-y-2.5`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            props.isCrisisActive
              ? 'bg-red-50 text-[#DC2626]'
              : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {props.isCrisisActive ? (
            <ShieldAlert className="w-5 h-5" />
          ) : (
            <MapPin className="w-5 h-5" />
          )}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold text-[#1F2937]">
            {props.memberName} · {props.accessScopeLabel}
          </p>
          <p className="font-mono-tabular text-xs font-semibold text-[#EA580C]">
            {props.latitude.toFixed(5)}, {props.longitude.toFixed(5)}
            {props.accuracyMeters !== undefined ? ` (±${props.accuracyMeters}m)` : ''}
          </p>
          <p className="text-[11px] text-gray-500">
            Updated {props.updatedAtLabel} · Google Map tile preview unavailable right now
          </p>
          {props.crisisNote && (
            <p className="text-[11px] font-medium text-[#B91C1C]">
              Crisis note: {props.crisisNote}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative ${props.heightClassName || 'h-72 sm:h-80'} w-full rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#FFFDF9]`}
    >
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        defaultCenter={{ lat: props.latitude, lng: props.longitude }}
        defaultZoom={15}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        style={{ width: '100%', height: '100%' }}
      >
        <LivePinContent {...props} />
        <RecenterControl lat={props.latitude} lng={props.longitude} />
      </GoogleMap>
    </div>
  );
}

export function SolaceLiveLocationMap(props: SolaceLiveLocationMapProps) {
  const { hasApiKey, quotaExceeded } = useMapsRuntime();

  if (!hasApiKey || quotaExceeded) {
    return (
      <div
        className={`${props.heightClassName || 'h-72 sm:h-80'} w-full rounded-xl bg-[#FFFDF9] border border-[#E5E7EB] p-5 flex flex-col justify-center items-center text-center space-y-2.5`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            props.isCrisisActive
              ? 'bg-red-50 text-[#DC2626]'
              : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {props.isCrisisActive ? (
            <ShieldAlert className="w-5 h-5" />
          ) : (
            <ShieldCheck className="w-5 h-5" />
          )}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold text-[#1F2937]">
            {props.memberName} · {props.accessScopeLabel}
          </p>
          <p className="font-mono-tabular text-xs font-semibold text-[#EA580C]">
            {props.latitude.toFixed(5)}, {props.longitude.toFixed(5)}
            {props.accuracyMeters !== undefined ? ` (±${props.accuracyMeters}m)` : ''}
          </p>
          <p className="text-[11px] text-gray-500">
            Updated {props.updatedAtLabel}
            {!hasApiKey
              ? ' · Interactive map disabled · Live GPS coordinates active'
              : ' · Demo map quota reached'}
          </p>
          {props.crisisNote && (
            <p className="text-[11px] font-medium text-[#B91C1C]">
              Crisis note: {props.crisisNote}
            </p>
          )}
        </div>
      </div>
    );
  }

  return <MapsCanvasInner {...props} />;
}
