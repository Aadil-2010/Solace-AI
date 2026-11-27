import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { ComplianceStatus } from '../types/solace';

export function SolaceSunMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 22.5H27"
        stroke="#EA580C"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M9.5 22.5C9.5 18.9101 12.4101 16 16 16C19.5899 16 22.5 18.9101 22.5 22.5"
        fill="#FBBF24"
        fillOpacity="0.28"
        stroke="#EA580C"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M16 7.5V10.5M8.5 12L10.6 14.1M23.5 12L21.4 14.1"
        stroke="#F59E0B"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SolaceMascotAvatar({
  mood = 'calm',
  size = 'md',
  className = '',
}: {
  mood?: 'calm' | 'listening' | 'speaking' | 'concerned';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';

  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-full shrink-0 select-none ${dims} ${className}`}
      aria-hidden="true"
    >
      {/* Gentle breathing / speaking glow ring */}
      <span
        className={`absolute inset-0 rounded-full transition-transform duration-500 ${
          mood === 'speaking'
            ? 'bg-amber-300/45 scale-110 animate-pulse'
            : mood === 'listening'
              ? 'bg-orange-300/40 scale-105 animate-pulse'
              : 'bg-amber-100/60 scale-100'
        }`}
      />
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative w-full h-full drop-shadow-xs"
      >
        <defs>
          <radialGradient id="sunnyFaceGrad" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="65%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#F59E0B" />
          </radialGradient>
        </defs>

        {/* Soft rounded sunbeam petals */}
        <g stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round" opacity="0.88">
          <line x1="32" y1="4" x2="32" y2="9" />
          <line x1="32" y1="55" x2="32" y2="60" />
          <line x1="4" y1="32" x2="9" y2="32" />
          <line x1="55" y1="32" x2="60" y2="32" />
          <line x1="12.2" y1="12.2" x2="15.8" y2="15.8" />
          <line x1="48.2" y1="48.2" x2="51.8" y2="51.8" />
          <line x1="51.8" y1="12.2" x2="48.2" y2="15.8" />
          <line x1="15.8" y1="48.2" x2="12.2" y2="51.8" />
        </g>

        {/* Main warm plush sun-spirit body */}
        <circle
          cx="32"
          cy="32"
          r="20"
          fill="url(#sunnyFaceGrad)"
          stroke="#EA580C"
          strokeWidth="1.75"
        />

        {/* Little sprout leaf tuft on top */}
        <path
          d="M32 12C32 9 35.5 7 38 8.5C37.5 11.5 34.5 12.5 32 12Z"
          fill="#34D399"
          stroke="#059669"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        {/* Rosy cheeks */}
        <ellipse cx="21.5" cy="36" rx="3.2" ry="2" fill="#FB7185" opacity="0.45" />
        <ellipse cx="42.5" cy="36" rx="3.2" ry="2" fill="#FB7185" opacity="0.45" />

        {/* Expressive cute eyes */}
        {mood === 'calm' || mood === 'concerned' ? (
          <>
            <circle cx="24.5" cy="29.5" r="2.4" fill="#1F2937" />
            <circle cx="25.2" cy="28.7" r="0.85" fill="#FFFFFF" />
            <circle cx="39.5" cy="29.5" r="2.4" fill="#1F2937" />
            <circle cx="40.2" cy="28.7" r="0.85" fill="#FFFFFF" />
          </>
        ) : (
          <>
            {/* Happy / engaged curved eyes when speaking or listening */}
            <path
              d="M22 30.5C22.8 28.2 26.2 28.2 27 30.5"
              stroke="#1F2937"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d="M37 30.5C37.8 28.2 41.2 28.2 42 30.5"
              stroke="#1F2937"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Mouth expression */}
        {mood === 'speaking' ? (
          <ellipse cx="32" cy="37.5" rx="3.2" ry="2.6" fill="#EA580C" />
        ) : mood === 'concerned' ? (
          <path
            d="M28.5 38.5C30.2 37.3 33.8 37.3 35.5 38.5"
            stroke="#1F2937"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M27.5 36.5C29.2 39 34.8 39 36.5 36.5"
            stroke="#1F2937"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        )}
      </svg>
    </div>
  );
}

export function ComplianceStatusLabel({ status }: { status: ComplianceStatus }) {
  switch (status) {
    case 'VERIFIED SAFE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>VERIFIED SAFE</span>
        </span>
      );
    case 'DUE SOON':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <Clock className="w-4 h-4 shrink-0" />
          <span>DUE SOON</span>
        </span>
      );
    case 'MISSED PUNCH-IN':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>MISSED PUNCH-IN</span>
        </span>
      );
    case 'TOUGH MOMENT ALERT':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EA580C]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>TOUGH MOMENT ALERT</span>
        </span>
      );
    case 'DEVICE GUARD FLAG':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>DEVICE GUARD FLAG</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{status}</span>
        </span>
      );
  }
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
