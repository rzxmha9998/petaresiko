"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type L from "leaflet";
import { Marker, Popup } from "react-leaflet";
import { createOfficerAmbulanceIcon } from "./officerIcon";

interface SmoothAmbulanceMarkerProps {
  lat: number;
  lng: number;
  label: string;
  unitTim?: string;
  speedKmh?: number;
  isSelected?: boolean;
  isSelf?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}

export default function SmoothAmbulanceMarker({
  lat,
  lng,
  label,
  unitTim,
  speedKmh = 0,
  isSelected = false,
  isSelf = false,
  onClick,
  children,
}: SmoothAmbulanceMarkerProps) {
  const markerRef = useRef<L.Marker | null>(null);
  const currentPosRef = useRef<[number, number]>([lat, lng]);
  const animFrameRef = useRef<number | null>(null);

  const icon = useMemo(
    () =>
      createOfficerAmbulanceIcon({
        label,
        unitTim,
        speedKmh,
        isSelected,
        isSelf,
      }),
    [label, unitTim, speedKmh, isSelected, isSelf]
  );

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) {
      currentPosRef.current = [lat, lng];
      return;
    }

    const [startLat, startLng] = currentPosRef.current;
    const dLat = lat - startLat;
    const dLng = lng - startLng;

    if (Math.abs(dLat) < 1e-7 && Math.abs(dLng) < 1e-7) {
      return;
    }

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
    }

    const durationMs = 650;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Ease-out cubic for smooth vehicle glide
      const eased = 1 - Math.pow(1 - t, 3);
      const nextLat = startLat + dLat * eased;
      const nextLng = startLng + dLng * eased;

      currentPosRef.current = [nextLat, nextLng];
      marker.setLatLng([nextLat, nextLng]);

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [lat, lng]);

  return (
    <Marker
      ref={markerRef}
      position={[currentPosRef.current[0], currentPosRef.current[1]]}
      icon={icon}
      zIndexOffset={isSelf ? 1200 : isSelected ? 1000 : 800}
      eventHandlers={
        onClick
          ? {
              click: () => onClick(),
            }
          : undefined
      }
    >
      {children ? <Popup>{children}</Popup> : null}
    </Marker>
  );
}
