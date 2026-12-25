/* AI VIDEO STUDIO PRO — Unified Production Workflow
 * Free-first local project planner. Does not claim to generate AI video.
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = "aivsp_unified_production_projects_v1";
  const form = $("productionWorkflowForm");
  if (!form) return;

  const projectName = $("pwProjectName");
  const idea = $("pwIdea");
  const platform = $("pwPlatform");
  const ratio = $("pwRatio");
  const duration = $("pwDuration");
  const totalDuration = $("pwTotalDuration");
  const dialogue = $("pwDialogue");
  const motion = $("pwMotion");
  const continuity = $("pwContinuity");
  const scenesHost = $("pwScenes");
  const status = $("pwStatus");
  const count = $("pwSceneCount");
  let currentScenes = [];

  function readProjects() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) {
      return [];
    }
  }

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.dataset.state = isError ? "error" : "success";
  }

  function splitScenes(text) {
    const paragraphs = text.split(/\n+/).map((part) => part.trim()).filter(Boolean);
    const units = paragraphs.length > 1
      ? paragraphs
      : (text.match(/[^.!؟?]+[.!؟?]?/g) || []).map((part) => part.trim()).filter(Boolean);
    return units;
  }

  function makePrompt(scene, index) {
    const dialogueRule = dialogue.value === "none"
      ? "No spoken dialogue, no voiceover, no generated subtitles."
      : dialogue.value === "arabic"
        ? "All spoken dialogue must be in clear Modern Standard Arabic."
        : "All spoken dialogue must be exclusively authentic Moroccan Darija (الدارجة المغربية), with natural Moroccan pronunciation. Do not translate it into Modern Standard Arabic or mix languages.";
    const motionRule = {
      natural: "Use believable human movement and natural environmental motion; avoid zoom-only shots.",
      tracking: "Use a smooth cinematic tracking camera that follows the subject while preserving screen direction.",
      dolly: "Use a controlled cinematic dolly movement with realistic parallax and stable geography.",
      static: "Keep the camera locked; create visual interest through natural subject and environmental movement."
    }[motion.value] || "Use natural cinematic movement.";
    return [
      "Create one cinematic video shot based on the following scene.",
      "CONTINUITY: Preserve the exact same character identity, face, age appearance, hairstyle, wardrobe, body proportions, props, location, time of day, lighting direction and color grade across every shot.",
      continuity.value.trim() ? "PROJECT CONTINUITY REFERENCE: " + continuity.value.trim() : "",
      motionRule,
      dialogueRule,
      "Do not add unrequested characters, objects, text, logos or scene changes.",
      "Scene " + (index + 1) + ": " + scene,
      "Aspect ratio: " + ratio.value + ". Target duration: exactly " + duration.value + " seconds."
    ].filter(Boolean).join("\n");
  }

  function renderScenes() {
    scenesHost.replaceChildren();
    currentScenes.forEach((scene, index) => {
      const card = document.createElement("article");
      card.className = "pw-scene-card";
      const heading = document.createElement("h4");
      heading.textContent = "المشهد " + (index + 1);
      const text = document.createElement("p");
      text.textContent = scene;
      const time = document.createElement("small");
      time.textContent = "المدة المقترحة: " + duration.value + " ثانية";
      const prompt = document.createElement("textarea");
      prompt.readOnly = true;
      prompt.rows = 5;
      prompt.value = makePrompt(scene, index);
      prompt.setAttribute("aria-label", "Prompt المشهد " + (index + 1));
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "pw-secondary";
      copy.textContent = "نسخ Prompt المشهد";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(prompt.value);
          setStatus("تم نسخ Prompt المشهد " + (index + 1) + ".");
        } catch (_) {
          prompt.focus();
          prompt.select();
          setStatus("حدد النص وانسخه يدوياً؛ المتصفح منع النسخ التلقائي.", true);
        }
      });
      card.append(heading, text, time, prompt, copy);
      scenesHost.appendChild(card);
    });
    count.textContent = String(currentScenes.length);
  }

  function syncDurationLimit() {
    const sceneSeconds = Math.max(2, Math.min(60, Number(duration.value) || 8));
    const maxSeconds = Math.min(600, sceneSeconds * 12);
    totalDuration.max = String(maxSeconds);
    if (Number(totalDuration.value) > maxSeconds) {
      totalDuration.value = String(maxSeconds);
      setStatus(`الحد الأقصى الحالي هو ${maxSeconds} ثانية مع مدة ${sceneSeconds} ثانية للمشهد (12 مشهداً).`, true);
    }
  }

  duration.addEventListener("change", syncDurationLimit);
  totalDuration.addEventListener("change", syncDurationLimit);
  syncDurationLimit();

  function getProject() {
    return {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
      name: projectName.value.trim() || "مشروع بدون عنوان",
      idea: idea.value.trim(),
      platform: platform.value,
      aspect_ratio: ratio.value,
      scene_duration_seconds: Number(duration.value),
      duration_seconds: Number(totalDuration.value),
      dialogue_language: dialogue.value,
      motion_style: motion.value,
      continuity_reference: continuity.value.trim(),
      scenes: currentScenes.map((text, index) => ({
        order: index + 1,
        text,
        prompt: makePrompt(text, index)
      })),
      updated_at: new Date().toISOString()
    };
  }

  $("pwRunCloud").addEventListener("click", () => {
    const source = idea.value.trim();
    if (!source) {
      setStatus("كتب الفكرة أولاً باش يبدأ محرك AI الإنتاج.", true);
      idea.focus();
      return;
    }
    const platformMap = {
      youtube_shorts: ["youtube_shorts"],
      instagram_reels: ["instagram_reels"],
      tiktok: ["tiktok"],
      facebook_reels: ["facebook_reels"],
      youtube_long: ["youtube_shorts"]
    };
    const event = new CustomEvent("avs:create-studio-job", {
      detail: {
        title: projectName.value.trim() || source.slice(0, 100),
        idea: source,
        language: dialogue.value === "darija" ? "Moroccan Darija (الدارجة المغربية)" :
          dialogue.value === "arabic" ? "Arabic" : "No spoken dialogue",
        duration_seconds: Math.max(10, Math.min(600, Number(totalDuration.value) || 60)),
        scene_duration_seconds: Math.max(2, Math.min(60, Number(duration.value) || 8)),
        aspect_ratio: ratio.value,
        platforms: platformMap[platform.value] || ["youtube_shorts"],
        style: "cinematic realistic",
        continuity_reference: continuity.value.trim(),
        motion_style: motion.value
      }
    });
    window.dispatchEvent(event);
    setStatus("ترسلات الفكرة لمحرك AI السحابي. تأكد من اتصال GitHub في قسم Cloud Automation وتابع المهمة والنتائج هناك.");
  });

  $("pwGenerateScenes").addEventListener("click", () => {
    const source = idea.value.trim();
    if (!source) {
      setStatus("كتب الفكرة أو السيناريو أولاً.", true);
      idea.focus();
      return;
    }
    currentScenes = splitScenes(source);
    if (!currentScenes.length) {
      setStatus("ما قدرناش نستخرجو مشاهد من النص.", true);
      return;
    }
    renderScenes();
    setStatus("توجدات " + currentScenes.length + " مشاهد. هادي خطة وتقسيم أولي، ماشي فيديو مولّد.");
  });

  $("pwSaveProject").addEventListener("click", () => {
    if (!idea.value.trim()) {
      setStatus("كتب الفكرة قبل الحفظ.", true);
      return;
    }
    if (!currentScenes.length) currentScenes = splitScenes(idea.value.trim());
    const project = getProject();
    const projects = readProjects();
    const existing = projects.findIndex((item) => item.name === project.name);
    if (existing >= 0) {
      project.id = projects[existing].id;
      projects[existing] = project;
    } else {
      projects.unshift(project);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects.slice(0, 50)));
      renderScenes();
      setStatus("تحفظ المشروع محلياً على هاد الجهاز.");
    } catch (_) {
      setStatus("تعذر الحفظ المحلي. ممكن مساحة التخزين ممتلئة.", true);
    }
  });

  $("pwLoadProject").addEventListener("click", () => {
    const projects = readProjects();
    if (!projects.length) {
      setStatus("ما كاين حتى مشروع محفوظ على هاد الجهاز.", true);
      return;
    }
    const latest = projects[0];
    projectName.value = latest.name || "";
    idea.value = latest.idea || "";
    platform.value = latest.platform || "youtube_shorts";
    ratio.value = latest.aspect_ratio || "9:16";
    duration.value = String(latest.scene_duration_seconds || 8);
    totalDuration.value = String(latest.duration_seconds || 60);
    dialogue.value = latest.dialogue_language || "darija";
    motion.value = latest.motion_style || "natural";
    continuity.value = latest.continuity_reference || "";
    currentScenes = Array.isArray(latest.scenes) ? latest.scenes.map((scene) => scene.text || "").filter(Boolean) : splitScenes(idea.value);
    renderScenes();
    setStatus("تحمّل آخر مشروع محفوظ: " + latest.name);
  });

  $("pwOpenEditor").addEventListener("click", () => {
    if (!idea.value.trim()) {
      setStatus("كتب السيناريو أولاً.", true);
      return;
    }
    const target = $("videoScript");
    if (!target) {
      setStatus("محرر Text to Video غير متاح في هاد الصفحة.", true);
      return;
    }
    target.value = currentScenes.length ? currentScenes.join("\n\n") : idea.value.trim();
    const videoRatio = $("videoRatio");
    const sceneDuration = $("sceneDuration");
    if (videoRatio) videoRatio.value = ratio.value;
    if (sceneDuration) sceneDuration.value = String(Math.min(20, Math.max(2, Number(duration.value) || 8)));
    const link = document.querySelector('.menu-item[href="#text-to-video"]');
    if (link) link.click();
    $("text-to-video")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setStatus("تنقل السيناريو والإعدادات إلى Text to Video. اضغط «إنشاء المشاهد» لمراجعة الصور، ثم استعمل التصدير عند الجاهزية.");
  });

  $("pwExportJson").addEventListener("click", () => {
    if (!idea.value.trim()) {
      setStatus("كتب الفكرة قبل تصدير الخطة.", true);
      return;
    }
    if (!currentScenes.length) currentScenes = splitScenes(idea.value.trim());
    const blob = new Blob([JSON.stringify(getProject(), null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ai-video-production-plan.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setStatus("تصدّرات خطة الإنتاج بصيغة JSON.");
  });

  form.addEventListener("submit", (event) => event.preventDefault());
})();
