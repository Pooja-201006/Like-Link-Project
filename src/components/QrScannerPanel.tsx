import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CameraOff,
  Loader2,
  ScanLine,
  Upload,
} from 'lucide-react';
import { extractQrTokenFromInput } from '../services/qrProfileService';

export const QrScannerPanel: React.FC = () => {
  const navigate = useNavigate();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanningActiveRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    scanningActiveRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setStartingCamera(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleDecodedPayload = useCallback(
    (payload: string, source: 'camera' | 'image' | 'manual'): boolean => {
      const token = extractQrTokenFromInput(payload);
      if (!token) {
        if (source === 'manual') {
          setError('Enter a valid LIFE LINK responder link or secure QR token (starts with qr_).');
        } else {
          setError(
            'Unrecognized QR code. Only LIFE LINK Emergency QR Profile links can be opened here.'
          );
        }
        return false;
      }
      setError(null);
      stopCamera();
      navigate(`/responder/${token}`);
      return true;
    },
    [navigate, stopCamera]
  );

  const scanFrame = useCallback(() => {
    if (!scanningActiveRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width > 0 && height > 0) {
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          const decoded = jsQR(imageData.data, width, height, {
            inversionAttempts: 'dontInvert',
          });
          if (decoded?.data) {
            const matched = handleDecodedPayload(decoded.data, 'camera');
            if (matched) return;
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, [handleDecodedPayload]);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setError(
        'Camera scanning is not supported in this browser. Upload a QR image or paste the secure link below.'
      );
      return;
    }

    setStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        setStartingCamera(false);
        return;
      }
      video.srcObject = stream;
      await video.play();
      scanningActiveRef.current = true;
      setCameraActive(true);
      setStartingCamera(false);
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      stopCamera();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError(
          'Camera permission denied. Allow camera access in browser settings, upload a QR image, or enter the link manually.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError(
          'No camera detected on this device. Upload a QR image or enter the secure link manually.'
        );
      } else {
        setError(
          'Could not start camera scanner. Try uploading a QR code image or entering the secure link manually.'
        );
      }
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setDecodingImage(true);
    const objectUrl = URL.createObjectURL(file);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Could not read image file.'));
        image.src = objectUrl;
      });

      const canvas = canvasRef.current || document.createElement('canvas');
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Image processing unavailable in this browser.');

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
        inversionAttempts: 'attemptBoth',
      });

      if (!decoded?.data) {
        setError('No QR code detected in that image. Try a clearer, higher-contrast photo.');
        return;
      }

      handleDecodedPayload(decoded.data, 'image');
    } catch {
      setError('Could not decode that image file. Please try another PNG or JPEG image.');
    } finally {
      URL.revokeObjectURL(objectUrl);
      setDecodingImage(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleDecodedPayload(manualInput, 'manual');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">Scan Emergency QR Code</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Point your device camera at a LIFE LINK Emergency QR Card or upload an image file.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
              >
                <CameraOff className="h-4 w-4 text-[#DC2626]" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                disabled={startingCamera}
                onClick={() => void startCamera()}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
              >
                {startingCamera ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                Start Camera
              </button>
            )}

            <label className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B192C] hover:bg-slate-50">
              {decodingImage ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              Upload Image
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handleImageUpload(e)}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#DC2626] mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Video Preview */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-[#0B192C] aspect-[4/3] max-h-[380px] w-full flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          {cameraActive ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 sm:h-56 sm:w-56 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(11,25,44,0.35)]" />
            </div>
          ) : (
            <div className="px-6 text-center text-slate-300 space-y-2.5">
              <ScanLine className="mx-auto h-10 w-10 text-slate-400" />
              <p className="text-sm font-semibold text-white">Camera inactive</p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                Tap Start Camera to scan live, or upload a saved QR image. Scanning processes locally on your device.
              </p>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        </div>

        {/* Manual Link / Token Fallback */}
        <form onSubmit={handleManualSubmit} className="pt-4 border-t border-slate-100 space-y-2.5">
          <label htmlFor="manual-qr-input" className="block text-xs font-semibold text-slate-700">
            Or enter secure responder link / token manually
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="manual-qr-input"
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Paste /responder/qr_... link or token"
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-xs sm:text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-50 shrink-0"
            >
              Open Profile
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
