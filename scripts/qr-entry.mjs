import QRCode from "qrcode";
import jsQR from "jsqr";

export function drawQr(canvas, value) {
  return QRCode.toCanvas(canvas, value, { margin: 4, scale: 8, errorCorrectionLevel: "M" });
}

function pixels(canvas, context, source, width, height, limit) {
  const scale = Math.min(1, limit / Math.max(width, height));
  const columns = Math.max(1, Math.round(width * scale));
  const rows = Math.max(1, Math.round(height * scale));
  if (canvas.width !== columns || canvas.height !== rows) {
    canvas.width = columns;
    canvas.height = rows;
  }
  context.drawImage(source, 0, 0, columns, rows);
  return context.getImageData(0, 0, columns, rows);
}

function decode(frame) {
  return jsQR(frame.data, frame.width, frame.height)?.data;
}

export async function scanQr(video, scan) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let timer;
  function stop() {
    clearTimeout(timer);
    for (const track of stream.getTracks()) track.stop();
    if (video.srcObject === stream) video.srcObject = null;
  }
  function poll() {
    if (!video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const value = decode(pixels(canvas, context, video, video.videoWidth, video.videoHeight, 960));
      if (value) {
        stop();
        scan(value);
        return;
      }
    }
    timer = setTimeout(poll, 180);
  }
  try {
    video.srcObject = stream;
    await video.play();
    timer = setTimeout(poll, 0);
    return { stop };
  } catch (error) {
    stop();
    throw error;
  }
}

export async function readQr(file) {
  const blob = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = blob;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const value = decode(pixels(canvas, context, image, image.naturalWidth, image.naturalHeight, 1600));
    if (!value) throw new Error("No QR code found in this image. Try a sharper image.");
    return value;
  } finally {
    URL.revokeObjectURL(blob);
  }
}
