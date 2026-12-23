# Technical Audit and Development Plan

## Safety boundary

- The protected production baseline is the `main` branch.
- All implementation work for this effort is performed on `ai-video-studio-pro-ultimate-dev`.
- Do not merge, deploy GitHub Pages, deploy Cloudflare Workers, or modify production data without explicit user approval.
- Do not run D1 migrations or destructive database operations as part of the initial audit.
- Never commit API tokens, OAuth secrets, cookies, or other credentials.

## Confirmed repository structure

The current application is a static Arabic RTL web application with a modular JavaScript frontend. Existing modules include:

- Workspace and timeline: `index.html`, `script.js`, `timeline-audio.js`
- Audio and voice: `audio-editor.js`, `extract-audio.js`, `voice-profile.js`, `voice-phrase-bank.js`
- Editing and montage: `ffmpeg-editor.js`, `merge-editor.js`, `auto-montage.js`
- Media workflows: `text-to-video.js`, `image-to-video.js`
- AI prompt and tools: `prompt-builder.js`, `ai-tools-hub.js`
- Cloud automation client: `automation-connector.js`
- Cloud Worker: `cloudflare-worker-automation/src/index.js`
- Worker configuration: `cloudflare-worker-automation/wrangler.toml`

## Confirmed behavior and limitations

- The frontend includes browser-based media import, preview, clip ordering, and timeline behavior.
- FFmpeg-related editing and merging modules are present. Browser FFmpeg can be resource-intensive, especially on low-memory devices.
- Text-to-video currently assembles scenes from text and optional user-provided images; it is not equivalent to generative text-to-video.
- Image-to-video currently animates still images with camera movement effects; it is not equivalent to AI-generated motion.
- The automation Worker exposes health, GitHub authentication, task listing/creation, media retrieval, and scheduled task processing.
- The Worker currently accepts `connection_test`, `test`, and `video_plan` task types.
- Video-plan generation creates a production plan. The Worker explicitly reports that external media generation and publishing providers are not connected.
- Existing D1 and KV bindings are configured in Wrangler. No database schema change is required for the initial frontend integration work.

## Implementation sequence

1. Establish and preserve the isolated development branch.
2. Verify current frontend-to-Worker connectivity and inspect existing task results.
3. Map existing UI sections to their JavaScript modules and document integration boundaries.
4. Build a unified production workflow that connects script, scene plan, imported/generated media, timeline, voice, subtitles, and export without claiming unavailable AI generation.
5. Improve short-form presets and metadata preparation for YouTube Shorts, Instagram Reels, TikTok, and Facebook.
6. Add channel analytics only through supported user-authorized integrations; do not store OAuth tokens in frontend code.
7. Run syntax checks and existing Worker tests; add regression tests for new behavior.
8. Prepare a reviewable pull request. Merge and deployment remain blocked until explicit user approval.

## Free-first design

Prefer browser-native APIs and open-source tools already in the repository. Treat external generative video services, hosted speech services, and publishing APIs as optional integrations that may require accounts, quotas, or credentials. Clearly label those dependencies in the UI.
