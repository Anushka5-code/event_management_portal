import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

// onCode returns false if it is still busy, so the same code is tried again.
export default function QrScanner({ onCode }: { onCode: (text: string) => boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [error, setError] = useState('');

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let stopped = false;
    let last = '';
    const canvas = document.createElement('canvas');

    function read() {
      const video = videoRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!video || !ctx || video.videoWidth === 0) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(image.data, image.width, image.height);
      if (found?.data && found.data !== last && onCodeRef.current(found.data)) {
        last = found.data;
      }
    }

    async function start() {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (stopped || !videoRef.current) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        videoRef.current.srcObject = s;
        await videoRef.current.play();
        timer = window.setInterval(read, 250);
      } catch {
        if (!stopped) setError('Could not open the camera. Allow camera access, or paste the code.');
      }
    }

    void start();
    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  return <video ref={videoRef} muted playsInline className="w-full rounded-lg bg-black" />;
}