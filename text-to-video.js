
/* =========================================================
   AI VIDEO STUDIO PRO
   Smart Script Analysis + Cloudflare FLUX Image Generation
   Scene continuity + Retry + Manual Upload + Video Export
   ========================================================= */

(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  const script = $('videoScript');
  const list = $('sceneList');
  const status = $('textVideoStatus');
  const generate = $('generateScenes');
  const clear = $('clearScript');
  const exportBtn = $('exportVideo');
  const download = $('textVideoDownload');

  if (!script || !list || !generate || !exportBtn) return;

  const HORDE_API = 'https://aihorde.net/api/v2';
  const HORDE_KEY = '0000000000';
  const CLIENT_AGENT = 'AI-Video-Studio-Pro:2.0';

  const MAX_SCENES = 12;
  // Hard ceiling: at most 12 image API requests per generation run.
  const MAX_IMAGE_REQUESTS = 12;
  const MAX_RETRIES = 3;
  let imageRequestsUsed = 0;
  const POLL_INTERVAL = 3000;
  const MAX_WAIT = 180;

  let scenes = [];
  let outputUrl = null;
  let busy = false;

  const say = message => {
    if (status) status.textContent = message;
    const label = $('textVideoProgressLabel');
    if (label) label.textContent = message;
  };

  function setProgress(value, message) {
    const progress = $('textVideoProgress');
    const label = $('textVideoProgressLabel');
    if (progress) progress.value = Math.max(0, Math.min(100, value));
    if (label && message) label.textContent = message;
    say(message || status?.textContent || '');
  }

  const wait = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

  const esc = value =>
    String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));

  function ratioSize() {
    const ratio = $('videoRatio')?.value;

    // Keep both dimensions at or below 576px to avoid AI Horde's
    // high-resolution kudos requirement for anonymous clients.
    // AI Horde / Stable Diffusion dimensions should use multiples of 64.
    // Keep both dimensions at or below 576px for the anonymous free tier.
    if (ratio === '9:16') return [320, 576];
    if (ratio === '1:1') return [512, 512];

    return [576, 320];
  }

  // -------------------------------------------------------
  // 1. SMART SCRIPT ANALYSIS
  // -------------------------------------------------------

  function cleanText(text) {
    return String(text || '')
      .replace(/\r/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function splitSentences(text) {
    // علامات الوقف العربية واللاتينية؛ الفواصل تُجمع لاحقاً في مشاهد مترابطة.
    return text.split(/(?<=[.!؟?،؛,;])\s+/u)
      .map(part => part.trim())
      .filter(Boolean);
  }

  function isHeading(text) {
    const value = text.trim();

    return (
      value.length < 55 &&
      !/[.!؟?،؛]/.test(value) &&
      /^(المشهد|مشهد|scene|chapter|الفصل)\s*[\d٠-٩0-9]*/i.test(value)
    );
  }

  function buildSceneGroups(rawText) {
    const text = cleanText(rawText);

    if (!text) return [];

    // First, preserve user-defined paragraphs.
    const paragraphs = text
      .split(/\n\s*\n/)
      .map(part => part.trim())
      .filter(Boolean);

    let groups = [];

    for (const paragraph of paragraphs) {
      if (isHeading(paragraph)) continue;

      const sentences = splitSentences(paragraph);

      // Short paragraphs are kept together as one event.
      if (
        sentences.length <= 2 &&
        paragraph.length <= 550
      ) {
        groups.push(paragraph);
        continue;
      }

      // Long paragraphs are grouped into related sentence pairs.
      let current = [];

      for (const sentence of sentences) {
        current.push(sentence);

        const combined = current.join(' ');

        if (
          current.length >= 2 ||
          combined.length >= 420
        ) {
          groups.push(combined);
          current = [];
        }
      }

      if (current.length) {
        groups.push(current.join(' '));
      }
    }

    // Merge very short fragments with their neighbors.
    const merged = [];

    for (const item of groups) {
      if (
        merged.length &&
        item.length < 45 &&
        merged[merged.length - 1].length < 350
      ) {
        merged[merged.length - 1] += ' ' + item;
      } else {
        merged.push(item);
      }
    }

    // Do not silently discard the rest of the script.
    if (merged.length > MAX_SCENES) {
      const firstScenes = merged.slice(0, MAX_SCENES - 1);
      const remaining = merged.slice(MAX_SCENES - 1);

      firstScenes.push(remaining.join(' '));

      return firstScenes;
    }

    return merged;
  }

  // -------------------------------------------------------
  // 2. SCENE VISUAL ANALYSIS
  // -------------------------------------------------------

  function analyzeScene(arabicText, englishPrompt, index) {
    const narration = cleanText(arabicText);
    const visual = String(englishPrompt || '').trim();
    return {
      number: index + 1,
      source: narration,
      visualDescription: visual,
      prompt: makeImagePrompt(visual, index)
    };
  }

  function makeImagePrompt(englishPrompt, index) {
    const [width, height] = ratioSize();
    const orientation = width > height ? 'landscape 16:9 cinematic composition'
      : width === height ? 'square 1:1 balanced composition'
      : 'vertical 9:16 portrait composition';
    return [
      'Create one photorealistic cinematic film frame.',
      orientation,
      'Preserve recurring character identity, clothing, props and location.',
      'Realistic anatomy, natural expressions, physically plausible details.',
      'Professional cinematography, deliberate composition, rich natural lighting.',
      'One moment only. No collage, storyboard, split screen, text, captions, subtitles, logos or watermarks.',
      'Visual scene ' + (index + 1) + ':',
      String(englishPrompt || '').replace(/[\u0000-\u001F]/g, ' ').slice(0, 1800).trim()
    ].join('\n');
  }

  async function generateScriptFromIdea(idea) {
    const token = sessionStorage.getItem('avs_cloud_session') || '';
    if (!token) throw new Error('خاصك تربط حساب الاستوديو أولاً من Cloud Automation.');
    const response = await fetch(
      'https://ai-video-studio-automation.jalavaj-3333.workers.dev/api/generate-script',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({
          idea: String(idea || '').trim(),
          language: $('videoLanguage')?.value === 'ar'
            ? 'Moroccan Darija (Arabic script)'
            : $('videoLanguage')?.value || 'Moroccan Darija',
          scene_count: MAX_SCENES
        })
      }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) throw new Error(data.error || 'تعذر توليد السيناريو.');
    if (!Array.isArray(data.scenes) || !data.scenes.length) throw new Error('لم يرجع النموذج مشاهد صالحة.');
    return data.scenes;
  }

  // 3. CLOUDFLARE WORKERS AI IMAGE API
  // -------------------------------------------------------

  // Set this to the deployed Cloudflare Worker URL after setup.
  const IMAGE_API_URL = 'https://ai-video-studio-image-api.jalavaj-3333.workers.dev';

  async function requestCloudflareImage(scene, index) {
    if (IMAGE_API_URL.includes('YOUR-WORKER-NAME')) {
      throw new Error('خاصنا نكملو إعداد Cloudflare Worker أولاً.');
    }

    if (imageRequestsUsed >= MAX_IMAGE_REQUESTS) {
      throw new Error('وصلنا للحد الأقصى ديال 12 طلب صورة فهاد العملية.');
    }

    imageRequestsUsed++;
    const [width, height] = ratioSize();
    const response = await fetch(IMAGE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: scene.prompt,
        width,
        height
      })
    });

    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(body.error || `Cloudflare HTTP ${response.status}`);
    }

    if (!body.image) {
      throw new Error('الخدمة ما رجعاتش الصورة.');
    }

    return await createLocalImage(body.image);
  }

  async function loadSceneImage(scene, index, remainingScenes) {
    let lastError;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        say(`المشهد ${index + 1}: توليد الصورة بمحرك FLUX، محاولة ${attempt}...`);

        const localImage = await requestCloudflareImage(scene, index);

        if (scene.imageUrl) URL.revokeObjectURL(scene.imageUrl);
        scene.image = localImage.image;
        scene.imageUrl = localImage.url;
        return scene.image;

      } catch (error) {
        lastError = error;
        console.error(`Scene ${index + 1}, attempt ${attempt}:`, error);

        // Preserve one initial request slot for every remaining scene.
        const retryBudgetAvailable =
          imageRequestsUsed < MAX_IMAGE_REQUESTS - remainingScenes;

        if (attempt < MAX_RETRIES && retryBudgetAvailable) {
          say(`المشهد ${index + 1}: تعذر التوليد، إعادة المحاولة...`);
          await wait(2000);
        } else {
          break;
        }
      }
    }

    throw lastError || new Error('فشل توليد الصورة.');
  }

  async function createLocalImage(imageData) {
    if (!imageData || typeof imageData !== 'string') {
      throw new Error('الخدمة لم ترجع بيانات الصورة.');
    }

    let blob;

    const normalized = imageData.trim();

    if (normalized.startsWith('data:image/')) {
      const response = await fetch(normalized);
      blob = await response.blob();

    } else if (
      /^[A-Za-z0-9+/=\s]+$/.test(normalized) &&
      normalized.length > 100
    ) {
      const base64 = normalized.replace(/\s/g, '');
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);

      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      blob = new Blob([bytes], {
        type: 'image/webp'
      });

    } else {
      let imageAddress;

      try {
        imageAddress = new URL(normalized);
      } catch {
        throw new Error('رابط الصورة غير صالح.');
      }

      if (imageAddress.protocol !== 'https:') {
        throw new Error('رابط الصورة غير آمن.');
      }

      const response = await fetch(imageAddress.href, {
        mode: 'cors'
      });

      if (!response.ok) {
        throw new Error(
          `تعذر تنزيل الصورة: HTTP ${response.status}`
        );
      }

      blob = await response.blob();
    }

    if (!blob.type.startsWith('image/')) {
      throw new Error('النتيجة المستلمة ليست صورة.');
    }

    const localUrl = URL.createObjectURL(blob);
    const img = new Image();

    try {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () =>
          reject(new Error('تعذر فتح الصورة الناتجة.'));

        img.src = localUrl;
      });

      if (!img.naturalWidth || !img.naturalHeight) {
        throw new Error('الصورة فارغة أو غير صالحة.');
      }

      return {
        image: img,
        url: localUrl
      };

    } catch (error) {
      URL.revokeObjectURL(localUrl);
      throw error;
    }
  }

  // -------------------------------------------------------
  // MOTION PROMPT PREPARATION (does not generate video)
  // -------------------------------------------------------

  function makeMotionPrompt(scene, index) {
    return [
      'Create a short image-to-video animation from the supplied image.',
      'Preserve the exact identity, face, clothing, body proportions,',
      'objects, location, lighting and composition from the source image.',
      'Animate only the people and objects already visible in the image.',
      'Use subtle, realistic human motion: natural blinking, breathing,',
      'small head turns, gentle hand gestures and believable body movement.',
      'Keep motion smooth and physically plausible.',
      'Keep the camera mostly steady with only subtle cinematic movement.',
      'Do not change the scene, add people, replace objects, or alter clothing.',
      'No face morphing, no extra limbs, no flicker, no sudden transitions.',
      'No text, subtitles, logos or watermarks.',
      '',
      'SCENE DESCRIPTION:',
      scene.visualPrompt || scene.visualDescription,
      '',
      'Target: a coherent 5-second photorealistic video.'
    ].join('\n');
  }

  // Read the user's locally saved Darija voice phrases so they can be
  // attached to individual scenes without uploading them again.
  async function readSavedVoicePhrases() {
    if (!window.indexedDB) throw new Error('التخزين المحلي غير مدعوم فهاد المتصفح.');
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('avs-voice-phrase-library', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('phrases')) {
          request.result.createObjectStore('phrases', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('تعذر فتح مكتبة الصوت.'));
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction('phrases', 'readonly').objectStore('phrases').getAll();
        request.onsuccess = () => resolve((request.result || []).filter(item => item?.blob && item?.text));
        request.onerror = () => reject(request.error || new Error('تعذر قراءة المقاطع الصوتية.'));
      });
    } finally {
      db.close();
    }
  }

  // -------------------------------------------------------
  // 4. DISPLAY SCENE CARDS
  // -------------------------------------------------------

  function renderCards() {
    list.innerHTML = '';

    scenes.forEach((scene, index) => {
      const card = document.createElement('div');
      card.className = 'scene-card';

      card.innerHTML = `
        <strong>المشهد ${index + 1}</strong>

        <label>مدة المشهد بالثواني</label>
        <input type="number" class="scene-duration-input" min="2" max="20" step="1" value="${Math.max(2, Math.min(20, Number(scene.durationSeconds) || Number($('sceneDuration')?.value) || 5))}" aria-label="مدة المشهد ${index + 1} بالثواني">

        <p>${esc(scene.text)}</p>

        <div class="scene-image-area">
          <img
            class="scene-image-preview"
            alt="صورة المشهد ${index + 1}"
            hidden
          >

          <p class="scene-image-status">
            في انتظار الصورة...
          </p>
        </div>

        <label>أو ارفع صورة من جهازك</label>

        <input
          type="file"
          accept="image/*"
          aria-label="صورة المشهد ${index + 1}"
        >

        <label>التعليق الصوتي لهذا المشهد (ملف صوتي من جهازك)</label>
        <input
          type="file"
          class="scene-audio-input"
          accept="audio/*"
          aria-label="الصوت الخاص بالمشهد ${index + 1}"
        >
        <button type="button" class="scene-voice-phrase-btn">اختيار مقطع من مكتبة صوتي</button>
        <select class="scene-voice-phrase-select" hidden aria-label="اختيار مقطع صوتي محفوظ">
          <option value="">اختار جملة مسجلة...</option>
        </select>
        <small class="scene-audio-status" aria-live="polite">مازال ما تزاد حتى ملف صوتي.</small>

        <div class="motion-prep" style="margin-top:12px">
          <button type="button" class="prepare-motion-btn">
            تحضير وصف تحريك المشهد
          </button>
          <div class="motion-prompt-area" hidden style="margin-top:10px">
            <textarea class="motion-prompt-text" rows="7" readonly
              style="width:100%;box-sizing:border-box"></textarea>
            <button type="button" class="copy-motion-btn">
              نسخ وصف الحركة
            </button>
            <small class="motion-copy-status" aria-live="polite"></small>
          </div>
        </div>
      `;

      const preview = card.querySelector('img');
      const imageStatus = card.querySelector('.scene-image-status');
      const durationInput = card.querySelector('.scene-duration-input');
      durationInput?.addEventListener('change', () => {
        const value = Number(durationInput.value);
        if (!Number.isFinite(value)) {
          durationInput.value = String(scene.durationSeconds || 5);
          return;
        }
        scene.durationSeconds = Math.max(2, Math.min(20, Math.round(value)));
        durationInput.value = String(scene.durationSeconds);
      });
      const input = card.querySelector('input[accept="image/*"]');
      const audioInput = card.querySelector('.scene-audio-input');
      const audioStatus = card.querySelector('.scene-audio-status');
      const phraseButton = card.querySelector('.scene-voice-phrase-btn');
      const phraseSelect = card.querySelector('.scene-voice-phrase-select');
      if (scene.audioFile && audioStatus) {
        audioStatus.textContent = 'الصوت مرفق: ' + scene.audioFile.name;
      }
      phraseButton?.addEventListener('click', async () => {
        phraseButton.disabled = true;
        if (audioStatus) audioStatus.textContent = 'كنقلبو على المقاطع المحفوظة فهاد الجهاز...';
        try {
          const phrases = await readSavedVoicePhrases();
          if (!phrases.length) {
            if (audioStatus) audioStatus.textContent = 'مكتبة المقاطع فارغة. سجل جُملاً واحفظها أولاً في مكتبة صوتي.';
            return;
          }
          phraseSelect.replaceChildren();
          const placeholder = document.createElement('option');
          placeholder.value = '';
          placeholder.textContent = 'اختار جملة مسجلة...';
          phraseSelect.appendChild(placeholder);
          phrases.forEach(phrase => {
            const option = document.createElement('option');
            option.value = String(phrase.id);
            option.textContent = phrase.text;
            phraseSelect.appendChild(option);
          });
          phraseSelect.hidden = false;
          if (audioStatus) audioStatus.textContent = 'اختار الجملة اللي بغيتي تربط بهاد المشهد.';
        } catch (error) {
          if (audioStatus) audioStatus.textContent = 'تعذر فتح مكتبة الصوت: ' + error.message;
        } finally {
          phraseButton.disabled = false;
        }
      });
      phraseSelect?.addEventListener('change', async () => {
        const selectedId = phraseSelect.value;
        if (!selectedId) return;
        try {
          const phrases = await readSavedVoicePhrases();
          const phrase = phrases.find(item => String(item.id) === selectedId);
          if (!phrase) throw new Error('المقطع المختار ما بقاش موجود فالمكتبة.');
          const extension = phrase.mimeType?.includes('mp4') ? 'm4a' : 'webm';
          scene.audioFile = new File([phrase.blob], 'voice-phrase-scene-' + (index + 1) + '.' + extension, {
            type: phrase.mimeType || phrase.blob.type || 'audio/webm',
            lastModified: Number(phrase.createdAt) || Date.now()
          });
          if (audioStatus) audioStatus.textContent = 'تم ربط الجملة المحفوظة بالمشهد ' + (index + 1) + ': ' + phrase.text;
          say('تم استيراد مقطع صوتي من مكتبتك للمشهد ' + (index + 1) + '.');
        } catch (error) {
          if (audioStatus) audioStatus.textContent = 'تعذر استعمال المقطع: ' + error.message;
        }
      });
      audioInput?.addEventListener('change', () => {
        const file = audioInput.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('audio/')) {
          say('اختار ملفاً صوتياً صالحاً.');
          audioInput.value = '';
          return;
        }
        scene.audioFile = file;
        if (audioStatus) audioStatus.textContent = 'تم إرفاق الصوت: ' + file.name + ' — مدة المشهد غادي تتكيف تلقائياً مع مدة التعليق عند التصدير.';
        say('تم إرفاق التعليق الصوتي بالمشهد ' + (index + 1) + '.');
      });
      const speakButton = document.createElement('button');
      speakButton.type = 'button';
      speakButton.textContent = 'استمع للتعليق الصوتي';
      card.querySelector('p').after(speakButton);
      speakButton.addEventListener('click', () => {
        if (!('speechSynthesis' in window)) {
          say('القراءة الصوتية غير مدعومة في هذا المتصفح.');
          return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(scene.text);
        utterance.lang = 'ar-MA';
        utterance.rate = 0.92;
        window.speechSynthesis.speak(utterance);
      });

      if (scene.imageUrl) {
        preview.src = scene.imageUrl;
        preview.hidden = false;
        imageStatus.textContent = 'الصورة جاهزة';
      }

      const motionArea = card.querySelector('.motion-prompt-area');
      const motionText = card.querySelector('.motion-prompt-text');
      const prepareMotion = card.querySelector('.prepare-motion-btn');
      const copyMotion = card.querySelector('.copy-motion-btn');
      const copyStatus = card.querySelector('.motion-copy-status');

      prepareMotion.addEventListener('click', () => {
        motionText.value = makeMotionPrompt(scene, index);
        motionArea.hidden = false;
        copyStatus.textContent = 'الوصف جاهز. استعمله مع أداة Image-to-Video.';
        say(`تم تحضير وصف الحركة للمشهد ${index + 1}.`);
      });

      copyMotion.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(motionText.value);
          copyStatus.textContent = 'تم نسخ وصف الحركة.';
        } catch {
          motionText.focus();
          motionText.select();
          copyStatus.textContent = 'حدّد النص وانسخه يدوياً باستعمال Ctrl+C.';
        }
      });

      input.addEventListener('change', () => {
        const file = input.files?.[0];

        if (!file) return;

        if (!file.type.startsWith('image/')) {
          say('اختار ملف صورة صالح.');
          input.value = '';
          return;
        }

        const localUrl = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {
          if (scene.imageUrl) {
            URL.revokeObjectURL(scene.imageUrl);
          }

          scene.image = img;
          scene.imageUrl = localUrl;

          preview.src = localUrl;
          preview.hidden = false;

          imageStatus.textContent =
            'تم استعمال الصورة المرفوعة';

          updateExportButton();
          say(`تم تحديث صورة المشهد ${index + 1}.`);
        };

        img.onerror = () => {
          URL.revokeObjectURL(localUrl);
          say('تعذر فتح الصورة المختارة.');
        };

        img.src = localUrl;
      });

      list.appendChild(card);
    });
  }

  function importedSceneDuration(item, storyboard, plan) {
    const fallback = Number(plan.sceneDurationSeconds) || Number($('sceneDuration')?.value) || 5;
    const manifestDuration = Number(storyboard.duration_seconds || item.duration_seconds);
    if (Number.isFinite(manifestDuration) && manifestDuration > 0) return Math.max(2, Math.min(20, manifestDuration));
    const range = String(item.time || storyboard.time || '').match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/);
    if (range) {
      const duration = Number(range[2]) - Number(range[1]);
      if (Number.isFinite(duration) && duration > 0) return Math.max(2, Math.min(20, duration));
    }
    return Math.max(2, Math.min(20, fallback));
  }

  // Import the cloud storyboard, matching images and per-scene durations.
  window.addEventListener('avs:import-video-plan', async event => {
    if (busy) {
      say('انتظر حتى تسالي عملية التوليد الحالية قبل استيراد خطة جديدة.');
      return;
    }
    const plan = event.detail && typeof event.detail === 'object' ? event.detail : {};
    const scriptItems = Array.isArray(plan.script) ? plan.script : [];
    const storyboardItems = Array.isArray(plan.storyboard) ? plan.storyboard : [];
    const imageItems = Array.isArray(plan.images) ? plan.images : [];
    const manifestScenes = Array.isArray(plan.renderManifest?.scenes) ? plan.renderManifest.scenes : [];
    if (!scriptItems.length) {
      say('الخطة السحابية ما فيها حتى مشهد صالح للاستيراد.');
      return;
    }
    scenes.forEach(scene => {
      if (scene.imageUrl) URL.revokeObjectURL(scene.imageUrl);
    });
    scenes = scriptItems.slice(0, MAX_SCENES).map((item, index) => {
      const storyboard = storyboardItems[index] || {};
      const manifest = manifestScenes.find(entry => Number(entry.scene) === index + 1) || {};
      const narration = cleanText(item.narration || item.arabicText || storyboard.narration || '');
      const visualPrompt = String(storyboard.visual_prompt || storyboard.visual || item.visual || item.englishPrompt || '').trim();
      const analysis = analyzeScene(narration, visualPrompt, index);
      return {
        text: narration,
        visualPrompt,
        visualDescription: analysis.visualDescription,
        prompt: analysis.prompt,
        durationSeconds: importedSceneDuration(item, { ...storyboard, ...manifest }, plan),
        image: null,
        imageUrl: null,
        audioFile: null
      };
    }).filter(scene => scene.text || scene.visualPrompt);
    if (!scenes.length) {
      say('لم يتم العثور على مشاهد تحتوي على نص أو وصف بصري.');
      return;
    }
    const imageLoads = imageItems.map(async asset => {
      const sceneIndex = Number(asset.scene) - 1;
      const scene = scenes[sceneIndex];
      if (!scene || !(asset.file instanceof Blob)) return;
      const localUrl = URL.createObjectURL(asset.file);
      const image = new Image();
      try {
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error('تعذر فتح صورة المشهد ' + (sceneIndex + 1)));
          image.src = localUrl;
        });
        scene.image = image;
        scene.imageUrl = localUrl;
      } catch (error) {
        URL.revokeObjectURL(localUrl);
        console.warn(error);
      }
    });
    await Promise.all(imageLoads);
    script.value = scenes.map(scene => scene.text).filter(Boolean).join('\n');
    renderCards();
    updateExportButton();
    const importedImages = scenes.filter(scene => scene.image).length;
    setProgress(15, 'تم استيراد ' + scenes.length + ' مشاهد و' + importedImages + ' صور، مع مدد كل مشهد. يمكنك تعديل المدد وإضافة الصوت ثم التصدير.');
    document.getElementById('text-to-video')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function updateExportButton() {
    exportBtn.disabled = !scenes.some(scene =>
      scene.image?.complete &&
      scene.image.naturalWidth > 0
    );
  }

  // -------------------------------------------------------
  // 5. GENERATE SCENES
  // -------------------------------------------------------

  generate.addEventListener('click', async () => {
    const raw = script.value.trim();

    if (!raw) {
      say('كتب السكريبت أولاً.');
      return;
    }

    if (busy) return;

    busy = true;
    generate.disabled = true;
    exportBtn.disabled = true;

    scenes.forEach(scene => {
      if (scene.imageUrl) {
        URL.revokeObjectURL(scene.imageUrl);
      }
    });

    scenes = [];

    setProgress(5, 'المرحلة 1/4: كتابة السيناريو من الفكرة...');
    try {
      const generatedScenes = await generateScriptFromIdea(raw);
      scenes = generatedScenes.slice(0, MAX_SCENES).map((item, index) => {
        const arabicText = cleanText(item.arabicText);
        const analysis = analyzeScene(arabicText, item.englishPrompt, index);
        return {
          text: arabicText,
          visualPrompt: String(item.englishPrompt || '').trim(),
          visualDescription: analysis.visualDescription,
          prompt: analysis.prompt,
          image: null,
          imageUrl: null
        };
      });
      if (!scenes.length) throw new Error('لم يتم إنشاء أي مشهد صالح.');
      setProgress(20, 'المرحلة 2/4: السيناريو جاهز. توليد الصور تلقائياً...');
    } catch (error) {
      say('تعذر إنشاء السيناريو: ' + error.message);
      busy = false;
      generate.disabled = false;
      exportBtn.disabled = true;
      return;
    }

    renderCards();

    setProgress(20, `المرحلة 2/4: توليد صور ${scenes.length} مشاهد...`);

    let success = 0;
    let failed = 0;
    imageRequestsUsed = 0;

    try {
      for (let i = 0; i < scenes.length; i++) {
        setProgress(20 + ((i / scenes.length) * 55), `توليد الصورة ${i + 1} من ${scenes.length}...`);
        const card = list.children[i];

        const imageStatus = card?.querySelector(
          '.scene-image-status'
        );

        if (imageStatus) {
          imageStatus.textContent =
            'جاري تحليل وصف المشهد وإرسال طلب الصورة...';
        }

        say(
          `إنشاء صورة المشهد ${i + 1} من ${scenes.length}...`
        );

        try {
          await loadSceneImage(scenes[i], i, scenes.length - i - 1);

          const preview = card?.querySelector('img');

          if (preview) {
            preview.src = scenes[i].imageUrl;
            preview.hidden = false;
          }

          if (imageStatus) {
            imageStatus.textContent =
              'تم إنشاء الصورة بنجاح';
          }

          success++;
          updateExportButton();

        } catch (error) {
          console.error(`Scene ${i + 1}:`, error);

          if (imageStatus) {
            imageStatus.textContent =
              'فشل التوليد: ' + error.message;
          }

          failed++;
        }
      }

      updateExportButton();

      setProgress(78, `اكتمل توليد الصور: ${success} ناجحة و${failed} فاشلة. تجهيز الصوت...`);
      if ('speechSynthesis' in window) {
        // واجهة المتصفح تسمح بالاستماع، لكنها لا توفر مساراً صوتياً قابلاً للتسجيل داخل MediaRecorder.
        say('المرحلة 3/4: التعليق الصوتي متاح للمعاينة في المتصفح، لكنه لن يُدمج في ملف WebM بهذه النسخة.');
      }

    } finally {
      busy = false;
      generate.disabled = false;
      updateExportButton();
      if (success > 0) {
        setProgress(88, 'المرحلة 4/4: تركيب الفيديو وتصديره تلقائياً...');
        setTimeout(() => exportBtn.click(), 50);
      } else {
        setProgress(0, 'لم تنجح أي صورة؛ راجع اتصال خدمة الصور ثم أعد المحاولة.');
      }
    }
  });

  // -------------------------------------------------------
  // 6. CLEAR PROJECT
  // -------------------------------------------------------

  clear?.addEventListener('click', () => {
    if (busy) {
      say('انتظر حتى تنتهي عملية إنشاء الصور.');
      return;
    }

    script.value = '';

    scenes.forEach(scene => {
      if (scene.imageUrl) {
        URL.revokeObjectURL(scene.imageUrl);
      }
    });

    scenes = [];
    list.innerHTML = '';

    exportBtn.disabled = true;

    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      outputUrl = null;
    }

    if (download) {
      download.hidden = true;
      download.removeAttribute('href');
    }

    say('تم مسح السكريبت والمشاهد.');
  });

  // -------------------------------------------------------
  // 7. DRAW VIDEO SCENE
  // -------------------------------------------------------

  function drawScene(ctx, canvas, scene, time, index, total) {
    const width = canvas.width;
    const height = canvas.height;

    ctx.fillStyle = '#090909';
    ctx.fillRect(0, 0, width, height);

    if (
      scene.image?.complete &&
      scene.image.naturalWidth > 0
    ) {
      const image = scene.image;

      const scale =
        Math.max(
          width / image.width,
          height / image.height
        ) * (1 + 0.12 * time);

      const imageWidth = image.width * scale;
      const imageHeight = image.height * scale;

      const drift =
        (time - 0.5) * Math.min(width * 0.08, 70);

      ctx.drawImage(
        image,
        (width - imageWidth) / 2 + drift,
        (height - imageHeight) / 2,
        imageWidth,
        imageHeight
      );

    } else {
      const gradient = ctx.createLinearGradient(
        0, 0, width, height
      );

      gradient.addColorStop(0, '#252018');
      gradient.addColorStop(1, '#050505');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }

    const overlay = ctx.createLinearGradient(
      0, 0, 0, height
    );

    overlay.addColorStop(0, 'rgba(0,0,0,.05)');
    overlay.addColorStop(1, 'rgba(0,0,0,.82)');

    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);

    if ($('showVideoSubtitles')?.checked) {
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillStyle = '#fff';

      const subtitleText = String(scene.text || '')
        .replace(/^\s*#{1,6}\s*/gm, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/^\s*(?:الصورة|التعليق الصوتي|التعليق الصوتى|الوصف)\s*[:：]\s*/gim, '')
        .replace(/^\s*(?:المشهد|مشهد)\s*[0-9٠-٩]+\s*[-—:]?\s*/gm, '')
        .replace(/[`*_]/g, '')
        .trim();

      ctx.font =
        `700 ${Math.max(28, Math.round(width * 0.04))}px Cairo, sans-serif`;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 14;

      const words = subtitleText.split(/\s+/);
      const rows = [];
      let row = '';

      for (const word of words) {
        const test = row ? row + ' ' + word : word;
        if (ctx.measureText(test).width > width * 0.82 && row) {
          rows.push(row);
          row = word;
        } else {
          row = test;
        }
      }

      if (row) rows.push(row);

      // Render every subtitle row in timed pages instead of silently
      // dropping everything after the first five lines.
      const rowsPerPage = 5;
      const pageCount = Math.max(1, Math.ceil(rows.length / rowsPerPage));
      const normalizedTime = Math.max(0, Math.min(0.999999, Number(time) || 0));
      const pageIndex = Math.min(pageCount - 1, Math.floor(normalizedTime * pageCount));
      const visibleRows = rows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage);
      // حجم خط ديناميكي حتى تتسع الترجمة داخل مساحة آمنة.
      const availableHeight = height * 0.34;
      const fontSize = Math.max(16, Math.min(
        Math.round(width * 0.04),
        Math.floor(availableHeight / Math.max(1, visibleRows.length * 1.25))
      ));
      ctx.font = `700 ${fontSize}px Cairo, sans-serif`;
      const lineHeight = Math.max(fontSize * 1.25, 22);
      const start = height * 0.70 - (visibleRows.length * lineHeight) / 2;
      visibleRows.forEach((line, i) => ctx.fillText(line, width / 2, start + i * lineHeight));

      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = '#e7c77f';

    ctx.font =
      `600 ${Math.max(15, width * 0.018)}px Cairo, sans-serif`;

    ctx.fillText(
      `${String(index + 1).padStart(2, '0')} / ` +
      `${String(total).padStart(2, '0')}`,
      width / 2,
      height * 0.94
    );
  }

  // -------------------------------------------------------
  // 8. EXPORT VIDEO
  // -------------------------------------------------------

  exportBtn.addEventListener('click', async () => {
    if (busy || !scenes.length) return;

    const usableScenes = scenes.filter(scene =>
      scene.image?.complete &&
      scene.image.naturalWidth > 0
    );

    if (!usableScenes.length) {
      say('ما كايناش صور جاهزة للتصدير.');
      return;
    }

    if (
      !window.MediaRecorder ||
      !HTMLCanvasElement.prototype.captureStream
    ) {
      say('استعمل Chrome أو Edge حديث.');
      return;
    }

    busy = true;
    exportBtn.disabled = true;
    generate.disabled = true;

    let stream;
    let recorder;
    let audioContext;

    try {
      const [width, height] = ratioSize();

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');

      if (!ctx) {
        throw new Error('تعذر إنشاء Canvas.');
      }

      stream = canvas.captureStream(30);

      // Mix scene narration and Audio Timeline tracks into the exported video.
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      const scenesWithAudio = usableScenes.map(scene => scene.audioFile || null);
      const timelineTracks = (window.getStudioAudioTracks?.() || []).filter(track =>
        track?.file && !track.muted
      );
      if (scenesWithAudio.some(Boolean) || timelineTracks.length) {
        if (!AudioContextClass) {
          throw new Error('متصفحك لا يدعم دمج الصوت. جرّب Chrome حديثاً.');
        }
        audioContext = new AudioContextClass();
        await audioContext.resume();
        const audioDestination = audioContext.createMediaStreamDestination();
        for (const track of audioDestination.stream.getAudioTracks()) {
          stream.addTrack(track);
        }
        for (let i = 0; i < usableScenes.length; i++) {
          const audioFile = scenesWithAudio[i];
          if (!audioFile) continue;
          const arrayBuffer = await audioFile.arrayBuffer();
          usableScenes[i].audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
        }
        for (const track of timelineTracks) {
          const arrayBuffer = await track.file.arrayBuffer();
          track.__exportBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
        }
        stream.__audioDestination = audioDestination;
      }

      const mime = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
      ].find(type =>
        MediaRecorder.isTypeSupported(type)
      );

      if (!mime) {
        throw new Error(
          'صيغة WebM غير مدعومة في هذا المتصفح.'
        );
      }

      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 5000000
      });

      const chunks = [];

      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };

      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve;

        recorder.onerror = () =>
          reject(new Error('تعذر تسجيل الفيديو.'));
      });

      const fallbackDuration = Math.max(2, Math.min(20, Number($('sceneDuration')?.value) || 5)) * 1000;
      const maxAudioSceneDurationMs = 120000;
      const exportDurations = usableScenes.map((scene, index) => {
        const requested = Math.max(2, Math.min(20, Number(scene.durationSeconds) || fallbackDuration / 1000)) * 1000;
        const narrationDuration = scene.audioBuffer
          ? Math.ceil(scene.audioBuffer.duration * 1000) + 300
          : 0;
        if (narrationDuration > maxAudioSceneDurationMs) {
          throw new Error('التعليق الصوتي للمشهد ' + (index + 1) + ' أطول من دقيقتين. قصّ الملف أو قسمه على أكثر من مشهد حتى ما نضيعوش الصوت.');
        }
        return Math.max(requested, narrationDuration);
      });

      const videoDurationSeconds = exportDurations.reduce((sum, duration) => sum + duration / 1000, 0);
      const truncatedTimelineTracks = [];
      const audioStartAt = audioContext ? audioContext.currentTime + 0.12 : 0;
      // Schedule timeline music/effects at their configured offsets, with volume and fades.
      for (const track of timelineTracks) {
        if (!track.__exportBuffer || !audioContext || !stream.__audioDestination) continue;
        const offset = Math.max(0, Number(track.startTime) || 0);
        const trackEnd = offset + track.__exportBuffer.duration;
        if (offset >= videoDurationSeconds) {
          truncatedTimelineTracks.push(track.file.name);
          continue;
        }
        if (trackEnd > videoDurationSeconds) truncatedTimelineTracks.push(track.file.name);
        const available = Math.min(track.__exportBuffer.duration, videoDurationSeconds - offset);
        if (available <= 0) continue;
        const source = audioContext.createBufferSource();
        const gain = audioContext.createGain();
        const volume = Math.max(0, Math.min(2, Number(track.volume) || 0));
        const fadeIn = Math.min(available, Math.max(0, Number(track.fadeIn) || 0));
        const fadeOut = Math.min(available, Math.max(0, Number(track.fadeOut) || 0));
        const scheduledStart = audioStartAt + offset;
        const scheduledEnd = scheduledStart + available;
        source.buffer = track.__exportBuffer;
        source.connect(gain);
        gain.connect(stream.__audioDestination);
        gain.gain.setValueAtTime(fadeIn > 0 ? 0 : volume, scheduledStart);
        if (fadeIn > 0) gain.gain.linearRampToValueAtTime(volume, scheduledStart + fadeIn);
        if (fadeOut > 0) {
          const fadeOutStart = Math.max(scheduledStart + fadeIn, scheduledEnd - fadeOut);
          gain.gain.setValueAtTime(volume, fadeOutStart);
          gain.gain.linearRampToValueAtTime(0, scheduledEnd);
        }
        source.start(scheduledStart, 0, available);
      }

      // Validate all narration durations before starting the recorder.
      recorder.start(500);

      for (let i = 0; i < usableScenes.length; i++) {
        const scene = usableScenes[i];
        const duration = exportDurations[i];
        if (scene.audioBuffer && audioContext && stream.__audioDestination) {
          const source = audioContext.createBufferSource();
          source.buffer = scene.audioBuffer;
          source.connect(stream.__audioDestination);
          // Let the complete narration play naturally; never stop it at the
          // manually selected scene duration. The scene duration is extended above.
          source.start();
        }
        if (scene.audioBuffer && duration > Math.max(2, Math.min(20, Number(scene.durationSeconds) || fallbackDuration / 1000)) * 1000) {
          say('تم تمديد المشهد ' + (i + 1) + ' تلقائياً حتى يكمل التعليق الصوتي.');
        }
        const start = performance.now();

        while (performance.now() - start < duration) {
          const time = Math.min(
            1,
            (performance.now() - start) / duration
          );

          drawScene(
            ctx,
            canvas,
            usableScenes[i],
            time,
            i,
            usableScenes.length
          );

          say(
            `جاري تركيب المشهد ${i + 1} ` +
            `من ${usableScenes.length}...`
          );

          await wait(33);
        }
      }

      recorder.stop();
      await stopped;

      const blob = new Blob(chunks, {
        type: mime
      });

      if (!blob.size) {
        throw new Error('الفيديو الناتج فارغ.');
      }

      if (outputUrl) {
        URL.revokeObjectURL(outputUrl);
      }

      outputUrl = URL.createObjectURL(blob);

      if (download) {
        download.href = outputUrl;
        download.download = 'AI-TEXT-TO-VIDEO.webm';
        download.hidden = false;
      }

      window.dispatchEvent(
        new CustomEvent('aivsp:video-ready', {
          detail: {
            blob,
            name: 'AI-TEXT-TO-VIDEO.webm'
          }
        })
      );

      const hasSceneAudio = usableScenes.some(scene => scene.audioFile);
      const hasTimelineAudio = timelineTracks.length > 0;
      const truncationNotice = truncatedTimelineTracks.length
        ? ' تنبيه: تقطع جزء من ' + truncatedTimelineTracks.length + ' مسار/مسارات صوتية لأنها تتجاوز مدة الفيديو (' + truncatedTimelineTracks.slice(0, 3).join('، ') + (truncatedTimelineTracks.length > 3 ? '...' : '') + '). زِد مدة المشاهد أو قصّ المسارات إذا بغيتيها كاملة.'
        : '';
      setProgress(100, (hasSceneAudio || hasTimelineAudio
        ? 'اكتمل الفيديو بالصوت: التعليق الصوتي ومسارات Timeline حسب توقيتها ومستوى الصوت والتلاشي. حمل الفيديو من الرابط.'
        : 'اكتمل الفيديو بدون صوت مدمج. أرفق تعليقاً بالمشاهد أو أضف مساراً صوتياً في Timeline قبل التصدير. حمل الفيديو من الرابط.') + truncationNotice);

    } catch (error) {
      console.error(error);
      setProgress(0, 'خطأ أثناء التصدير: ' + error.message);

      if (recorder?.state === 'recording') {
        recorder.stop();
      }

    } finally {
      stream?.getTracks().forEach(track => track.stop());
      if (audioContext && audioContext.state !== 'closed') {
        try { await audioContext.close(); } catch {}
      }

      busy = false;
      generate.disabled = false;
      updateExportButton();
    }
  });

  // -------------------------------------------------------
  // 9. CLEANUP
  // -------------------------------------------------------

  window.addEventListener('beforeunload', () => {
    scenes.forEach(scene => {
      if (scene.imageUrl) {
        URL.revokeObjectURL(scene.imageUrl);
      }
    });

    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
    }
  });

  exportBtn.disabled = true;

})();
