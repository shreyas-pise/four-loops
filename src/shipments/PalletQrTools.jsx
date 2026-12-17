import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { formatPalletQrPayload, parsePalletQrPayload } from "./qr.js";

function playScanTone() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    osc.onended = () => ctx.close().catch(() => {});
  } catch {
    // Audio feedback is optional.
  }
}

function decodeImageData(imageData) {
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "dontInvert",
  });
  return result?.data ?? null;
}

export function PalletQrLabels({ shipment }) {
  const [open, setOpen] = useState(false);
  const [labels, setLabels] = useState([]);
  const [genError, setGenError] = useState(null);

  useEffect(() => {
    setOpen(false);
    setLabels([]);
    setGenError(null);
  }, [shipment?.id]);

  useEffect(() => {
    if (!open || !shipment?.id || !Number.isInteger(shipment?.palletCount)) return undefined;
    let active = true;

    async function buildAll() {
      try {
        const items = [];
        for (let n = 1; n <= shipment.palletCount; n++) {
          const payload = formatPalletQrPayload(shipment.id, n);
          const dataUrl = await QRCode.toDataURL(payload, {
            width: 240,
            margin: 2,
            color: { dark: "#0f172a", light: "#ffffff" },
          });
          items.push({ palletNo: n, payload, dataUrl });
        }
        if (active) {
          setLabels(items);
          setGenError(null);
        }
      } catch {
        if (active) setGenError("Could not generate QR labels for this shipment.");
      }
    }

    buildAll();
    return () => {
      active = false;
    };
  }, [open, shipment?.id, shipment?.palletCount]);

  if (!shipment?.id || !Number.isInteger(shipment?.palletCount) || shipment.palletCount < 1) {
    return null;
  }

  return (
    <div className="qr-labels-wrap">
      <div className="qr-labels-toolbar">
        <button
          type="button"
          className="qr-toggle-btn"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? "Hide QR pallet labels" : `Generate QR labels (${shipment.palletCount})`}
        </button>
        {open && labels.length > 0 ? (
          <button type="button" className="qr-print-btn" onClick={() => window.print()}>
            Print sheet
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="qr-labels-panel">
          {genError ? <p role="alert">{genError}</p> : null}
          {!genError && labels.length === 0 ? <p className="shipment-actions__note">Generating QR labels…</p> : null}
          {labels.length > 0 ? (
            <ul className="qr-label-grid">
              {labels.map((item) => (
                <li key={item.palletNo} className="qr-label-card">
                  <img
                    src={item.dataUrl}
                    alt={`QR code for ${shipment.id} pallet P${item.palletNo}`}
                    width="136"
                    height="136"
                  />
                  <div className="qr-label-meta">
                    <strong>P{item.palletNo}</strong>
                    <span className="qr-label-id">{shipment.id}</span>
                    <span className="qr-label-route">{shipment.origin} → {shipment.destination}</span>
                    <a
                      className="qr-download-link"
                      href={item.dataUrl}
                      download={`${shipment.id}-P${item.palletNo}.png`}
                    >
                      Download PNG
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function QrPalletScanner({ onDecoded, disabled }) {
  const [cameraOn, setCameraOn] = useState(false);
  const [scanStatus, setScanStatus] = useState(null);
  const [manualCode, setManualCode] = useState("");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const lastScanRef = useRef({ text: "", at: 0 });
  const onDecodedRef = useRef(onDecoded);
  onDecodedRef.current = onDecoded;

  function stopCamera() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOn(false);
  }

  useEffect(() => () => stopCamera(), []);

  function handlePayload(rawText) {
    const parsed = parsePalletQrPayload(rawText);
    if (!parsed) {
      setScanStatus({
        type: "error",
        text: `Unrecognized QR code: "${String(rawText).slice(0, 60)}". Expected CARGOSYNC:<ID>:P<no>.`,
      });
      return false;
    }
    playScanTone();
    setScanStatus({
      type: "success",
      text: `Scanned ${parsed.shipmentId} · P${parsed.palletNo}`,
    });
    onDecodedRef.current?.(parsed);
    return true;
  }

  async function startCamera() {
    setScanStatus(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanStatus({
        type: "error",
        text: "Camera access is unavailable in this browser. Upload a QR PNG or paste the code below.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      setScanStatus({
        type: "error",
        text: "Could not start camera. Grant camera permission or upload a QR image below.",
      });
      stopCamera();
    }
  }

  useEffect(() => {
    if (!cameraOn || !videoRef.current || !streamRef.current) return undefined;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    video.play().catch(() => {});

    const detector =
      typeof window.BarcodeDetector === "function"
        ? new window.BarcodeDetector({ formats: ["qr_code"] })
        : null;

    let busy = false;
    timerRef.current = window.setInterval(async () => {
      if (busy || !video || video.readyState < 2 || !video.videoWidth) return;
      busy = true;
      try {
        let raw = null;
        if (detector) {
          const found = await detector.detect(video).catch(() => []);
          raw = found?.[0]?.rawValue ?? null;
        }
        if (!raw && canvasRef.current) {
          const canvas = canvasRef.current;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            raw = decodeImageData(imageData);
          }
        }
        if (raw) {
          const now = Date.now();
          const prev = lastScanRef.current;
          if (prev.text !== raw || now - prev.at > 2000) {
            lastScanRef.current = { text: raw, at: now };
            handlePayload(raw);
          }
        }
      } finally {
        busy = false;
      }
    }, 180);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [cameraOn]);

  async function onImageSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setScanStatus(null);

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close?.();
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = decodeImageData(imageData);
      if (!decoded) {
        setScanStatus({ type: "error", text: "No QR code detected in that image." });
        return;
      }
      handlePayload(decoded);
    } catch {
      setScanStatus({ type: "error", text: "Could not read that image file." });
    }
  }

  function submitManualCode(event) {
    event.preventDefault();
    if (!manualCode.trim()) return;
    if (handlePayload(manualCode)) {
      setManualCode("");
    }
  }

  return (
    <div className="qr-scanner">
      <div className="qr-scanner__actions">
        <button
          type="button"
          className={cameraOn ? "qr-stop-btn" : "qr-cam-btn"}
          disabled={disabled}
          onClick={() => (cameraOn ? stopCamera() : startCamera())}
        >
          {cameraOn ? "Stop camera" : "Scan with camera"}
        </button>

        <label className="qr-upload-btn">
          Scan QR image
          <input
            type="file"
            accept="image/*"
            disabled={disabled}
            onChange={onImageSelected}
          />
        </label>
      </div>

      {cameraOn ? (
        <div className="qr-viewport">
          <video ref={videoRef} playsInline muted />
          <div className="qr-reticle" aria-hidden="true">
            <span className="qr-laser" />
          </div>
          <canvas ref={canvasRef} hidden />
        </div>
      ) : null}

      <form className="qr-paste-form" onSubmit={submitManualCode}>
        <input
          type="text"
          placeholder="Or scan/paste code (e.g. CARGOSYNC:DF-1234ABCD:P1)"
          value={manualCode}
          disabled={disabled}
          onChange={(event) => setManualCode(event.target.value)}
          aria-label="Scanned QR code payload"
        />
        <button type="submit" className="qr-apply-btn" disabled={disabled || !manualCode.trim()}>
          Apply code
        </button>
      </form>

      {scanStatus ? (
        <p
          className={`shipment-actions__feedback shipment-actions__feedback--${scanStatus.type}`}
          role={scanStatus.type === "error" ? "alert" : "status"}
        >
          {scanStatus.text}
        </p>
      ) : null}
    </div>
  );
}
