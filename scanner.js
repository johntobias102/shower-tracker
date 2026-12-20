// scanner.js — full-screen camera barcode scanner, with "take a photo" and
// "type the number" fallbacks. Resolves with a 13-digit code, or null if cancelled.

import { decodeImageData, normalizeCode } from "./barcode.js";
import { h } from "./ui.js";

// Draw an image or video frame to a canvas (long side capped) and decode it.
function decodeSource(src, w, h0, maxSide, lines) {
  const scale = Math.min(1, maxSide / Math.max(w, h0));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h0 * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return decodeImageData(ctx.getImageData(0, 0, c.width, c.height), { lines });
}

export async function decodePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    return decodeSource(img, img.naturalWidth, img.naturalHeight, 1600, 60);
  } finally { URL.revokeObjectURL(url); }
}

export function scanBarcode() {
  return new Promise((resolve) => {
    let stream = null, timer = null, done = false, lastCode = null;
    const layer = document.createElement("div");
    layer.className = "scanner";
    const finish = (code) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      layer.remove();
      resolve(code);
    };

    const status = h("p.scan-status", "Starting camera…");
    const video = h("video", { playsinline: true, muted: true, autoplay: true });
    video.setAttribute("playsinline", ""); // iOS needs the attribute, not just the property
    video.muted = true;

    const photoIn = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true,
      onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        status.textContent = "Reading photo…";
        const code = await decodePhoto(f).catch(() => null);
        if (code) finish(code);
        else status.textContent = "Couldn't read that photo. Fill the frame with the barcode, in good light.";
      } });
    const typed = h("input", { type: "text", inputmode: "numeric", placeholder: "Type the 12 or 13 digits", "aria-label": "Barcode number" });
    const useTyped = () => {
      const code = normalizeCode(typed.value);
      if (code) finish(code);
      else status.textContent = "That number doesn't check out. UPCs have 12 digits.";
    };

    layer.append(
      h("div.scan-view", video, h("div.scan-guide", h("div.scan-line"))),
      h("div.scan-panel.stack",
        status,
        h("button.secondary", { onclick: () => photoIn.click() }, "📸 Take a photo instead"),
        photoIn,
        h("div.row", typed, h("button", { onclick: useTyped }, "Use")),
        h("button.ghost", { onclick: () => finish(null) }, "Cancel")));
    document.body.append(layer);

    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "Live camera isn't available here. Take a photo or type the number.";
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (done) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        video.srcObject = s;
        status.textContent = "Line the barcode up inside the box.";
        timer = setInterval(() => {
          if (!video.videoWidth) return;
          const code = decodeSource(video, video.videoWidth, video.videoHeight, 1280, 16);
          // Two matching reads in a row before accepting.
          if (code && code === lastCode) finish(code);
          lastCode = code;
        }, 180);
      })
      .catch(() => { status.textContent = "Camera blocked. Allow camera access, or take a photo or type the number."; });
  });
}
