
/* ==========================================
   AI VIDEO STUDIO PRO
   PROMPT BUILDER PRO V2
========================================== */

(() => {
    "use strict";

    const $ = id => document.getElementById(id);

    const subject = $("promptSubject");
    const platform = $("promptPlatform");
    const scene = $("promptScene");
    const motion = $("promptMotion");
    const camera = $("promptCamera");
    const style = $("promptStyle");
    const ratio = $("promptRatio");

    const generateBtn = $("generatePrompt");
    const clearBtn = $("clearPrompt");
    const copyBtn = $("copyPrompt");
    const copyNegativeBtn = $("copyNegative");
    const openFlowBtn = $("openGoogleFlow");

    const output = $("generatedPrompt");
    const negativeOutput = $("negativePrompt");
    const scenesOutput = $("promptScenes");
    const status = $("promptStatus");
    const completedScenes = new Set();

    const negativePrompt =
        "low quality, blurry, pixelated, distorted face, " +
        "deformed body, extra fingers, missing fingers, " +
        "unnatural movement, flickering, jitter, bad anatomy, " +
        "duplicate objects, watermark, unwanted text, " +
        "oversaturated colors, poor lighting, unstable camera";

    const platforms = {
        tiktok: {
            name: "TikTok",
            ratio: "9:16",
            format: "vertical short-form video",
            pacing: "fast engaging pacing"
        },
        youtube: {
            name: "YouTube",
            ratio: "16:9",
            format: "horizontal cinematic video",
            pacing: "clear storytelling pacing"
        },
        instagram: {
            name: "Instagram Reels",
            ratio: "9:16",
            format: "vertical social media video",
            pacing: "dynamic visual storytelling"
        },
        facebook: {
            name: "Facebook",
            ratio: "9:16",
            format: "social media video",
            pacing: "engaging accessible pacing"
        }
    };

    function setStatus(message, type = "") {
        if (!status) return;
        status.textContent = message;
        status.dataset.state = type;
    }

    function splitScenes(text) {
        return text
            .split(/\n+|(?<=[.!؟?])\s+/)
            .map(part => part.trim())
            .filter(Boolean);
    }

    function buildPrompt(description, number, settings) {
        return [
            `Google Flow video prompt — Scene ${number}.`,
            `Visual action: ${description}.`,
            `Character bible: ${$("promptCharacterBible")?.value.trim() || "Use only the characters described in the story; keep their appearance identical in every scene"}.`,
            `Location and atmosphere: ${$("promptLocation")?.value.trim() || "Use the location and atmosphere implied by the story"}.`,
            `Unified narration language for the complete video: ${$("promptAudioLanguage")?.value || "Moroccan Darija (العربية المغربية)"}.`,
            "AUDIO CONTINUITY: generate this scene with no spoken dialogue, no generated narration and no lip-synced speech. Keep it silent so one consistent voiceover in the selected language can be added across the complete video during editing.",
            `Scene type: ${scene.value}.`,
            `Character and object motion: ${motion.value}; show clear, physically plausible movement throughout the shot.`,
            `Camera direction: ${camera.value}; one continuous, controlled camera move.`,
            `Visual style: ${style.value}.`,
            `Delivery platform: ${settings.name}.`,
            `Video format: ${settings.format}; aspect ratio ${settings.ratio}.`,
            `Story pacing: ${settings.pacing}.`,
            "CONTINUITY: preserve the exact same character identity, face, age, hairstyle, clothing, body proportions and key props across every scene; preserve the established location, time of day, color palette and lighting unless the story explicitly changes them.",
            "CINEMATOGRAPHY: one coherent shot, readable subject action, natural body mechanics, realistic physics, cinematic composition, detailed environment, motivated lighting, smooth temporal consistency.",
            "Avoid sudden character redesigns, extra people, jump cuts, flicker, morphing, duplicated limbs, subtitles, captions, logos and watermarks.",
            "Generate only the described visual scene; do not add spoken dialogue or on-screen text."
        ].join(" ");
    }

    async function copyText(text, message) {
        if (!text || !text.trim()) {
            setStatus("ما كاين حتى نص باش تنسخو.", "error");
            return;
        }

        try {
            await navigator.clipboard.writeText(text);
            setStatus(message, "success");
        } catch (error) {
            const temp = document.createElement("textarea");
            temp.value = text;
            temp.style.position = "fixed";
            temp.style.opacity = "0";

            document.body.appendChild(temp);
            temp.select();

            const copied = document.execCommand("copy");
            temp.remove();

            setStatus(
                copied ? message : "تعذر النسخ. حاول مرة أخرى.",
                copied ? "success" : "error"
            );
        }
    }

    function renderScenes(prompts) {
        if (!scenesOutput) return;

        scenesOutput.replaceChildren();

        const progressWrap = document.createElement("div");
        progressWrap.className = "flow-scene-progress";
        const progress = document.createElement("p");
        progress.className = "tool-status";
        progress.setAttribute("aria-live", "polite");
        const progressMeter = document.createElement("progress");
        progressMeter.max = prompts.length;
        progressMeter.value = 0;
        progressMeter.setAttribute("aria-label", "نسبة إتمام توليد المشاهد");
        const updateProgress = () => {
            const percent = Math.round((completedScenes.size / prompts.length) * 100);
            progress.textContent = "تقدم Google Flow: " + completedScenes.size + " من " + prompts.length + " مقطع (" + percent + "%).";
            progressMeter.value = completedScenes.size;
        };
        updateProgress();
        progressWrap.append(progress, progressMeter);
        scenesOutput.appendChild(progressWrap);

        prompts.forEach((prompt, index) => {
            const card = document.createElement("div");
            card.className = "scene-card";

            const heading = document.createElement("h3");
            heading.textContent = `🎬 المشهد ${index + 1}`;

            const description = document.createElement("p");
            description.textContent = prompt;

            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "📋 نسخ هذا المشهد";

            button.addEventListener("click", () => {
                copyText(prompt, "تم نسخ المشهد " + (index + 1) + ".");
            });

            const generatedButton = document.createElement("button");
            generatedButton.type = "button";
            generatedButton.className = "scene-generated-toggle";
            generatedButton.textContent = "□ باقي ما تولدش";
            generatedButton.setAttribute("aria-pressed", "false");
            generatedButton.addEventListener("click", () => {
                if (completedScenes.has(index)) {
                    completedScenes.delete(index);
                    generatedButton.textContent = "□ باقي ما تولدش";
                    generatedButton.setAttribute("aria-pressed", "false");
                } else {
                    completedScenes.add(index);
                    generatedButton.textContent = "✓ تم توليد المقطع";
                    generatedButton.setAttribute("aria-pressed", "true");
                }
                updateProgress();
                if (completedScenes.size === prompts.length) {
                    setStatus("مبروك! كملتي توليد جميع المقاطع. دابا استوردهم للـ Timeline.", "success");
                }
            });

            card.append(heading, description, button, generatedButton);
            scenesOutput.appendChild(card);
        });
    }

    function generatePrompts() {
        const story = subject?.value.trim();

        if (!story) {
            setStatus("كتب القصة أو وصف المشهد أولاً.", "error");
            subject?.focus();
            return;
        }

        const selectedPlatform = platform?.value || "tiktok";
        const settings = platforms[selectedPlatform] || platforms.tiktok;

        const descriptions = splitScenes(story);

        if (!descriptions.length) {
            setStatus("ما قدرناش نستخرجو المشاهد من النص.", "error");
            return;
        }

        const prompts = descriptions.map((description, index) =>
            buildPrompt(description, index + 1, settings)
        );

        completedScenes.clear();
        output.value = prompts
            .map((prompt, index) =>
                `========== SCENE ${index + 1} ==========\n${prompt}`
            )
            .join("\n\n");

        negativeOutput.value = negativePrompt;

        renderScenes(prompts);

        setStatus(
            `تم إنشاء ${prompts.length} مشهد بنجاح لمنصة ${settings.name}.`,
            "success"
        );
    }

    function clearBuilder() {
        if (subject) subject.value = "";
        if (output) output.value = "";
        if (negativeOutput) negativeOutput.value = "";
        if (scenesOutput) scenesOutput.replaceChildren();
        completedScenes.clear();

        setStatus("تم مسح جميع البيانات.");
        subject?.focus();
    }

    generateBtn?.addEventListener("click", generatePrompts);
    clearBtn?.addEventListener("click", clearBuilder);

    copyBtn?.addEventListener("click", () => {
        copyText(output?.value || "", "تم نسخ جميع Prompts بنجاح.");
    });

    openFlowBtn?.addEventListener("click", () => {
        window.open("https://labs.google/fx/tools/flow", "_blank", "noopener,noreferrer");
    });

    copyNegativeBtn?.addEventListener("click", () => {
        copyText(
            negativeOutput?.value || "",
            "تم نسخ Negative Prompt بنجاح."
        );
    });

})();
