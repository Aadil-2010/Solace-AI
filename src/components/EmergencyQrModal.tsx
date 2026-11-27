import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QrCode, X, Printer, Phone, MapPin, ShieldAlert, CheckCircle2, User } from 'lucide-react';
import { generateEmergencyVCardData, generateQrMatrix } from '../utils/qrCodeGenerator';
import { solaceAudio } from '../utils/audioEngine';

interface EmergencyQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  memberName: string;
  allyName: string;
  allyPhone: string;
  address: string;
  clinicianName: string;
}

export function EmergencyQrModal({
  isOpen,
  onClose,
  memberName,
  allyName,
  allyPhone,
  address,
  clinicianName,
}: EmergencyQrModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const cleanAllyName = allyName || 'Trusted Ally';
  const cleanAllyPhone = allyPhone || 'Emergency Phone Not Provided';
  const cleanAddress = address || 'Registered Address Pending';
  const cleanMemberName = memberName || 'Member';
  const cleanClinician = clinicianName || 'Dr. Sharma';

  const vCardPayload = generateEmergencyVCardData({
    memberName: cleanMemberName,
    allyName: cleanAllyName,
    allyPhone: cleanAllyPhone,
    address: cleanAddress,
  });

  const qrMatrix = generateQrMatrix(vCardPayload, 25);

  const handlePrint = () => {
    solaceAudio.playSoftChime(587);
    window.print();
  };

  const handleCopyVCard = async () => {
    try {
      await navigator.clipboard.writeText(vCardPayload);
      setCopied(true);
      solaceAudio.playSoftChime(659);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          className="bg-white rounded-3xl border border-[#F3F4F6] shadow-2xl max-w-lg w-full overflow-hidden my-8"
        >
          {/* Modal Header */}
          <div className="bg-[#FFFDF9] border-b border-[#F3F4F6] px-6 py-5 flex items-center justify-between no-print">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-orange-50 text-[#EA580C] flex items-center justify-center">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-[#1F2937]">
                  First Responder Emergency QR Pass
                </h3>
                <p className="text-xs text-gray-500">
                  Quick access pass for emergency personnel &amp; trusted allies
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Printable Card Body */}
          <div className="p-6 sm:p-8 space-y-6 print:p-4">
            <div className="text-center space-y-2 border-b border-dashed border-gray-200 pb-6">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 text-[#DC2626] text-xs font-bold uppercase tracking-wider">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Emergency Medical &amp; Welfare Pass</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-[#1F2937]">
                {cleanMemberName}
              </h2>
              <p className="text-xs text-gray-500 font-mono-tabular">
                Solace Secure Recovery Network · ID: {cleanMemberName.toLowerCase().replace(/\s+/g, '_')}_pass
              </p>
            </div>

            {/* QR Code Graphic container */}
            <div className="flex flex-col items-center justify-center space-y-4 py-2">
              <div className="p-4 bg-white rounded-2xl border-2 border-[#1F2937] shadow-sm inline-block">
                <svg
                  viewBox="0 0 25 25"
                  className="w-48 h-48 sm:w-56 sm:h-56"
                  shapeRendering="crispEdges"
                >
                  <rect width="25" height="25" fill="#FFFFFF" />
                  {qrMatrix.map((row, r) =>
                    row.map((cell, c) =>
                      cell ? (
                        <rect
                          key={`qr-${r}-${c}`}
                          x={c}
                          y={r}
                          width="1"
                          height="1"
                          fill="#1F2937"
                        />
                      ) : null
                    )
                  )}
                </svg>
              </div>
              <p className="text-[11px] text-gray-500 text-center max-w-xs">
                Scan with any smartphone camera or QR reader to instantly import emergency contact details.
              </p>
            </div>

            {/* Emergency Contact Summary */}
            <div className="rounded-2xl bg-[#FFFDF9] border border-[#F3F4F6] p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="text-gray-500 font-medium">Primary Trusted Ally:</span>
                <span className="font-bold text-[#1F2937] text-right">
                  {cleanAllyName}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-gray-500 font-medium">Emergency Phone:</span>
                <a
                  href={`tel:${cleanAllyPhone}`}
                  className="font-bold text-[#EA580C] hover:underline inline-flex items-center gap-1 font-mono-tabular"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{cleanAllyPhone}</span>
                </a>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-gray-500 font-medium">Assigned Clinician:</span>
                <span className="font-semibold text-[#1F2937] text-right">
                  {cleanClinician}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-gray-500 font-medium">Registered Address:</span>
                <span className="text-gray-700 text-right max-w-[260px] inline-flex items-start gap-1 justify-end">
                  <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
                  <span>{cleanAddress}</span>
                </span>
              </div>
            </div>

            <p className="text-[11px] text-gray-400 text-center italic">
              First responders are authorized to contact the designated Trusted Ally immediately in case of emergency or welfare verification.
            </p>
          </div>

          {/* Modal Footer (No Print) */}
          <div className="bg-[#FFFDF9] border-t border-[#F3F4F6] px-6 py-4 flex flex-wrap items-center justify-between gap-3 no-print">
            <button
              type="button"
              onClick={() => void handleCopyVCard()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#EA580C] text-xs font-semibold text-[#1F2937] inline-flex items-center gap-2 cursor-pointer"
            >
              {copied ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>vCard Copied</span>
                </>
              ) : (
                <>
                  <User className="w-4 h-4 text-gray-500" />
                  <span>Copy vCard Payload</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <Printer className="w-4 h-4" />
                <span>Print QR Pass</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
