/**
 * Web Audio API dual-tone emergency siren alarm with optional device vibration.
 * Generates audio completely locally (works offline, no external media files required).
 */

interface AlarmController {
  start: () => boolean;
  stop: () => void;
  isPlaying: () => boolean;
}

export function createEmergencyAlarm(): AlarmController {
  let audioCtx: AudioContext | null = null;
  let oscillator: OscillatorNode | null = null;
  let gainNode: GainNode | null = null;
  let toneInterval: number | null = null;
  let vibrateInterval: number | null = null;
  let highTone = true;
  let active = false;

  const stop = () => {
    active = false;
    if (toneInterval !== null) {
      window.clearInterval(toneInterval);
      toneInterval = null;
    }
    if (vibrateInterval !== null) {
      window.clearInterval(vibrateInterval);
      vibrateInterval = null;
    }
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(0);
      }
    } catch {
      // Ignore vibration API errors
    }
    if (oscillator) {
      try {
        oscillator.stop();
        oscillator.disconnect();
      } catch {
        // Already stopped
      }
      oscillator = null;
    }
    if (gainNode) {
      try {
        gainNode.disconnect();
      } catch {
        // Already disconnected
      }
      gainNode = null;
    }
    if (audioCtx) {
      try {
        void audioCtx.close();
      } catch {
        // Ignore close errors
      }
      audioCtx = null;
    }
  };

  const start = (): boolean => {
    if (active) return true;
    active = true;

    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([450, 150, 450, 150, 600]);
        vibrateInterval = window.setInterval(() => {
          try {
            navigator.vibrate([450, 150, 450, 150, 600]);
          } catch {
            // Ignore
          }
        }, 2000);
      }
    } catch {
      // Vibration optional
    }

    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return false;

      audioCtx = new AudioContextCtor();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }

      oscillator = audioCtx.createOscillator();
      gainNode = audioCtx.createGain();
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(980, audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0.32, audioCtx.currentTime);

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start();

      highTone = true;
      toneInterval = window.setInterval(() => {
        if (!oscillator || !audioCtx) return;
        highTone = !highTone;
        const targetFreq = highTone ? 1040 : 720;
        oscillator.frequency.setTargetAtTime(targetFreq, audioCtx.currentTime, 0.04);
      }, 360);

      return true;
    } catch {
      return false;
    }
  };

  return {
    start,
    stop,
    isPlaying: () => active,
  };
}
