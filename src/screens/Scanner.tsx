import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { validBarcode } from '../lib/off';

type Detector = { detect: (src: CanvasImageSource | ImageBitmap) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

async function nativeDetector(): Promise<Detector | null> {
  const BD = (window as unknown as { BarcodeDetector?: DetectorCtor & { getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  if (!BD) return null;
  try {
    const supported = (await BD.getSupportedFormats?.()) ?? FORMATS;
    const formats = FORMATS.filter((f) => supported.includes(f));
    return formats.length ? new BD({ formats }) : null;
  } catch {
    return null;
  }
}

async function zxingReader() {
  const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
}

function cameraError(e: unknown): string {
  const name = (e as Error)?.name;
  if (!window.isSecureContext) return 'Die Kamera funktioniert nur über HTTPS. Öffne die App über ihre https-Adresse.';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Kamerazugriff wurde verweigert. iPhone: Einstellungen › Safari › Kamera › „Erlauben“ (bzw. bei der installierten App beim nächsten Start erlauben).';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Keine Kamera gefunden.';
  if (name === 'NotReadableError') return 'Die Kamera wird gerade von einer anderen App benutzt.';
  return 'Kamera konnte nicht gestartet werden.';
}

/** Live barcode scanner. Calls onCode once with a checksum-valid EAN/UPC code. */
export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [err, setErr] = useState('');
  const [manual, setManual] = useState('');
  const [photoMsg, setPhotoMsg] = useState('');
  const doneRef = useRef(false);
  const fire = (code: string) => {
    if (doneRef.current) return;
    if (!validBarcode(code)) return;
    doneRef.current = true;
    navigator.vibrate?.(40);
    onCode(code);
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    let controls: { stop: () => void } | null = null;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no media'), { name: 'NotFoundError' });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        v.setAttribute('playsinline', 'true');
        await v.play();
        setStatus('scanning');
        const det = await nativeDetector();
        if (det) {
          const loop = async () => {
            if (stopped || doneRef.current) return;
            try {
              const codes = await det.detect(v);
              if (codes[0]) fire(codes[0].rawValue);
            } catch {
              /* frame not ready */
            }
            timer = window.setTimeout(loop, 140);
          };
          loop();
        } else {
          const reader = await zxingReader();
          if (stopped) return;
          controls = await reader.decodeFromVideoElement(v, (res) => {
            if (res) fire(res.getText());
          });
        }
      } catch (e) {
        if (!stopped) {
          setStatus('error');
          setErr(cameraError(e));
        }
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      controls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fromPhoto = async (file: File) => {
    setPhotoMsg('Bild wird gelesen …');
    try {
      const det = await nativeDetector();
      if (det) {
        const bmp = await createImageBitmap(file);
        const codes = await det.detect(bmp);
        if (codes[0] && validBarcode(codes[0].rawValue)) return fire(codes[0].rawValue);
      } else {
        const reader = await zxingReader();
        const url = URL.createObjectURL(file);
        try {
          const res = await reader.decodeFromImageUrl(url);
          if (validBarcode(res.getText())) return fire(res.getText());
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      setPhotoMsg('Kein Barcode erkannt. Bitte näher und scharf fotografieren.');
    } catch {
      setPhotoMsg('Kein Barcode erkannt. Bitte näher und scharf fotografieren.');
    }
  };

  const manualOk = validBarcode(manual);
  return (
    <div>
      {status !== 'error' ? (
        <div className="scanner">
          <video ref={video} muted playsInline autoPlay />
          <div className="frame" />
          {status === 'scanning' && <div className="laser" />}
          <div className="msg">{status === 'starting' ? 'Kamera wird gestartet …' : 'Barcode in den Rahmen halten'}</div>
        </div>
      ) : (
        <div className="callout">
          <b>Kamera nicht verfügbar.</b> {err}
        </div>
      )}

      <div className="grid2" style={{ marginTop: 12 }}>
        <label className="btn" style={{ position: 'relative', overflow: 'hidden' }}>
          <Icon name="image" size={20} /> Foto wählen
          <input
            type="file"
            accept="image/*"
            onChange={(e) => e.target.files?.[0] && fromPhoto(e.target.files[0])}
            style={{ position: 'absolute', inset: 0, opacity: 0 }}
            aria-label="Foto mit Barcode wählen"
          />
        </label>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (manualOk) fire(manual.replace(/\D/g, ''));
          }}
          style={{ gap: 6 }}
        >
          <input
            id="ean"
            className="input num"
            inputMode="numeric"
            placeholder="EAN eingeben"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            aria-label="Barcode-Nummer eingeben"
          />
          <button className="icon-btn" disabled={!manualOk} aria-label="Barcode suchen" type="submit" style={{ opacity: manualOk ? 1 : 0.4 }}>
            <Icon name="check" />
          </button>
        </form>
      </div>
      {photoMsg && <p className="note">{photoMsg}</p>}
      {manual.replace(/\D/g, '').length >= 8 && !manualOk && <p className="note warn">Die Prüfziffer passt nicht – bitte Nummer kontrollieren.</p>}
    </div>
  );
}
