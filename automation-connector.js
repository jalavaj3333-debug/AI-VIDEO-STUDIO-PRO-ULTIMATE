(() => {
  "use strict";

  const API = "https://ai-video-studio-automation.jalavaj-3333.workers.dev";
  const SESSION_KEY = "avs_cloud_session";

  const connectButton = document.getElementById("automationConnect");
  const testButton = document.getElementById("automationTest");
  const createVideoPlanButton = document.getElementById("automationCreateVideoPlan");
  const videoPlanIdea = document.getElementById("videoPlanIdea");
  const connectionStatus = document.getElementById("automationConnectionStatus");
  const result = document.getElementById("automationResult");
  const tasksList = document.getElementById("automationTasksList");

  if (!connectButton || !testButton || !connectionStatus || !result) {
    console.warn("Cloud Automation interface elements are missing.");
    return;
  }

  let connected = false;
  let refreshTimer = null;

  function status(message) {
    connectionStatus.textContent = message;
  }

  function getToken() {
    return sessionStorage.getItem(SESSION_KEY) || "";
  }

  function addLine(parent, label, value) {
    if (value === null || value === undefined || value === "") return;
    const line = document.createElement("small");
    line.textContent = label + ": " + String(value);
    parent.appendChild(line);
  }

  function showTasks(tasks) {
    if (!tasksList) return;
    tasksList.replaceChildren();

    if (!Array.isArray(tasks) || tasks.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "مازال ما تسجلات حتى مهمة.";
      tasksList.appendChild(empty);
      return;
    }

    for (const task of tasks) {
      const item = document.createElement("div");
      item.className = "automation-task-item";

      const title = document.createElement("strong");
      title.textContent = task.title || "مهمة بدون عنوان";

      const meta = document.createElement("small");
      meta.textContent = (task.task_type || "task") + " · " + (task.status || "unknown");

      item.append(title, meta);

      addLine(item, "تاريخ الإنشاء", task.created_at);
      addLine(item, "بداية التنفيذ", task.started_at);
      addLine(item, "نهاية التنفيذ", task.completed_at);
      addLine(item, "عدد المحاولات", task.attempts);

      if (task.result) {
        let resultData = task.result;
        if (typeof resultData === "string") {
          try {
            resultData = JSON.parse(resultData);
          } catch {
            resultData = null;
          }
        }

        if (resultData && typeof resultData === "object" &&
            task.task_type === "video_plan") {
          const details = document.createElement("details");
          details.className = "automation-result-details";

          const summary = document.createElement("summary");
          summary.textContent = "عرض السيناريو والصور الناتجة";
          details.appendChild(summary);

          const generatedTitle = document.createElement("strong");
          generatedTitle.textContent = resultData.generated_title || task.title || "خطة الفيديو";
          details.appendChild(generatedTitle);

          const imageCount = document.createElement("small");
          imageCount.textContent = "الصور: " +
            Number(resultData.generated_images || 0) + " / " +
            Number(resultData.total_images || 0);
          details.appendChild(imageCount);

          if (Array.isArray(resultData.script)) {
            const narrationControls = document.createElement("div");
            narrationControls.className = "automation-narration-controls";
            const playAllButton = document.createElement("button");
            playAllButton.type = "button";
            playAllButton.textContent = "▶ استمع لجميع المشاهد";
            const stopAllButton = document.createElement("button");
            stopAllButton.type = "button";
            stopAllButton.textContent = "■ إيقاف القراءة";
            stopAllButton.disabled = true;
            playAllButton.addEventListener("click", () => {
              if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
                result.textContent = "المتصفح ما كيدعمش القراءة الصوتية. جرّب Chrome أو Edge.";
                return;
              }
              const scenesToRead = resultData.script.map(scene => String(scene.narration || "").trim()).filter(Boolean);
              if (!scenesToRead.length) return;
              window.speechSynthesis.cancel();
              const languageCode = String(resultData.language || "Arabic").toLowerCase();
              const speechLanguage = languageCode.includes("darija") || languageCode.includes("moroccan") ? "ar-MA" :
                languageCode.startsWith("fr") || languageCode.includes("french") ? "fr-FR" :
                languageCode.startsWith("en") || languageCode.includes("english") ? "en-US" : "ar";
              const voices = window.speechSynthesis.getVoices();
              const voice = voices.find(item => item.lang && item.lang.toLowerCase().startsWith(speechLanguage.slice(0, 2)));
              playAllButton.disabled = true;
              stopAllButton.disabled = false;
              let currentIndex = 0;
              const speakNext = () => {
                if (currentIndex >= scenesToRead.length) {
                  playAllButton.disabled = false;
                  stopAllButton.disabled = true;
                  playAllButton.textContent = "↻ إعادة الاستماع لجميع المشاهد";
                  return;
                }
                const utterance = new SpeechSynthesisUtterance(scenesToRead[currentIndex++]);
                utterance.lang = speechLanguage;
                if (voice) utterance.voice = voice;
                utterance.onend = speakNext;
                utterance.onerror = () => { playAllButton.disabled = false; stopAllButton.disabled = true; };
                window.speechSynthesis.speak(utterance);
              };
              speakNext();
            });
            stopAllButton.addEventListener("click", () => {
              if ("speechSynthesis" in window) window.speechSynthesis.cancel();
              playAllButton.disabled = false;
              stopAllButton.disabled = true;
            });
            narrationControls.append(playAllButton, stopAllButton);
            details.appendChild(narrationControls);
            for (const [index, scene] of resultData.script.entries()) {
              const sceneCard = document.createElement("div");
              sceneCard.className = "automation-scene-preview";

              const sceneHeading = document.createElement("strong");
              sceneHeading.textContent = "المشهد " + (index + 1) +
                (scene.time ? " · " + scene.time : "");
              sceneCard.appendChild(sceneHeading);

              const narration = document.createElement("p");
              narration.textContent = scene.narration || "";
              sceneCard.appendChild(narration);

              const speakButton = document.createElement("button");
              speakButton.type = "button";
              speakButton.textContent = "▶ استمع للتعليق";
              speakButton.className = "automation-speak-scene";
              speakButton.addEventListener("click", () => {
                if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
                  result.textContent = "المتصفح ما كيدعمش القراءة الصوتية. جرّب Chrome أو Edge.";
                  return;
                }
                const textToRead = String(scene.narration || "").trim();
                if (!textToRead) return;
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(textToRead);
                const languageCode = String(resultData.language || "Arabic").toLowerCase();
                utterance.lang = languageCode.includes("darija") || languageCode.includes("moroccan")
                  ? "ar-MA"
                  : languageCode.startsWith("fr") || languageCode.includes("french")
                    ? "fr-FR"
                    : languageCode.startsWith("en") || languageCode.includes("english")
                      ? "en-US"
                      : "ar";
                const availableVoices = window.speechSynthesis.getVoices();
                const languagePrefix = utterance.lang.slice(0, 2);
                const matchingVoice = availableVoices.find(voice =>
                  voice.lang && voice.lang.toLowerCase().startsWith(languagePrefix)
                );
                if (matchingVoice) utterance.voice = matchingVoice;
                window.speechSynthesis.speak(utterance);
              });
              sceneCard.appendChild(speakButton);

              const visual = document.createElement("small");
              visual.textContent = "الوصف البصري: " +
                (scene.visual || scene.visual_prompt || "");
              sceneCard.appendChild(visual);

              details.appendChild(sceneCard);
            }
          }

          if (Array.isArray(resultData.images)) {
            const imageGrid = document.createElement("div");
            imageGrid.className = "automation-generated-images";

            for (const generatedImage of resultData.images) {
              if (generatedImage.status !== "completed" || !generatedImage.media_url) continue;

              let mediaUrl;
              try {
                mediaUrl = new URL(generatedImage.media_url);
              } catch {
                continue;
              }

              if (mediaUrl.protocol !== "https:" ||
                  mediaUrl.hostname !== "ai-video-studio-automation.jalavaj-3333.workers.dev") {
                continue;
              }

              const link = document.createElement("a");
              link.href = mediaUrl.href;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.title = "فتح صورة المشهد " + generatedImage.scene;

              const image = document.createElement("img");
              image.src = mediaUrl.href;
              image.alt = "صورة المشهد " + generatedImage.scene;
              image.loading = "lazy";
              image.width = 144;
              image.height = 256;

              link.appendChild(image);
              imageGrid.appendChild(link);
            }

            if (imageGrid.childElementCount) {
              details.appendChild(imageGrid);
            }
          }

          const importableImages = Array.isArray(resultData.images)
            ? resultData.images.filter(asset => asset.status === "completed" && asset.media_url)
            : [];
          if (importableImages.length) {
            const importButton = document.createElement("button");
            importButton.type = "button";
            importButton.textContent = "＋ أرسل الصور إلى Timeline";
            importButton.addEventListener("click", async () => {
              importButton.disabled = true;
              const timelineFiles = [];
              const textVideoImages = [];
              try {
                const orderedImages = [...importableImages].sort((a, b) => Number(a.scene || 0) - Number(b.scene || 0));
                const manifestScenes = Array.isArray(resultData.render_manifest?.scenes) ? resultData.render_manifest.scenes : [];
                for (let index = 0; index < orderedImages.length; index++) {
                  const asset = orderedImages[index];
                  const url = new URL(asset.media_url);
                  if (url.protocol !== "https:" || url.hostname !== "ai-video-studio-automation.jalavaj-3333.workers.dev") throw new Error("رابط صورة غير موثوق.");
                  result.textContent = "جاري تجهيز صورة المشهد " + (index + 1) + " من " + orderedImages.length + "...";
                  const response = await fetch(url.href, { mode: "cors", credentials: "omit" });
                  if (!response.ok) throw new Error("تعذر تحميل الصورة " + (index + 1) + ".");
                  const blob = await response.blob();
                  if (!blob.type.startsWith("image/")) throw new Error("الملف المسترجع ليس صورة صالحة.");
                  const sceneNumber = Number(asset.scene || index + 1);
                  const manifestScene = manifestScenes.find(scene => Number(scene.scene) === sceneNumber);
                  const duration = Number(manifestScene?.duration_seconds);
                  const file = new File([blob], "AI-Scene-" + String(sceneNumber).padStart(2, "0") + ".jpg", { type: blob.type });
                  const entry = {
                    file,
                    scene: sceneNumber,
                    duration: Number.isFinite(duration) && duration > 0 ? duration : Number(resultData.scene_duration_seconds || 8),
                    narration: String(manifestScene?.narration_text || resultData.script?.[sceneNumber - 1]?.narration || ""),
                    subtitleText: String(manifestScene?.subtitle_text || manifestScene?.narration_text || "")
                  };
                  timelineFiles.push(entry);
                  textVideoImages.push({ scene: sceneNumber, file });
                }
                window.dispatchEvent(new CustomEvent("avs:import-video-plan", {
                  detail: {
                    script: resultData.script || [],
                    storyboard: resultData.storyboard || [],
                    images: textVideoImages,
                    renderManifest: resultData.render_manifest || null,
                    sceneDurationSeconds: Number(resultData.scene_duration_seconds || 8),
                    generatedTitle: resultData.generated_title || task.title || "",
                    language: resultData.language || ""
                  }
                }));
                if (typeof window.addStudioFiles === "function") {
                  window.addStudioFiles(timelineFiles);
                  result.textContent = "تم إرسال السيناريو والصور إلى Text to Video وTimeline. راجع مدد المشاهد ثم أضف الصوت قبل التصدير.";
                } else {
                  result.textContent = "تم إرسال السيناريو والصور إلى Text to Video. محرر Timeline غير متاح حالياً.";
                }
              } catch (error) {
                result.textContent = "ما قدرناش نرسل الصور والمشاهد: " + error.message;
              } finally {
                importButton.disabled = false;
              }
            });
            details.appendChild(importButton);
          }

          // Export a portable production package for the editor / external render tools.
          const exportControls = document.createElement("div");
          exportControls.className = "automation-export-controls";

          const exportButton = document.createElement("button");
          exportButton.type = "button";
          exportButton.textContent = "⬇ تحميل ملف الإنتاج الكامل (JSON)";
          exportButton.addEventListener("click", () => {
            const productionPackage = {
              format: "aivsp-production-package",
              version: 1,
              exported_at: new Date().toISOString(),
              project: {
                title: resultData.generated_title || task.title || "AI Video Project",
                idea: resultData.idea || "",
                language: resultData.language || "",
                duration_seconds: resultData.duration_seconds || 0,
                scene_duration_seconds: resultData.scene_duration_seconds || 8,
                aspect_ratio: resultData.aspect_ratio || "9:16",
                continuity_reference: resultData.continuity_reference || "",
                motion_style: resultData.motion_style || "",
                platforms: resultData.platforms || []
              },
              script: resultData.script || [],
              storyboard: resultData.storyboard || [],
              images: resultData.images || [],
              render_manifest: resultData.render_manifest || null,
              audio_pipeline: resultData.audio_pipeline || { status: "not_connected" },
              publishing: {
                status: "requires_user_approval",
                automatic_publish_enabled: false
              },
              limitations: [
                "This package contains the production plan and generated assets, not a rendered MP4.",
                "Voice audio and final video rendering require connected audio and render engines."
              ]
            };
            const blob = new Blob([JSON.stringify(productionPackage, null, 2)], {
              type: "application/json;charset=utf-8"
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = (String(productionPackage.project.title).replace(/[^a-z0-9_-]+/gi, "-").slice(0, 60) || "aivsp-project") + "-production.json";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1500);
          });

          const subtitlesButton = document.createElement("button");
          subtitlesButton.type = "button";
          subtitlesButton.textContent = "⬇ تحميل الترجمة SRT";
          subtitlesButton.addEventListener("click", () => {
            const scenes = Array.isArray(resultData.render_manifest?.scenes)
              ? resultData.render_manifest.scenes
              : [];
            const formatSrtTime = value => {
              const milliseconds = Math.max(0, Math.round(Number(value || 0) * 1000));
              const hours = Math.floor(milliseconds / 3600000);
              const minutes = Math.floor((milliseconds % 3600000) / 60000);
              const seconds = Math.floor((milliseconds % 60000) / 1000);
              const millis = milliseconds % 1000;
              return [hours, minutes, seconds].map(part => String(part).padStart(2, "0")).join(":") +
                "," + String(millis).padStart(3, "0");
            };
            const entries = scenes
              .map(scene => {
                const text = String(scene.subtitle_text || scene.narration_text || "").trim();
                const rawStart = Number(scene.start_seconds);
                const start = Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : 0;
                const rawEnd = Number(scene.end_seconds);
                const rawDuration = Number(scene.duration_seconds);
                const endFromDuration = Number.isFinite(rawDuration) && rawDuration > 0
                  ? start + rawDuration
                  : start;
                const end = Number.isFinite(rawEnd) && rawEnd > start
                  ? rawEnd
                  : endFromDuration;
                if (!text || !Number.isFinite(end) || end <= start) return null;
                return { start, end: Math.max(start + 0.001, end), text };
              })
              .filter(Boolean)
              .map((entry, index) =>
                (index + 1) + "\n" +
                formatSrtTime(entry.start) + " --> " + formatSrtTime(entry.end) + "\n" +
                entry.text
              );
            if (!entries.length) {
              result.textContent = "ما كاين حتى نص جاهز للترجمة فهاد المشروع.";
              return;
            }
            const blob = new Blob(["\uFEFF" + entries.join("\n\n") + "\n"], {
              type: "application/x-subrip;charset=utf-8"
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "AI-VIDEO-STUDIO-subtitles.srt";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1500);
            result.textContent = "توجد ملف الترجمة SRT. تقدر تستورده فالمونتاج أو تضيفه للفيديو.";
          });

          const copyPromptsButton = document.createElement("button");
          copyPromptsButton.type = "button";
          copyPromptsButton.textContent = "نسخ جميع أوصاف المشاهد";
          copyPromptsButton.addEventListener("click", async () => {
            const scenes = Array.isArray(resultData.storyboard) ? resultData.storyboard : [];
            const promptText = scenes.map((scene, index) =>
              "SCENE " + (index + 1) + " (" + (scene.time || "") + ")\n" +
              String(scene.visual_prompt || scene.visual || "").trim() +
              (scene.narration ? "\nDIALOGUE / VOICEOVER: " + scene.narration : "")
            ).join("\n\n---\n\n");
            if (!promptText) {
              result.textContent = "ما كايناش أوصاف جاهزة للنسخ.";
              return;
            }
            try {
              await navigator.clipboard.writeText(promptText);
              result.textContent = "تنسخات أوصاف جميع المشاهد بنجاح.";
            } catch {
              result.textContent = "المتصفح منع النسخ التلقائي. حمّل ملف الإنتاج JSON واستخرج الأوصاف منه.";
            }
          });

          const sendToTextVideoButton = document.createElement("button");
          sendToTextVideoButton.type = "button";
          sendToTextVideoButton.textContent = "✍ إرسال السيناريو إلى Text to Video";
          sendToTextVideoButton.addEventListener("click", () => {
            if (!Array.isArray(resultData.script) || !resultData.script.length) {
              result.textContent = "ما كاين حتى سيناريو صالح للإرسال.";
              return;
            }
            window.dispatchEvent(new CustomEvent("avs:import-video-plan", {
              detail: {
                script: resultData.script,
                storyboard: resultData.storyboard || [],
                generated_title: resultData.generated_title || task.title || "",
                language: resultData.language || ""
              }
            }));
            result.textContent = "تبعث السيناريو إلى Text to Video. تقدر دابا تراجع المشاهد، تزيد الصور والصوت، وتكمل التصدير.";
          });

          exportControls.append(exportButton, subtitlesButton, copyPromptsButton, sendToTextVideoButton);
          details.appendChild(exportControls);

          const readiness = document.createElement("small");
          readiness.textContent = "حالة الإنتاج: " +
            (resultData.export_status || "المخطط والصور جاهزين حسب المتاح") +
            " — الصوت والرندر النهائي ما زال خاصهم محرك مربوط.";
          details.appendChild(readiness);

          item.appendChild(details);
        } else {
          const resultLine = document.createElement("small");
          resultLine.textContent = "النتيجة: " +
            (typeof task.result === "string" ? task.result : JSON.stringify(task.result));
          item.appendChild(resultLine);
        }
      }

      if (task.error) {
        const errorLine = document.createElement("small");
        errorLine.textContent = "الخطأ: " + task.error;
        item.appendChild(errorLine);
      }

      tasksList.appendChild(item);
    }
  }

  async function api(path, options = {}) {
    const token = getToken();

    return fetch(API + path, {
      ...options,
      cache: "no-store",
      headers: {
        "Accept": "application/json",
        ...(token ? { "Authorization": "Bearer " + token } : {}),
        ...(options.headers || {})
      }
    });
  }

  async function loadTasks() {
    const response = await api("/api/tasks");
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || "تعذر تحميل المهام.");
    }

    showTasks(data.tasks || []);
  }

  async function connectCloud() {
    connected = false;
    testButton.disabled = true;
    connectButton.disabled = true;
    status("جاري التحقق من تسجيل الدخول والاتصال السحابي...");
    result.textContent = "";

    try {
      const [healthResponse, sessionResponse] = await Promise.all([
        api("/health"),
        api("/auth/me")
      ]);

      const health = await healthResponse.json();
      const session = await sessionResponse.json();

      // Worker /health returns { online: true }, not { status: "online" }.
      if (!healthResponse.ok || health.online !== true) {
        throw new Error("خدمة Cloudflare Worker غير متاحة.");
      }

      // Worker /auth/me returns the GitHub account in the "login" field.
      if (!sessionResponse.ok || !session.authenticated ||
          session.login !== "jalavaj3333-debug") {
        throw new Error("خاصك تسجل الدخول بحساب GitHub المصرح به.");
      }

      connected = true;
      testButton.disabled = false;
      if (createVideoPlanButton) createVideoPlanButton.disabled = false;
      status("● متصل بالسحابة — " + session.login);
      result.textContent = "الاتصال ناجح. المهام والنتائج كتتحدث من قاعدة البيانات السحابية.";

      await loadTasks();

      if (refreshTimer) clearInterval(refreshTimer);
      refreshTimer = setInterval(() => {
        if (connected) {
          loadTasks().catch(error => {
            console.warn("Task refresh failed:", error);
          });
        }
      }, 15000);
    } catch (error) {
      connected = false;
      testButton.disabled = true;
      if (createVideoPlanButton) createVideoPlanButton.disabled = true;
      status("غير متصل بالسحابة.");
      result.textContent = error.message;
      if (refreshTimer) clearInterval(refreshTimer);
      refreshTimer = null;
    } finally {
      connectButton.disabled = false;
    }
  }

  async function createTestTask() {
    if (!connected) {
      result.textContent = "اختبر الاتصال السحابي أولاً.";
      return;
    }

    testButton.disabled = true;
    result.textContent = "جاري حفظ مهمة الاختبار...";

    try {
      const response = await api("/api/tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          task_type: "connection_test",
          title: "اختبار اتصال AI Video Studio",
          payload: {
            source: "Automation Studio",
            created_from: "AI VIDEO STUDIO PRO ULTIMATE"
          }
        })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "تعذر حفظ المهمة.");
      }

      result.textContent = "تم تسجيل المهمة. المحرك السحابي غادي يعالجها حسب الجدولة.";
      await loadTasks();
    } catch (error) {
      result.textContent = "فشل حفظ المهمة: " + error.message;
    } finally {
      testButton.disabled = !connected;
    }
  }

  async function createVideoPlan() {
    if (!connected) {
      result.textContent = "اختبر الاتصال السحابي أولاً.";
      return;
    }

    const idea = String(videoPlanIdea?.value || "").trim();
    if (!idea) {
      result.textContent = "كتب فكرة الفيديو أولاً.";
      return;
    }

    createVideoPlanButton.disabled = true;
    result.textContent = "جاري إعداد السيناريو والـStoryboard وتسجيل الخطة...";

    // Let the cloud Workers AI model create a script and storyboard for this exact idea.

    try {
      const response = await api("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task_type: "video_plan",
          title: idea.slice(0, 180),
          payload: {
            idea,
            language: "Moroccan Darija (الدارجة المغربية)",
            duration_seconds: 60,
            scene_duration_seconds: 8,
            aspect_ratio: "9:16",
            format: "short_video",
            platforms: ["youtube_shorts", "tiktok", "instagram_reels", "facebook_reels"],
            audience: "general_global_audience",
            style: "cinematic_educational",
            factual_content: true,
            require_user_approval_before_publishing: true
          }
        })
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "تعذر إنشاء خطة الفيديو.");
      }

      result.textContent = "تم تسجيل خطة الفيديو بنجاح. المحرك السحابي غادي يعالجها حسب الجدولة.";
      await loadTasks();
    } catch (error) {
      result.textContent = "فشل إنشاء الخطة: " + error.message;
    } finally {
      createVideoPlanButton.disabled = !connected;
    }
  }

  // Allow the unified idea-to-production workspace to submit a cloud job.
  window.addEventListener("avs:create-studio-job", async (event) => {
    const detail = event.detail && typeof event.detail === "object" ? event.detail : {};
    if (!connected) {
      result.textContent = "خاصك تتأكد من الاتصال السحابي قبل بدء الإنتاج.";
      return;
    }
    const idea = String(detail.idea || "").trim();
    if (!idea) {
      result.textContent = "الفكرة فارغة.";
      return;
    }
    const title = String(detail.title || idea).slice(0, 180);
    const button = document.getElementById("pwRunCloud");
    if (button) button.disabled = true;
    result.textContent = "جاري إرسال مشروعك إلى محرك الإنتاج السحابي...";
    try {
      const response = await api("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task_type: "video_plan",
          title,
          payload: {
            idea,
            language: detail.language || "Moroccan Darija (الدارجة المغربية)",
            duration_seconds: Number(detail.duration_seconds || 60),
            scene_duration_seconds: Number(detail.scene_duration_seconds || 8),
            aspect_ratio: detail.aspect_ratio || "9:16",
            format: "short_video",
            platforms: Array.isArray(detail.platforms) && detail.platforms.length
              ? detail.platforms
              : ["youtube_shorts", "instagram_reels", "tiktok"],
            style: detail.style || "cinematic realistic",
            continuity_reference: String(detail.continuity_reference || "").slice(0, 3000),
            motion_style: detail.motion_style || "natural",
            require_user_approval_before_publishing: true
          }
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "تعذر بدء الإنتاج.");
      result.textContent = "تسجّل مشروع الإنتاج السحابي بنجاح. غادي يتولد السيناريو والـStoryboard والصور، وتقدر تتابع النتيجة في لائحة المهام.";
      await loadTasks();
    } catch (error) {
      result.textContent = "تعذر بدء الإنتاج: " + error.message;
    } finally {
      if (button) button.disabled = false;
    }
  });

  connectButton.addEventListener("click", connectCloud);
  testButton.addEventListener("click", createTestTask);
  if (createVideoPlanButton) {
    createVideoPlanButton.addEventListener("click", createVideoPlan);
  }

  connectCloud();
})();