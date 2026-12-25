import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function makeDb(task, capture) {
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              assert.match(sql, /SELECT id, task_type, title, payload, attempts/);
              return { results: [task] };
            },
            async run() {
              if (/SET status = 'processing'/.test(sql)) return { meta: { changes: 1 } };
              if (/SET status = 'completed'/.test(sql)) {
                capture.result = JSON.parse(values[0]);
                return { meta: { changes: 1 } };
              }
              if (/SET status = 'failed'/.test(sql)) {
                capture.error = values[0];
                return { meta: { changes: 1 } };
              }
              throw new Error("Unexpected database statement");
            }
          };
        }
      };
    }
  };
}

async function runScheduledTask({ payload, modelResponse }) {
  const capture = { result: null, error: null, prompts: [], stored: [] };
  const task = {
    id: "task-test-001",
    task_type: "video_plan",
    title: payload.idea,
    payload: JSON.stringify(payload),
    attempts: 0
  };
  const env = {
    DB: makeDb(task, capture),
    MEDIA_KV: {
      async put(key, value) { capture.stored.push({ key, value }); }
    },
    AI: {
      async run(model, input) {
        if (model === "@cf/zai-org/glm-4.7-flash") {
          capture.prompts.push(input.messages[1].content);
          return { response: modelResponse };
        }
        if (model === "@cf/black-forest-labs/flux-1-schnell") {
          return { image: "aGVsbG8=" };
        }
        throw new Error("Unexpected model: " + model);
      }
    }
  };

  const pending = [];
  await worker.scheduled({}, env, { waitUntil(promise) { pending.push(promise); } });
  await Promise.all(pending);
  return capture;
}

test("video_plan generates a topic-specific script and duration-based storyboard", async () => {
  const generated = {
    title: "How Bees Help Our Planet",
    scenes: [
      { narration: "Bees pollinate many flowering plants.", visual: "A bee visiting a bright flower.", on_screen_text: "POLLINATORS" },
      { narration: "This helps crops and wild ecosystems grow.", visual: "A thriving orchard with bees among blossoms.", on_screen_text: "HEALTHY ECOSYSTEMS" },
      { narration: "Protecting habitats helps pollinators thrive.", visual: "A diverse garden filled with native flowers.", on_screen_text: "PROTECT HABITATS" }
    ]
  };
  const capture = await runScheduledTask({
    payload: { idea: "Why bees are important for the planet", language: "English", duration_seconds: 30, scene_duration_seconds: 10 },
    modelResponse: JSON.stringify(generated)
  });

  assert.equal(capture.error, null);
  assert.equal(capture.result.idea, "Why bees are important for the planet");
  assert.equal(capture.result.generated_title, generated.title);
  assert.equal(capture.result.script.length, 3);
  assert.equal(capture.result.storyboard.length, 3);
  assert.equal(capture.result.voiceover_manifest.length, 3);
  assert.equal(capture.result.audio_ready, false);
  assert.equal(capture.result.audio_pipeline.status, "provider_not_connected");
  assert.equal(capture.result.audio_pipeline.enabled, false);
  assert.equal(capture.result.audio_pipeline.requires_user_approval, true);
  assert.equal(capture.result.audio_pipeline.output_format, "mp3");
  assert.deepEqual(capture.result.voiceover_manifest.map(item => item.audio_status), [
    "not_generated", "not_generated", "not_generated"
  ]);
  assert.equal(capture.result.voiceover_manifest[0].narration_text, generated.scenes[0].narration);
  assert.equal(capture.result.voiceover_manifest[0].language, "English");
  assert.deepEqual(capture.result.script.map(scene => scene.time), ["0-10s", "10-20s", "20-30s"]);
  assert.match(capture.prompts[0], /Why bees are important for the planet/);
  assert.match(capture.prompts[0], /30 seconds/);
  assert.equal(capture.result.generated_images, 3);
  assert.equal(capture.result.render_manifest.status, "prepared_not_rendered");
  assert.equal(capture.result.render_manifest.target.container, "mp4");
  assert.equal(capture.result.render_manifest.target.fps, 30);
  assert.equal(capture.result.render_manifest.scenes.length, 3);
  assert.deepEqual(capture.result.render_manifest.scenes.map(scene => [scene.start_seconds, scene.end_seconds]), [[0, 10], [10, 20], [20, 30]]);
  assert.equal(capture.result.render_manifest.scenes[0].visual_status, "completed");
  assert.equal(capture.result.render_manifest.scenes[0].audio_status, "not_generated");
  assert.equal(capture.result.render_manifest.export_status, "waiting_for_render_engine");
  assert.equal(capture.result.render_manifest.readiness.ready_to_render, false);
  assert.equal(capture.result.render_manifest.readiness.audio_complete, false);
  assert.equal(capture.result.render_manifest.readiness.render_engine_connected, false);
  assert.equal(capture.result.render_manifest.scenes[0].subtitle_text, generated.scenes[0].narration);
  assert.equal(capture.result.render_manifest.scenes[0].on_screen_text, "POLLINATORS");
  assert.equal(capture.result.render_manifest.scenes[1].transition_in, "cut");
  assert.equal(capture.stored.length, 3);
});

test("video_plan fails clearly when Workers AI returns malformed JSON", async () => {
  const capture = await runScheduledTask({
    payload: { idea: "The history of bicycles", duration_seconds: 20 },
    modelResponse: "This response is not JSON."
  });

  assert.equal(capture.result, null);
  assert.match(capture.error, /valid JSON/);
});

test("video_plan accepts JSON wrapped in a Markdown code fence", async () => {
  const generated = {
    title: "A Short History of Bicycles",
    scenes: [
      { narration: "Early bicycles changed personal transport.", visual: "A vintage early bicycle on a quiet street." }
    ]
  };
  const capture = await runScheduledTask({
    payload: { idea: "The history of bicycles", duration_seconds: 10, scene_duration_seconds: 10 },
    modelResponse: "```json\\n" + JSON.stringify(generated) + "\\n```"
  });

  assert.equal(capture.error, null);
  assert.equal(capture.result.generated_title, generated.title);
  assert.equal(capture.result.script[0].time, "0-10s");
});

test("video_plan keeps generated shots at the requested clip duration", async () => {
  const generated = {
    title: "A Moroccan Night Story",
    scenes: [
      { narration: "The street is quiet.", visual: "A cinematic Moroccan street at night." },
      { narration: "A door opens slowly.", visual: "A wooden door opening into a dim hallway." },
      { narration: "Someone steps outside.", visual: "A person steps into the street." }
    ]
  };
  const capture = await runScheduledTask({
    payload: {
      idea: "A short Moroccan mystery",
      language: "Moroccan Darija (الدارجة المغربية)",
      duration_seconds: 20,
      scene_duration_seconds: 8
    },
    modelResponse: JSON.stringify(generated)
  });

  assert.equal(capture.error, null);
  assert.deepEqual(capture.result.script.map(scene => scene.time), ["0-8s", "8-16s", "16-20s"]);
  assert.deepEqual(
    capture.result.render_manifest.scenes.map(scene => [scene.start_seconds, scene.end_seconds]),
    [[0, 8], [8, 16], [16, 20]]
  );
});

test("video_plan rejects durations that exceed the supported storyboard scene limit", async () => {
  const capture = await runScheduledTask({
    payload: {
      idea: "A long documentary",
      language: "Moroccan Darija (الدارجة المغربية)",
      duration_seconds: 120,
      scene_duration_seconds: 8
    },
    modelResponse: JSON.stringify({ title: "Should not be used", scenes: [] })
  });

  assert.equal(capture.result, null);
  assert.match(capture.error, /supports up to 12 scenes/);
  assert.match(capture.error, /maximum total duration is 96s/);
});
