import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Mic,
  MicOff,
  PhoneOff,
  User,
  Video,
} from 'lucide-react';
import { useSolace } from '../store/solaceStore';

interface WebRtcCallModalProps {
  isOpen: boolean;
  callType: 'voice' | 'video';
  patientId: string;
  peerName: string;
  peerSubtitle: string;
  canWriteSessionNote?: boolean;
  onClose: () => void;
}

export function WebRtcCallModal({
  isOpen,
  callType,
  patientId,
  peerName,
  peerSubtitle,
  canWriteSessionNote = false,
  onClose,
}: WebRtcCallModalProps) {
  const { addSessionNote } = useSolace();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(callType === 'video');
  const [mediaFallbackReason, setMediaFallbackReason] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [sessionNote, setSessionNote] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSeconds(0);
    setMuted(false);
    setCameraOn(callType === 'video');
    setMediaFallbackReason(null);
    setSessionNote('');
    setSavedNotice(false);

    let active = true;
    const startMedia = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMediaFallbackReason('Camera/mic preview unavailable in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType === 'video',
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current && callType === 'video') {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setMediaFallbackReason('Using warm avatar fallback (camera/mic permission not granted).');
      }
    };

    void startMedia();

    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);

    return () => {
      active = false;
      window.clearInterval(timer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, callType]);

  if (!isOpen) return null;

  const toggleMic = () => {
    const next = !muted;
    setMuted(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  const toggleCam = () => {
    const next = !cameraOn;
    setCameraOn(next);
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  const formatDuration = (total: number) => {
    const mins = Math.floor(total / 60)
      .toString()
      .padStart(2, '0');
    const secs = (total % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const handleEndAndSave = async () => {
    if (canWriteSessionNote && sessionNote.trim() && patientId) {
      await addSessionNote({
        patientId,
        patientName: peerName,
        durationSeconds: seconds,
        callType,
        note: sessionNote,
      });
    }
    onClose();
  };

  const handleSaveNoteOnly = async () => {
    if (!canWriteSessionNote || !sessionNote.trim() || !patientId) return;
    await addSessionNote({
      patientId,
      patientName: peerName,
      durationSeconds: seconds,
      callType,
      note: sessionNote,
    });
    setSavedNotice(true);
    setSessionNote('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Consultation Session"
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-[#F3F4F6] shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div
          className={`${
            canWriteSessionNote ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-[#1F2937] text-white p-6 flex flex-col justify-between min-h-[340px]`}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-amber-300 font-medium">
                {callType === 'video' ? 'Encrypted Video Session' : 'Encrypted Voice Session'}
              </p>
              <h3 className="font-display text-lg font-semibold mt-0.5">{peerName}</h3>
              <p className="text-xs text-gray-300">{peerSubtitle}</p>
            </div>
            <span className="font-mono-tabular text-sm font-semibold px-3 py-1 rounded-full bg-white/10">
              {formatDuration(seconds)}
            </span>
          </div>

          <div className="my-6 flex-1 flex items-center justify-center relative rounded-2xl bg-[#111827] border border-white/10 overflow-hidden min-h-[200px]">
            {callType === 'video' && cameraOn && !mediaFallbackReason ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#FBBF24] to-[#EA580C] flex items-center justify-center text-white shadow-lg">
                  <User className="w-9 h-9" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">{peerName}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    {mediaFallbackReason ||
                      (callType === 'voice' ? 'Audio channel active' : 'Camera paused')}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              className={`min-h-[44px] min-w-[44px] px-4 rounded-full inline-flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                muted
                  ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{muted ? 'Unmute' : 'Mute'}</span>
            </button>

            {callType === 'video' && (
              <button
                type="button"
                onClick={toggleCam}
                className={`min-h-[44px] min-w-[44px] px-4 rounded-full inline-flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                  !cameraOn
                    ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {cameraOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                <span>{cameraOn ? 'Camera On' : 'Camera Off'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleEndAndSave()}
              className="min-h-[44px] px-5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>End Call</span>
            </button>
          </div>
        </div>

        {canWriteSessionNote && (
          <div className="lg:col-span-5 p-6 bg-[#FFFDF9] flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#EA580C]">
                <Video className="w-4 h-4" />
                <span>Clinical Session Notes</span>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">
                Document clinical observations and care commitments for {peerName}.
              </p>
              <textarea
                rows={7}
                value={sessionNote}
                onChange={(e) => {
                  setSessionNote(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder="Write session observations or next care step..."
                className="w-full rounded-xl bg-white border border-[#E5E7EB] p-3.5 text-sm text-[#1F2937] focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div className="space-y-2.5">
              {savedNotice && (
                <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Session note saved to clinical timeline.</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleSaveNoteOnly()}
                disabled={!sessionNote.trim()}
                className="w-full min-h-[44px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                Save Session Note
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
