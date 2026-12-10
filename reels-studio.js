/* AI VIDEO STUDIO PRO — in-app AI Reels Studio
 * Uses the existing Cloudflare video_plan task pipeline (GLM storyboard + FLUX stills),
 * then renders an animated vertical reel in the browser. It does not claim AI-generated
 * character motion or a connected TTS provider.
 */
(() => {
  "use strict";

  const API = "https://ai-video-studio-automation.jalavaj-3333.workers.dev";
  const SESSION_KEY = "avs_cloud_session";
  const TASK_KEY = "avs_reels_pending_task";
  const $ = id => document.getElementById(id);

  const reelsSection = $("ai-reels-studio");
  const ideaInput = $("reelsIdea");
  const durationInput = $("reelsDuration");
  const styleInput = $("reelsStyle");
  const generateButton = $("reelsGenerate");
  const renderButton = $("reelsRender");
  const connectButton = $("reelsConnect");
  const audioInput = $("reelsAudioInput");
  const recordVoiceButton = $("reelsRecordVoice");
  const stopVoiceButton = $("reelsStopVoice");
  const voicePreview = $("reelsVoicePreview");
  const voiceStatus = $("reelsVoiceStatus");
  const status = $("reelsStatus");
  const progress = $("reelsProgress");
  const storyboard = $("reelsStoryboard");
  const preview = $("reelsPreview");
  const download = $("reelsDownload");
  const videoPreview = $("reelsVideoPreview");

  if (!reelsSection || !ideaInput || !generateButton || !renderButton || !status) return;

  let activeTaskId = null;
  let activePlan = null;
  let activeImages = [];
  let renderBusy = false;
  let outputUrl = null;
  let audioUrl = null;
  let ffmpegInstance = null;
  let voiceRecorder = null;
  let voiceStream = null;
  let voiceChunks = [];
  let recordedVoiceBlob = null;

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  function openVoiceLibrary() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("التخزين المحلي غير مدعوم فهاد المتصفح."));
        return;
      }
      const request = indexedDB.open("avs-reels-voice-library", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("clips")) {
          request.result.createObjectStore("clips");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("تعذر فتح مكتبة الصوت."));
    });
  }

  async function saveVoiceLocally(blob) {
    const db = await openVoiceLibrary();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("clips", "readwrite");
      transaction.objectStore("clips").put({ blob, savedAt: Date.now() }, "default");
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("تعذر حفظ التسجيل."));
      transaction.onabort = () => reject(transaction.error || new Error("توقف حفظ التسجيل."));
    });
    db.close();
  }

  async function restoreVoiceLocally() {
    try {
      const db = await openVoiceLibrary();
      const saved = await new Promise((resolve, reject) => {
        const request = db.transaction("clips", "readonly").objectStore("clips").get("default");
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
      db.close();
      if (!saved?.blob) return;
      recordedVoiceBlob = saved.blob;
      if (voicePreview) {
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        audioUrl = URL.createObjectURL(recordedVoiceBlob);
        voicePreview.src = audioUrl;
        voicePreview.hidden = false;
      }
      if (voiceStatus) voiceStatus.textContent = "كاين تسجيل صوتي محفوظ محلياً؛ تقدر تستعملو فهاد الريل.";
    } catch (error) {
      console.warn("Local voice library unavailable:", error);
      if (voiceStatus) voiceStatus.textContent = "التسجيل المحلي غير متاح: " + error.message;
    }
  }

  async function startVoiceRecording() {
    if (voiceRecorder && voiceRecorder.state !== "inactive") return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      if (voiceStatus) voiceStatus.textContent = "الميكروفون ما مدعومش. استعمل ملف صوتي من الجهاز.";
      return;
    }
    try {
      voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceChunks = [];
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find(type => MediaRecorder.isTypeSupported(type));
      voiceRecorder = new MediaRecorder(voiceStream, mimeType ? { mimeType } : undefined);
      voiceRecorder.ondataavailable = event => {
        if (event.data?.size) voiceChunks.push(event.data);
      };
      voiceRecorder.onerror = () => {
        if (voiceStatus) voiceStatus.textContent = "وقع خطأ أثناء التسجيل.";
      };
      voiceRecorder.onstop = async () => {
        const blob = new Blob(voiceChunks, { type: voiceRecorder.mimeType || "audio/webm" });
        voiceStream?.getTracks().forEach(track => track.stop());
        voiceStream = null;
        if (!blob.size) {
          if (voiceStatus) voiceStatus.textContent = "التسجيل فارغ؛ عاود المحاولة.";
          return;
        }
        try {
          await saveVoiceLocally(blob);
          recordedVoiceBlob = blob;
          if (voicePreview) {
            if (audioUrl) URL.revokeObjectURL(audioUrl);
            audioUrl = URL.createObjectURL(blob);
            voicePreview.src = audioUrl;
            voicePreview.hidden = false;
          }
          if (voiceStatus) voiceStatus.textContent = "تسجّل الصوت وتحفظ محلياً بنجاح. غادي نستعملوه فالفيديو إلا ما اخترتيش ملف آخر.";
        } catch (error) {
          recordedVoiceBlob = blob;
          if (voiceStatus) voiceStatus.textContent = "التسجيل واجد لهاد الجلسة، ولكن تعذر حفظو محلياً: " + error.message;
        }
        if (recordVoiceButton) recordVoiceButton.disabled = false;
        if (stopVoiceButton) stopVoiceButton.disabled = true;
      };
      voiceRecorder.start(250);
      if (recordVoiceButton) recordVoiceButton.disabled = true;
      if (stopVoiceButton) stopVoiceButton.disabled = false;
      if (voiceStatus) voiceStatus.textContent = "كنسجلو دابا… هضر بوضوح، ومن بعد ضغط على وقف وحفظ التسجيل.";
    } catch (error) {
      voiceStream?.getTracks().forEach(track => track.stop());
      voiceStream = null;
      if (voiceStatus) voiceStatus.textContent = "ما قدرناش نوصلو للميكروفون: " + error.message;
    }
  }

  function stopVoiceRecording() {
    if (voiceRecorder && voiceRecorder.state !== "inactive") {
      voiceRecorder.stop();
    }
  }
  const setStatus = message => { status.textContent = message; };
  const setProgress = value => {
    const n = Math.max(0, Math.min(100, Number(value) || 0));
    if (progress) {
      progress.style.width = n + "%";
      progress.parentElement?.setAttribute("aria-valuenow", String(Math.round(n)));
    }
  };

  function getToken() {
    return sessionStorage.getItem(SESSION_KEY) || "";
  }

  async function api(path, options = {}) {
    const token = getToken();
    const response = await fetch(API + path, {
      ...options,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error("خاصك تسجل الدخول من Automation Studio أولاً، ومن بعد رجع لهنا.");
      }
      throw new Error(data.error || "وقع خطأ في الاتصال بالخدمة.");
    }
    return data;
  }

  function parseResult(value) {
    if (typeof value === "string") {
      try { return JSON.parse(value); } catch { return null; }
    }
    return value && typeof value === "object" ? value : null;
  }

  function renderStoryboard(plan) {
    storyboard.replaceChildren();
    const scenes = Array.isArray(plan.script) ? plan.script : [];
    scenes.forEach((scene, index) => {
      const card = document.createElement("article");
      card.className = "reels-scene-card";
      const heading = document.createElement("strong");
      heading.textContent = "المشهد " + (index + 1) + (scene.time ? " · " + scene.time : "");
      const narration = document.createElement("p");
      narration.textContent = scene.narration || "";
      const visual = document.createElement("small");
      visual.textContent = "الوصف: " + (scene.visual || scene.visual_prompt || "");
      card.append(heading, narration, visual);
      storyboard.appendChild(card);
    });
  }

  function renderImages(images) {
    const grid = document.createElement("div");
    grid.className = "reels-image-grid";
    for (const item of images) {
      if (item.status !== "completed" || !item.media_url) continue;
      let url;
      try { url = new URL(item.media_url); } catch { continue; }
      if (url.protocol !== "https:" || url.hostname !== "ai-video-studio-automation.jalavaj-3333.workers.dev") continue;
      const img = document.createElement("img");
      img.loading = "lazy";
      img.alt = "صورة المشهد " + item.scene;
      img.src = url.href;
      grid.appendChild(img);
    }
    const old = storyboard.querySelector(".reels-image-grid");
    old?.remove();
    if (grid.childElementCount) storyboard.appendChild(grid);
  }

  async function waitForTask(taskId) {
    const started = Date.now();
    const timeoutMs = 22 * 60 * 1000;
    while (Date.now() - started < timeoutMs) {
      await wait(15000);
      const data = await api("/api/tasks");
      const task = (data.tasks || []).find(item => item.id === taskId);
      if (!task) continue;
      if (task.status === "failed") {
        throw new Error(task.error || "فشل إعداد الفيديو في المحرك السحابي.");
      }
      if (task.status === "completed") {
        const result = parseResult(task.result);
        if (!result || !Array.isArray(result.script) || !Array.isArray(result.images)) {
          throw new Error("المحرك رجّع نتيجة ناقصة أو غير صالحة.");
        }
        return result;
      }
      const elapsed = Math.floor((Date.now() - started) / 60000);
      setStatus("المهمة مسجلة. المحرك السحابي كيعالج القصة والصور… " +
        (task.status || "pending") + " · " + elapsed + " دقيقة");
      setProgress(Math.min(75, 12 + elapsed * 4));
    }
    throw new Error("ما وصلاتناش النتيجة بعد 22 دقيقة. تقدر ترجع من بعد وتعاود تفحص المهام من Automation Studio.");
  }

  async function createReelPlan() {
    if (renderBusy) return;
    const idea = ideaInput.value.trim();
    if (!idea) {
      setStatus("كتب فكرة الريل أولاً.");
      ideaInput.focus();
      return;
    }
    if (!getToken()) {
      setStatus("خاصك تسجل الدخول من Automation Studio قبل إنشاء الريل.");
      return;
    }

    generateButton.disabled = true;
    renderButton.disabled = true;
    storyboard.replaceChildren();
    preview.hidden = true;
    setProgress(5);
    setStatus("كنسجلو طلب صناعة الريل في Cloudflare…");

    try {
      const duration = Math.max(15, Math.min(60, Number(durationInput.value) || 30));
      const data = await api("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task_type: "video_plan",
          title: idea.slice(0, 180),
          payload: {
            idea,
            language: "Moroccan Darija (Arabic script), natural Moroccan dialect only",
            duration_seconds: duration,
            aspect_ratio: "9:16",
            format: "instagram_reel",
            platforms: ["instagram_reels", "facebook_reels", "tiktok", "youtube_shorts"],
            style: styleInput.value,
            audience: "Moroccan audience",
            narration_style: "natural Moroccan Darija, one consistent language",
            require_user_approval_before_publishing: true
          }
        })
      });
      activeTaskId = data.task?.id;
      if (!activeTaskId) throw new Error("ما توصلناش بمعرّف المهمة.");
      sessionStorage.setItem(TASK_KEY, activeTaskId);
      setStatus("تسجلات المهمة بنجاح. كنستناو المحرك السحابي (كيخدم حسب الجدولة كل 5 دقايق).");
      const plan = await waitForTask(activeTaskId);
      const readyImages = plan.images.filter(item => item.status === "completed" && item.media_url);
      if (!readyImages.length) throw new Error("القصة تجهزات ولكن ما تولدات حتى صورة. راجع Workers AI وKV.");
      if (readyImages.length !== plan.images.length) {
        setStatus("تنبيه: تولدات " + readyImages.length + " صورة من أصل " + plan.images.length + ". غادي نستعملو المشاهد المتاحة فقط.");
      }
      activePlan = plan;
      activeImages = readyImages;
      sessionStorage.removeItem(TASK_KEY);
      renderStoryboard(plan);
      renderImages(plan.images);
      renderButton.disabled = false;
      setProgress(80);
      setStatus("السيناريو والصور واجدين: " + readyImages.length + " مشهد. زيد صوت اختياري أو بدا التركيب.");
    } catch (error) {
      console.error("AI Reels Studio:", error);
      setStatus("تعذر إنشاء الريل: " + error.message);
      setProgress(0);
    } finally {
      generateButton.disabled = false;
    }
  }

  async function resumeLastTask() {
    if (renderBusy) return;
    const taskId = sessionStorage.getItem(TASK_KEY);
    if (!taskId) {
      setStatus("ما كايناش مهمة سابقة محفوظة فهاد الجلسة.");
      return;
    }
    if (!getToken()) {
      setStatus("سجل الدخول من Automation Studio أولاً باش نرجعو للمهمة.");
      return;
    }
    generateButton.disabled = true;
    renderButton.disabled = true;
    setProgress(10);
    setStatus("كنرجعو نفحصو المهمة السابقة…");
    try {
      const plan = await waitForTask(taskId);
      const readyImages = (plan.images || []).filter(item =>
        item.status === "completed" && item.media_url
      );
      if (!readyImages.length) throw new Error("المهمة سالات ولكن ما فيها حتى صورة صالحة.");
      activePlan = plan;
      activeImages = readyImages;
      activeTaskId = taskId;
      sessionStorage.removeItem(TASK_KEY);
      renderStoryboard(plan);
      renderImages(plan.images || []);
      renderButton.disabled = false;
      setProgress(80);
      setStatus("رجعنا المهمة بنجاح: " + readyImages.length + " مشهد واجد للتركيب.");
    } catch (error) {
      setStatus("تعذر استرجاع المهمة: " + error.message + " تقدر تعاود المحاولة.");
      setProgress(0);
    } finally {
      generateButton.disabled = false;
    }
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("تعذر تحميل صورة من مشاهد الريل."));
      image.src = url;
    });
  }

  function drawCover(ctx, image, width, height, progressValue, sceneIndex) {
    const scaleBase = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const zoom = 1 + 0.075 * progressValue;
    const drawWidth = image.naturalWidth * scaleBase * zoom;
    const drawHeight = image.naturalHeight * scaleBase * zoom;
    const drift = (progressValue - 0.5) * width * 0.045 * (sceneIndex % 2 ? -1 : 1);
    const x = (width - drawWidth) / 2 + drift;
    const y = (height - drawHeight) / 2;
    ctx.drawImage(image, x, y, drawWidth, drawHeight);
  }

  function wrapText(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }

  function drawCaptions(ctx, text, width, height) {
    if (!text) return;
    ctx.save();
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 34px Cairo, Arial, sans-serif";
    const lines = wrapText(ctx, text, width - 92);
    const lineHeight = 46;
    const boxHeight = lines.length * lineHeight + 42;
    const top = height - boxHeight - 92;
    ctx.fillStyle = "rgba(0,0,0,0.68)";
    ctx.beginPath();
    const x = 34, y = top, w = width - 68, h = boxHeight, r = 22;
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.fillStyle = "#fff";
    lines.forEach((line, index) => ctx.fillText(line, width / 2, top + 24 + lineHeight * index));
    ctx.restore();
  }

  async function ensureFFmpeg() {
    if (window.videoFFmpeg && window.videoFFmpegLoaded) return window.videoFFmpeg;
    if (ffmpegInstance) return ffmpegInstance;
    const { FFmpeg } = await import("https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js");
    const { toBlobURL } = await import("https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js");
    const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
    const coreURL = await toBlobURL(coreBase + "/ffmpeg-core.js", "text/javascript");
    const wasmURL = await toBlobURL(coreBase + "/ffmpeg-core.wasm", "application/wasm");
    const workerURL = new URL("./ffmpeg/worker.js", import.meta.url).href;
    const workerCheck = await fetch(workerURL, { cache: "no-store" });
    if (!workerCheck.ok) throw new Error("ملف FFmpeg Worker المحلي غير متاح.");
    ffmpegInstance = new FFmpeg();
    ffmpegInstance.on("progress", ({ progress: value }) => setProgress(88 + Math.max(0, Math.min(1, value)) * 11));
    await ffmpegInstance.load({ coreURL, wasmURL, classWorkerURL: workerURL });
    return ffmpegInstance;
  }

  async function convertToMp4(webmBlob) {
    const [{ fetchFile }, ffmpeg] = await Promise.all([
      import("https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js"),
      ensureFFmpeg()
    ]);
    await ffmpeg.deleteFile("reels-input.webm").catch(() => {});
    await ffmpeg.deleteFile("reels-output.mp4").catch(() => {});
    await ffmpeg.writeFile("reels-input.webm", await fetchFile(webmBlob));
    await ffmpeg.exec([
      "-i", "reels-input.webm",
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      "-c:a", "aac",
      "-b:a", "128k",
      "reels-output.mp4"
    ]);
    const bytes = await ffmpeg.readFile("reels-output.mp4");
    await ffmpeg.deleteFile("reels-input.webm").catch(() => {});
    await ffmpeg.deleteFile("reels-output.mp4").catch(() => {});
    return new Blob([bytes], { type: "video/mp4" });
  }

  async function renderReel() {
    if (!activePlan || !activeImages.length || renderBusy) return;
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      setStatus("المتصفح الحالي ما كيدعمش تسجيل الفيديو. استعمل Chrome حديث.");
      return;
    }
    renderBusy = true;
    renderButton.disabled = true;
    generateButton.disabled = true;
    if (download) download.hidden = true;
    setProgress(80);

    let stream;
    let recorder;
    let audioElement;
    let audioStream;
    let audioContext;
    let audioObjectUrl;
    try {
      const images = await Promise.all(activeImages.map(item => loadImage(item.media_url)));
      const width = 720, height = 1280, fps = 30;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("تعذر إنشاء مساحة تركيب الفيديو.");

      stream = canvas.captureStream(fps);
      const selectedAudio = audioInput?.files?.[0];
      const audioFile = selectedAudio?.type?.startsWith("audio/")
        ? selectedAudio
        : recordedVoiceBlob;
      if (audioFile && audioFile.type.startsWith("audio/")) {
        audioObjectUrl = URL.createObjectURL(audioFile);
        audioElement = new Audio();
        audioElement.src = audioObjectUrl;
        audioElement.loop = false;
        audioElement.preload = "auto";
        if (typeof audioElement.captureStream === "function") {
          audioStream = audioElement.captureStream();
          audioStream.getAudioTracks().forEach(track => stream.addTrack(track));
        } else if (window.AudioContext || window.webkitAudioContext) {
          const AudioContextClass = window.AudioContext || window.webkitAudioContext;
          audioContext = new AudioContextClass();
          const source = audioContext.createMediaElementSource(audioElement);
          const destination = audioContext.createMediaStreamDestination();
          source.connect(destination);
          audioStream = destination.stream;
          audioStream.getAudioTracks().forEach(track => stream.addTrack(track));
        }
        if (!stream.getAudioTracks().length) {
          throw new Error("هاد المتصفح ما قدرش يدمج الصوت فالفيديو. جرّب Chrome حديث أو اختار ملف صوتي بصيغة MP3 أو WAV.");
        }
      }

      const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
        .find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) throw new Error("صيغة تسجيل الفيديو غير مدعومة في المتصفح.");
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 });
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = () => reject(new Error("توقف تسجيل الفيديو بسبب خطأ."));
      });

      const totalDuration = Math.max(15, Math.min(60, Number(activePlan.duration_seconds) || 30));
      const perScene = totalDuration / images.length;
      const narration = activePlan.script || [];
      if (audioElement) {
        audioElement.currentTime = 0;
        if (audioContext?.state === "suspended") await audioContext.resume();
        try {
          await audioElement.play();
        } catch {
          throw new Error("تعذر تشغيل التعليق الصوتي. عاود الضغط على تركيب الفيديو أو اختار ملف صوتي آخر.");
        }
      }
      recorder.start(500);
      const startTime = performance.now();
      const totalFrames = Math.ceil(totalDuration * fps);
      for (let frame = 0; frame < totalFrames; frame++) {
        const seconds = frame / fps;
        const sceneIndex = Math.min(images.length - 1, Math.floor(seconds / perScene));
        const sceneProgress = (seconds - sceneIndex * perScene) / perScene;
        const image = images[sceneIndex];
        ctx.fillStyle = "#050505";
        ctx.fillRect(0, 0, width, height);
        drawCover(ctx, image, width, height, sceneProgress, sceneIndex);

        const fadeSeconds = 0.32;
        if (sceneIndex > 0 && seconds - sceneIndex * perScene < fadeSeconds) {
          const alpha = 1 - (seconds - sceneIndex * perScene) / fadeSeconds;
          ctx.fillStyle = "rgba(0,0,0," + Math.max(0, alpha) + ")";
          ctx.fillRect(0, 0, width, height);
        }
        const sourceSceneIndex = Math.max(0, Number(activeImages[sceneIndex]?.scene || sceneIndex + 1) - 1);
        const scene = narration[sourceSceneIndex] || {};
        drawCaptions(ctx, scene.narration || "", width, height);
        if (scene.on_screen_text) {
          ctx.save();
          ctx.direction = "rtl";
          ctx.textAlign = "center";
          ctx.font = "bold 30px Cairo, Arial, sans-serif";
          ctx.fillStyle = "#f3d38a";
          ctx.fillText(String(scene.on_screen_text).slice(0, 70), width / 2, 110, width - 80);
          ctx.restore();
        }
        if (frame % 30 === 0) {
          setProgress(80 + (frame / totalFrames) * 8);
          setStatus("كنركبو الريل… المشهد " + (sceneIndex + 1) + " من " + images.length);
        }
        const target = startTime + ((frame + 1) * 1000 / fps);
        const delay = target - performance.now();
        if (delay > 0) await wait(delay);
      }
      recorder.stop();
      await stopped;
      audioElement?.pause();
      audioStream?.getTracks().forEach(track => track.stop());
      if (audioContext) await audioContext.close().catch(() => {});
      stream.getTracks().forEach(track => track.stop());

      const webm = new Blob(chunks, { type: mime });
      if (!webm.size) throw new Error("ملف الفيديو الناتج فارغ.");
      setStatus("الفيديو الأولي واجد. كنحوّلو دابا إلى MP4…");
      setProgress(89);
      let finalBlob = webm;
      let fileName = "AI-REELS-STUDIO.webm";
      try {
        finalBlob = await convertToMp4(webm);
        fileName = "AI-REELS-STUDIO.mp4";
      } catch (conversionError) {
        console.warn("MP4 conversion unavailable; keeping WebM:", conversionError);
        setStatus("تعذر تحويل MP4 على هاد الجهاز. غادي نعطيك WebM جاهز.");
      }
      if (!finalBlob.size) throw new Error("فشل إنشاء الملف النهائي.");
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputUrl = URL.createObjectURL(finalBlob);
      videoPreview.src = outputUrl;
      videoPreview.hidden = false;
      videoPreview.load();
      download.href = outputUrl;
      download.download = fileName;
      download.textContent = "⬇ تحميل " + fileName;
      download.hidden = false;
      setProgress(100);
      setStatus("الريل واجد. " + fileName + " · " + Math.round(finalBlob.size / 1024 / 1024 * 10) / 10 + " MB");
      window.dispatchEvent(new CustomEvent("aivsp:video-ready", { detail: { blob: finalBlob, name: fileName } }));
    } catch (error) {
      console.error("Reel render failed:", error);
      setStatus("تعذر تركيب الفيديو: " + error.message);
      setProgress(0);
    } finally {
      // Stop an unfinished recorder before releasing its tracks (including error paths).
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (stopError) {
          console.warn("Could not stop reel recorder cleanly:", stopError);
        }
      }
      audioElement?.pause();
      if (audioElement) {
        audioElement.removeAttribute("src");
        audioElement.load();
      }
      stream?.getTracks().forEach(track => track.stop());
      audioStream?.getTracks().forEach(track => track.stop());
      if (audioContext && audioContext.state !== "closed") {
        await audioContext.close().catch(() => {});
      }
      if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
      renderBusy = false;
      renderButton.disabled = !activePlan || !activeImages.length;
      generateButton.disabled = false;
    }
  }

  connectButton?.addEventListener("click", () => {
    document.querySelector('a[href="#automationStudio"]')?.click();
    setStatus("تأكد من تسجيل الدخول في Automation Studio، ثم ارجع لإنشاء الريل.");
  });
  generateButton.addEventListener("click", createReelPlan);
  $("reelsResume")?.addEventListener("click", resumeLastTask);
  renderButton.addEventListener("click", renderReel);
  recordVoiceButton?.addEventListener("click", startVoiceRecording);
  stopVoiceButton?.addEventListener("click", stopVoiceRecording);
  audioInput?.addEventListener("change", () => {
    const file = audioInput.files?.[0];
    setStatus(file ? "تم اختيار الصوت: " + file.name + " — غادي نعتمدو عليه بدل التسجيل المحفوظ." : "غادي نستعملو التسجيل الصوتي المحلي إلا كان محفوظ.");
  });
  restoreVoiceLocally();

  window.addEventListener("beforeunload", () => {
    if (voiceRecorder && voiceRecorder.state !== "inactive") {
      try { voiceRecorder.stop(); } catch {}
    }
    voiceStream?.getTracks().forEach(track => track.stop());
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    ffmpegInstance?.terminate?.();
  });
})();
