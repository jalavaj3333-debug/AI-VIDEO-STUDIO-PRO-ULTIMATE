
document.addEventListener("DOMContentLoaded", () => {

    const sidebar = document.querySelector(".sidebar");
    const menuToggle = document.getElementById("menuToggle");

    const mediaInput = document.getElementById("mediaInput");
    const previewScreen = document.getElementById("previewScreen");
    const fileList = document.getElementById("fileList");
    const mediaInfo = document.getElementById("mediaInfo");
    const playBtn = document.getElementById("playBtn");

    const inspectorFileName = document.getElementById("inspectorFileName");
    const inspectorFileType = document.getElementById("inspectorFileType");
    const inspectorClipCount = document.getElementById("inspectorClipCount");
    const inspectorTotalDuration = document.getElementById("inspectorTotalDuration");

    function updateInspector(fileName, fileType) {
        if (inspectorFileName && fileName) inspectorFileName.textContent = fileName;
        if (inspectorFileType && fileType) inspectorFileType.textContent = fileType;
    }

    const timelineTracks = document.getElementById("timelineTracks");
    const clipCounter = document.getElementById("clipCounter");
    const totalDuration = document.getElementById("totalDuration");

    let clips = [];
    let selectedId = null;
    let previewURL = null;
    let previewVideo = null;

    // =====================================
    // GLOBAL TIMELINE ACCESS
    // =====================================

    window.getStudioClips = function () {
        return clips.map(clip => ({
            id: clip.id,
            file: clip.file,
            url: clip.url,
            duration: clip.duration
        }));
    };

    // =====================================
    // MOBILE MENU
    // =====================================

    menuToggle?.addEventListener("click", () => {
        sidebar?.classList.toggle("open");
    });

    document.querySelectorAll(".menu-item").forEach(link => {
        link.addEventListener("click", () => {

            document.querySelectorAll(".menu-item").forEach(item =>
                item.classList.remove("active")
            );

            link.classList.add("active");
            sidebar?.classList.remove("open");

        });
    });

    // =====================================
    // FILE UPLOAD
    // =====================================

    mediaInput?.addEventListener("change", event => {

        addFiles(Array.from(event.target.files || []));
        mediaInput.value = "";

    });

    // Import finished videos from external creation tools into the main timeline.
    const externalVideoInput = document.getElementById("externalVideoInput");
    const externalImportStatus = document.getElementById("externalImportStatus");

    function readImportedVideoDuration(file) {
        return new Promise(resolve => {
            const video = document.createElement("video");
            const url = URL.createObjectURL(file);
            let settled = false;

            const finish = duration => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                video.removeAttribute("src");
                video.load();
                URL.revokeObjectURL(url);
                resolve(Number.isFinite(duration) && duration > 0 ? duration : 0);
            };

            const timeout = setTimeout(() => finish(0), 15000);
            video.preload = "metadata";
            video.addEventListener("loadedmetadata", () => finish(video.duration), { once: true });
            video.addEventListener("error", () => finish(0), { once: true });
            video.src = url;
        });
    }

    externalVideoInput?.addEventListener("change", async event => {
        const selectedFiles = Array.from(event.target.files || []);
        const supportedExtensions = /\.(mp4|webm|mov)$/i;
        const supportedMimeTypes = ["video/mp4", "video/webm", "video/quicktime"];

        const videoFiles = selectedFiles
            .filter(file => supportedMimeTypes.includes(file.type) || supportedExtensions.test(file.name))
            .map(file => {
                if (file.type.startsWith("video/")) return file;
                const extension = file.name.split(".").pop().toLowerCase();
                const mime = extension === "webm" ? "video/webm"
                    : extension === "mov" ? "video/quicktime" : "video/mp4";
                return new File([file], file.name, { type: mime, lastModified: file.lastModified });
            });

        if (!videoFiles.length) {
            if (externalImportStatus) externalImportStatus.textContent = "ما تلقى حتى فيديو صالح. اختار MP4 أو WebM أو MOV.";
            event.target.value = "";
            return;
        }

        if (externalImportStatus) externalImportStatus.textContent = "كنقرا معلومات الفيديوهات قبل تجهيز المونتاج...";
        const durations = await Promise.all(videoFiles.map(readImportedVideoDuration));
        const imported = window.addStudioFiles(videoFiles, durations);

        if (imported.length) {
            const montageButton = document.getElementById("smartAutoMontage");
            const montageSection = document.getElementById("smart-montage");

            if (durations.every(duration => duration > 0) && montageButton && !montageButton.disabled) {
                if (externalImportStatus) externalImportStatus.textContent = "تم استيراد " + imported.length + " فيديو. بدأ المونتاج التلقائي؛ خليك فصفحة التصدير حتى يسالي.";
                montageSection?.scrollIntoView({ behavior: "smooth", block: "center" });
                montageButton.click();
            } else {
                if (externalImportStatus) externalImportStatus.textContent = "تم استيراد " + imported.length + " فيديو إلى Timeline. راجع المقاطع واضغط على «ابدأ المونتاج التلقائي»؛ تعذر التحقق من مدة ملف واحد على الأقل.";
                document.getElementById("timelineTracks")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
        } else if (externalImportStatus) {
            externalImportStatus.textContent = "ما قدرناش نستورد الملفات المختارة.";
        }

        event.target.value = "";
    });;

    document.getElementById("addMoreClips")
        ?.addEventListener("click", () => mediaInput?.click());

    function addFiles(files) {

        const validFiles = files.filter(file =>
            file.type.startsWith("video/") ||
            file.type.startsWith("image/")
        );

        if (!validFiles.length) {
            alert("اختار صورة أو فيديو صالح.");
            return;
        }

        if (fileList) {
            fileList.innerHTML = "";
        }

        validFiles.forEach(file => {

            if (fileList) {

                const item = document.createElement("div");
                item.textContent = "✓ " + file.name;
                fileList.appendChild(item);

            }

            const clip = {
                id: crypto.randomUUID(),
                file: file,
                url: URL.createObjectURL(file),
                duration: file.type.startsWith("image/") ? 5 : 0,
                kind: file.type.startsWith("image/") ? "image" : "video"
            };

            clips.push(clip);

            if (clip.kind === "video") {
                readDuration(clip);
            }

        });

        if (clips.length && selectedId === null) {
            selectClip(clips[0].id);
        }

        renderTimeline();

    }

    // =====================================
    // IMPORT GENERATED CHARACTER VIDEOS
    // =====================================

    // Shared import API for locally generated media and automation tools.
    window.addStudioFiles = function (files, durations = []) {
        const before = clips.length;
        addFiles(Array.from(files || []));
        const added = clips.slice(before);

        added.forEach((clip, index) => {
            const duration = Number(durations[index]);
            if (Number.isFinite(duration) && duration > 0) {
                clip.duration = duration;
            }
        });

        if (added.length) {
            selectClip(added[added.length - 1].id);
        }

        return added.map(clip => ({
            id: clip.id,
            file: clip.file,
            url: clip.url,
            duration: clip.duration
        }));
    };

    // The character studio dispatches this event after a successful WebM export.
    window.addEventListener("aivsp:video-ready", event => {
        const detail = event.detail || {};
        const blob = detail.blob;

        if (!(blob instanceof Blob) || blob.size === 0) {
            console.warn("Character export event contained no usable video.");
            return;
        }

        const fileName = typeof detail.name === "string" && detail.name.trim()
            ? detail.name.trim()
            : "SMAILLY-CHARACTER-ANIMATION.webm";
        const file = new File([blob], fileName, {
            type: blob.type || "video/webm",
            lastModified: Date.now()
        });

        const imported = window.addStudioFiles([file]);
        if (imported.length) {
            openStudioSection("editor");
            sayCharacterImportReady(fileName);
        }
    });

    function sayCharacterImportReady(fileName) {
        console.info("Character animation imported into the main timeline:", fileName);
        if (mediaInfo) mediaInfo.textContent = "تمت إضافة حركة الشخصية إلى Timeline: " + fileName;
    }

    // =====================================
    // READ VIDEO DURATION
    // =====================================

    function readDuration(clip) {

        const video = document.createElement("video");

        video.preload = "metadata";
        video.src = clip.url;

        video.addEventListener("loadedmetadata", () => {

            clip.duration = Number.isFinite(video.duration)
                ? video.duration
                : 0;

            renderTimeline();

            video.removeAttribute("src");
            video.load();

        }, { once: true });

        video.addEventListener("error", () => {
            renderTimeline();
        }, { once: true });

    }

    // =====================================
    // IMAGE PREVIEW
    // =====================================

    function showImage(file) {

        stopPreview();

        previewURL = URL.createObjectURL(file);

        const img = document.createElement("img");

        img.src = previewURL;
        img.alt = "Image preview";

        previewScreen.innerHTML = "";
        previewScreen.appendChild(img);

        mediaInfo.textContent = file.name;
        playBtn.textContent = "▧ صورة";
        updateInspector(file.name, "صورة");

    }

    // =====================================
    // STOP PREVIEW
    // =====================================

    function stopPreview() {

        if (previewVideo) {

            previewVideo.pause();
            previewVideo.onended = null;
            previewVideo = null;

        }

        if (previewURL) {

            URL.revokeObjectURL(previewURL);
            previewURL = null;

        }

    }

    // =====================================
    // SELECT CLIP
    // =====================================

    function selectClip(id, autoplay = false) {

        const clip = clips.find(item => item.id === id);

        if (!clip) return;

        selectedId = id;

        stopPreview();

        previewScreen.innerHTML = "";

        if (clip.kind === "image" || clip.file.type.startsWith("image/")) {
            previewVideo = null;

            const img = document.createElement("img");
            img.src = clip.url;
            img.alt = clip.file.name;
            previewScreen.appendChild(img);

            mediaInfo.textContent = clip.file.name;
            playBtn.textContent = "▧ صورة · 5 ثوانٍ";
            updateInspector(clip.file.name, "صورة · " + formatTime(clip.duration));
        } else {
            previewVideo = document.createElement("video");

            previewVideo.src = clip.url;
            previewVideo.controls = true;
            previewVideo.preload = "metadata";
            previewVideo.playsInline = true;

            previewScreen.appendChild(previewVideo);

            mediaInfo.textContent = clip.file.name;
            playBtn.textContent = "▶ تشغيل";
            updateInspector(clip.file.name, "فيديو · " + formatTime(clip.duration));

            previewVideo.addEventListener("ended", playNextClip);

            if (autoplay) {
                previewVideo.play().catch(() => {
                    playBtn.textContent = "▶ تشغيل";
                });
            }
        }

        renderTimeline();

    }

    // =====================================
    // PLAY NEXT CLIP
    // =====================================

    function playNextClip() {

        const index = clips.findIndex(item => item.id === selectedId);

        if (index >= 0 && index < clips.length - 1) {

            selectClip(clips[index + 1].id, true);

        } else {

            playBtn.textContent = "▶ تشغيل";

        }

    }

    // =====================================
    // PLAY / PAUSE
    // =====================================

    playBtn?.addEventListener("click", () => {

        if (!previewVideo) {

            alert("اختار فيديو من Timeline أولاً.");
            return;

        }

        if (previewVideo.paused) {

            previewVideo.play().then(() => {

                playBtn.textContent = "❚❚ إيقاف";

            }).catch(() => {

                alert("تعذر تشغيل الفيديو.");

            });

        } else {

            previewVideo.pause();
            playBtn.textContent = "▶ تشغيل";

        }

    });

    // =====================================
    // TIMELINE RENDER
    // =====================================

    function renderTimeline() {

        if (!timelineTracks) return;

        timelineTracks.innerHTML = "";

        if (!clips.length) {

            timelineTracks.innerHTML =
                '<p class="timeline-empty">أضف فيديوهات لبدء المونتاج.</p>';

        }

        clips.forEach((clip, index) => {

            const item = document.createElement("div");

            item.className = "clip-item" +
                (clip.id === selectedId ? " selected" : "");

            const number = document.createElement("span");

            number.className = "clip-number";
            number.textContent = index + 1;

            const details = document.createElement("div");

            details.className = "clip-details";

            const name = document.createElement("strong");

            name.textContent = clip.file.name;

            const duration = document.createElement("small");

            duration.textContent =
                ((clip.kind === "image" || clip.file.type.startsWith("image/")) ? "مدة الصورة: " : "مدة الفيديو: ") + formatTime(clip.duration);

            details.append(name, duration);

            const actions = document.createElement("div");

            actions.className = "clip-actions";

            actions.append(
                makeButton("معاينة", "select", clip.id),
                makeButton("↑", "up", clip.id),
                makeButton("↓", "down", clip.id),
                makeButton("حذف", "delete", clip.id)
            );

            item.append(number, details, actions);

            item.addEventListener("click", event => {

                if (!event.target.closest("button")) {
                    selectClip(clip.id);
                }

            });

            timelineTracks.appendChild(item);

        });

        if (clipCounter) {
            clipCounter.textContent = clips.length + " مقطع";
        }

        if (inspectorClipCount) inspectorClipCount.textContent = String(clips.length);

        const total = clips.reduce(
            (sum, clip) => sum + clip.duration, 0
        );

        if (inspectorTotalDuration) inspectorTotalDuration.textContent = formatTime(total);

        if (totalDuration) {
            totalDuration.textContent = formatTime(total);
        }

    }

    // =====================================
    // CREATE BUTTON
    // =====================================

    function makeButton(label, action, id) {

        const button = document.createElement("button");

        button.textContent = label;
        button.type = "button";

        button.addEventListener("click", event => {

            event.stopPropagation();

            if (action === "select") {
                selectClip(id);
            }

            if (action === "up") {
                moveClip(id, -1);
            }

            if (action === "down") {
                moveClip(id, 1);
            }

            if (action === "delete") {
                deleteClip(id);
            }

        });

        return button;

    }

    // =====================================
    // MOVE CLIP
    // =====================================

    function moveClip(id, direction) {

        const index = clips.findIndex(item => item.id === id);
        const newIndex = index + direction;

        if (index < 0 || newIndex < 0 || newIndex >= clips.length) {
            return;
        }

        [clips[index], clips[newIndex]] =
            [clips[newIndex], clips[index]];

        renderTimeline();

    }

    // =====================================
    // DELETE CLIP
    // =====================================

    function deleteClip(id) {

        const index = clips.findIndex(item => item.id === id);

        if (index < 0) return;

        URL.revokeObjectURL(clips[index].url);

        const wasSelected = selectedId === id;

        clips.splice(index, 1);

        if (wasSelected) {

            stopPreview();
            selectedId = null;

            if (clips.length) {

                selectClip(
                    clips[Math.min(index, clips.length - 1)].id
                );

            } else {

                previewScreen.innerHTML =
                    '<span class="play-icon">▶</span><p>معاينة الفيديو</p>';

                mediaInfo.textContent = "لا يوجد ملف محدد";
                playBtn.textContent = "▶ تشغيل";

            }

        }

        renderTimeline();

    }

    // =====================================
    // CLEAR TIMELINE
    // =====================================

    document.getElementById("clearTimeline")
        ?.addEventListener("click", () => {

            if (!clips.length) return;

            if (!confirm("واش متأكد بغيتي تحذف جميع المقاطع؟")) {
                return;
            }

            stopPreview();

            clips.forEach(clip => URL.revokeObjectURL(clip.url));

            clips = [];
            selectedId = null;

            if (fileList) fileList.innerHTML = "";

            previewScreen.innerHTML =
                '<span class="play-icon">▶</span><p>معاينة الفيديو</p>';

            mediaInfo.textContent = "لا يوجد ملف محدد";
            playBtn.textContent = "▶ تشغيل";

            renderTimeline();

        });

    // =====================================
    // FORMAT TIME
    // =====================================

    function formatTime(seconds) {

        if (!Number.isFinite(seconds)) return "00:00";

        const minutes = Math.floor(seconds / 60);
        const remaining = Math.floor(seconds % 60);

        return String(minutes).padStart(2, "0") +
            ":" +
            String(remaining).padStart(2, "0");

    }

    // =====================================
    // DRAG AND DROP
    // =====================================

    const uploadArea = document.getElementById("uploadArea");

    uploadArea?.addEventListener("dragover", event => {

        event.preventDefault();
        uploadArea.style.borderColor = "#f4d58a";

    });

    uploadArea?.addEventListener("dragleave", () => {

        uploadArea.style.borderColor = "";

    });

    uploadArea?.addEventListener("drop", event => {

        event.preventDefault();
        uploadArea.style.borderColor = "";

        addFiles(Array.from(event.dataTransfer.files || []));

    });

   
    // =====================================
    // TOOL BUTTONS - CONNECT REAL SECTIONS
    // =====================================

    const toolSections = {
        text: "text-to-video",
        image: "image-to-video",
        editor: "editor",
        audio: "audio",
        montage: "smart-montage"
    };

    function openStudioSection(sectionId) {
        // Nested tools such as Smart Montage stay inside the main editor view.
        const requested = document.getElementById(sectionId);
        const section = requested?.closest("main .section") || requested;

        if (!section || !section.matches("main .section")) {
            console.error("Studio panel not found:", sectionId);
            return;
        }

        document.querySelectorAll("main.main-content>section.section").forEach(panel => {
            const active = panel === section;
            panel.classList.toggle("studio-panel-active", active);
            panel.setAttribute("aria-hidden", String(!active));
        });

        document.querySelectorAll(".menu-item").forEach(item => {
            const href = item.getAttribute("href");
            const targetId = href?.startsWith("#") ? href.slice(1) : "";
            const target = document.getElementById(targetId);
            const targetPanel = target?.closest("main .section") || target;
            item.classList.toggle("active", targetPanel === section);
        });

        document.querySelector(".sidebar")?.classList.remove("open");
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    document.querySelectorAll(".tool-btn[data-tool]").forEach(button => {
        button.addEventListener("click", event => {
            event.preventDefault();

            const tool = button.dataset.tool;
            const sectionId = toolSections[tool];

            if (!sectionId) {
                console.warn("Tool not connected yet:", tool);
                alert("هاد الأداة مازال ما مربوطةش بقسم فالموقع.");
                return;
            }

            openStudioSection(sectionId);
        });
    });

    // =====================================
    // CONNECT MENU LINKS TO SECTIONS
    // =====================================

    document.querySelectorAll("a[href^='#']").forEach(link => {
        link.addEventListener("click", event => {
            const sectionId = link.getAttribute("href").substring(1);

            if (document.getElementById(sectionId)) {
                event.preventDefault();
                openStudioSection(sectionId);
            }
        });
    });

    console.log("STUDIO TOOLS NAVIGATION CONNECTED!");

    // =====================================
    // INITIALIZE
    // =====================================

    openStudioSection("editor");
    renderTimeline();

    console.log("AI VIDEO STUDIO PRO EDITOR READY!");
    console.log("AUTO MONTAGE CONNECTION READY!");

});
