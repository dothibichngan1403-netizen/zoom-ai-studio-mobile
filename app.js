"use strict";
const $ = (id) => document.getElementById(id);
const ua = navigator.userAgent || "";
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const isMobile = isIOS || isAndroid || /Mobi/i.test(ua);
const hasGUM = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const hasGDM = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
const secure = window.isSecureContext;

let stream = null, rec = null, chunks = [], blob = null, mime = "", ext = "mp4";
let facing = "user", aspect = "916", micOn = true, timerId = null, t0 = 0, screenMode = false;
let teleOn = false, teleY = 0, teleLast = 0, teleRaf = 0;

function say(t) { $("msg").innerHTML = t; }

// --- Thiết bị & bảo mật ---
(function init() {
  if (!secure) $("hintHttp").style.display = "block";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (isIOS && !standalone) $("hintIOS").style.display = "block";
  if (!isMobile && hasGDM) $("btnScreen").style.display = "inline-block"; // chỉ hiện trên máy tính
  if (!hasGUM) say("⚠ Trình duyệt này không hỗ trợ Camera. Hãy dùng Safari (iPhone) hoặc Chrome (Samsung).");
  $("devInfo").textContent = `Thiết bị: ${isIOS ? "iPhone/iPad (Safari)" : isAndroid ? "Android (Chrome)" : "Máy tính"} • HTTPS: ${secure ? "Có" : "Không"} • Camera: ${hasGUM ? "Có" : "Không"}`;
  if ("serviceWorker" in navigator && secure) navigator.serviceWorker.register("sw.js").catch(() => {});
})();

// --- Chọn định dạng video ---
function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const iosList = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4"];
  const andList = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const list = isIOS ? iosList.concat(["video/webm"]) : andList;
  for (const m of list) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {} }
  return "";
}

// --- Camera ---
async function startCamera() {
  stopStream();
  screenMode = false;
  const portrait = aspect === "916";
  const constraints = {
    video: { facingMode: { ideal: facing }, width: { ideal: portrait ? 720 : 1280 }, height: { ideal: portrait ? 1280 : 720 }, frameRate: { ideal: 30, max: 30 } },
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    try { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
    catch (e2) {
      say("❌ Không mở được Camera/Micro: " + (e2.name === "NotAllowedError" ? "Anh/chị chưa cấp quyền. Hãy cho phép Camera & Micro trong cài đặt trình duyệt." : e2.message));
      return;
    }
  }
  applyStream();
  say("✅ Camera đã sẵn sàng. Bấm <b>⏺ BẮT ĐẦU QUAY</b>.");
}
function applyStream() {
  const v = $("vid");
  v.srcObject = stream; v.muted = true; v.play().catch(() => {});
  $("ph").style.display = "none";
  $("stage").classList.toggle("front", facing === "user" && !screenMode);
  stream.getAudioTracks().forEach(t => t.enabled = micOn);
  $("btnRec").disabled = false; $("btnFlip").disabled = screenMode; $("btnMic").disabled = false;
  $("btnCam").textContent = "🔁 Khởi động lại Camera";
}
function stopStream() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; }

$("btnCam").onclick = () => hasGUM ? startCamera() : say("⚠ Thiết bị không hỗ trợ Camera.");
$("btnFlip").onclick = () => { facing = facing === "user" ? "environment" : "user"; startCamera(); };
$("btnMic").onclick = () => {
  micOn = !micOn;
  if (stream) stream.getAudioTracks().forEach(t => t.enabled = micOn);
  $("btnMic").textContent = micOn ? "🎙 Mic: Bật" : "🔇 Mic: Tắt";
  $("btnMic").classList.toggle("mic-on", micOn);
};
document.querySelectorAll("#segAspect button").forEach(b => b.onclick = () => {
  if (rec && rec.state === "recording") return;
  aspect = b.dataset.a;
  document.querySelectorAll("#segAspect button").forEach(x => x.classList.toggle("on", x === b));
  $("stage").className = "stage " + (aspect === "916" ? "r916" : "r169") + ($("stage").classList.contains("front") ? " front" : "");
  if (stream && !screenMode) startCamera();
});

// --- Quay màn hình (chỉ máy tính) ---
$("btnScreen").onclick = async () => {
  try {
    stopStream();
    const d = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    let mic = null;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) {}
    const tracks = [...d.getTracks()];
    if (mic && !d.getAudioTracks().length) tracks.push(...mic.getAudioTracks());
    stream = new MediaStream(tracks); screenMode = true; applyStream();
    say("🖥 Đang chia sẻ màn hình. Bấm quay để ghi.");
  } catch (e) { say("Đã hủy chia sẻ màn hình."); }
};

// --- Quay ---
function fmt(s) { return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(n => String(n).padStart(2, "0")).join(":"); }
$("btnRec").onclick = () => {
  if (rec && rec.state === "recording") { rec.stop(); return; }
  if (!stream) return;
  if (typeof MediaRecorder === "undefined") { say("⚠ Trình duyệt chưa hỗ trợ quay video. Hãy cập nhật iOS 14.3+ / Chrome mới nhất."); return; }
  mime = pickMime(); ext = mime.includes("mp4") ? "mp4" : "webm";
  chunks = [];
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : undefined); }
  catch (e) { try { rec = new MediaRecorder(stream); mime = rec.mimeType || ""; ext = mime.includes("mp4") ? "mp4" : "webm"; } catch (e2) { say("❌ Không khởi tạo được bộ quay: " + e2.message); return; } }
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = onStopped;
  rec.start(1000);
  t0 = Date.now(); $("timer").classList.add("rec");
  timerId = setInterval(() => $("timer").textContent = fmt(Math.floor((Date.now() - t0) / 1000)), 250);
  $("btnRec").textContent = "⏹ DỪNG QUAY"; $("btnRec").className = "b-red";
  $("done").style.display = "none"; $("btnFlip").disabled = true;
  say("🔴 Đang quay (" + (ext === "mp4" ? "MP4" : "WebM") + ")...");
};
function onStopped() {
  clearInterval(timerId); $("timer").classList.remove("rec");
  $("btnRec").textContent = "⏺ BẮT ĐẦU QUAY"; $("btnRec").className = "b-green";
  $("btnFlip").disabled = screenMode;
  const type = (rec.mimeType || mime || "video/" + ext).split(";")[0];
  blob = new Blob(chunks, { type });
  const url = URL.createObjectURL(blob);
  const name = "BaiGiang_" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + "." + (type.includes("mp4") ? "mp4" : "webm");
  $("dl").href = url; $("dl").download = name; $("dl").dataset.name = name;
  $("review").src = url; $("done").style.display = "block";
  say("✅ Đã quay xong " + fmt(Math.floor((Date.now() - t0) / 1000)) + ".");
}
$("btnShare").onclick = async () => {
  if (!blob) return;
  const name = $("dl").dataset.name;
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Video bài giảng" }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  $("dl").click();
};

// --- Teleprompter ---
function teleApply() {
  $("teleText").style.fontSize = $("fs").value + "px";
  $("teleText").textContent = $("script").value || "(Chưa có kịch bản)";
  $("fsv").textContent = $("fs").value; $("spv").textContent = $("sp").value;
}
function teleReset() { teleY = $("tele").clientHeight; $("teleText").style.transform = `translateY(${teleY}px)`; }
function teleLoop(ts) {
  if (!teleOn) return;
  if (!teleLast) teleLast = ts;
  teleY -= (ts - teleLast) / 1000 * Number($("sp").value); teleLast = ts;
  $("teleText").style.transform = `translateY(${teleY}px)`;
  if (teleY < -$("teleText").scrollHeight) teleReset();
  teleRaf = requestAnimationFrame(teleLoop);
}
$("fs").oninput = $("sp").oninput = $("script").oninput = teleApply;
$("btnTele").onclick = () => {
  teleOn = !teleOn; teleApply();
  $("tele").style.display = teleOn ? "block" : "none";
  $("btnTele").textContent = teleOn ? "⏸ Dừng chữ" : "▶ Chạy chữ";
  if (teleOn) { teleReset(); teleLast = 0; teleRaf = requestAnimationFrame(teleLoop); } else cancelAnimationFrame(teleRaf);
};
$("btnTeleReset").onclick = () => { teleApply(); teleReset(); };
teleApply();

// --- Cài PWA (Android/Chrome) ---
let deferred = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("installCard").style.display = "block"; });
$("btnInstall").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("installCard").style.display = "none"; };
