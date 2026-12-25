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
    return [
      "Create a cinematic video shot based on the following scene.",
      "Preserve character identity, wardrobe, location, lighting and continuity across all shots.",
      "Natural realistic movement; avoid unnecessary zoom-only motion.",
      "Spoken dialogue, if any, must be in authentic Moroccan Darija (الدارجة المغربية), not Modern Standard Arabic.",
      "Scene " + (index + 1) + ": " + scene,
      "Aspect ratio: " + ratio.value + ". Target duration: " + duration.value + " seconds."
    ].join("\n");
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

  function getProject() {
    return {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
      name: projectName.value.trim() || "مشروع بدون عنوان",
      idea: idea.value.trim(),
      platform: platform.value,
      aspect_ratio: ratio.value,
      scene_duration_seconds: Number(duration.value),
      scenes: currentScenes.map((text, index) => ({
        order: index + 1,
        text,
        prompt: makePrompt(text, index)
      })),
      updated_at: new Date().toISOString()
    };
  }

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
    target.value = currentScenes.length ? currentScenes.join("\\n\\n") : idea.value.trim();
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
