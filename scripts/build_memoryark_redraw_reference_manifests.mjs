#!/usr/bin/env node
import fs from "fs";
import path from "path";

const batchRoot = "outputs/memoryark-redraw-batch-20260630";
const scriptRoots = [
  "outputs/memory-ark-phase01-static-v1",
  "outputs/memory-ark-phase02-static-v1",
];

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (p.endsWith("hyperframes-final-v5-titlecard/script_v5.tsv")) out.push(p);
  }
  return out;
}

function readTsv(file) {
  const [head, ...rows] = fs.readFileSync(file, "utf8").trim().split(/\r?\n/);
  const keys = head.split("\t");
  return rows.map((row) => Object.fromEntries(row.split("\t").map((v, i) => [keys[i], v || ""])));
}

function uniq(xs) {
  return [...new Set(xs.filter(Boolean))];
}

function titleFromSlug(slug) {
  return slug.replace(/^memoryark-/, "").replaceAll("-", " ");
}

function promptText(rows, max = 10) {
  return rows.slice(0, max).map((r) => r.narration).filter(Boolean).join(" ");
}

function scenePrompt(group) {
  return `Redraw the provided source image as one single continuous full-bleed 9:16 vertical MemoryArk still. Preserve the source image's basic composition, subject count, and main subject type; if the source image has no person, do not add any person. Story beat: ${promptText(group.rows, 8)} No readable text, no subtitles, no labels, no logos, no watermark, no black bands, no borders, no padding, no collage, no split-screen, no stacked panels, no duplicate main character, no distorted anatomy.`;
}

function redrawWorkflow() {
  return {
    version: "source_locked_v2",
    before_i2v_gate: "redraw stills must be reviewed against direct source, character/style inputs, and output before I2V",
    generated_scene_policy: "source image is the only direct image-edit input unless a manifest is hand-curated",
    story_reference_assets: "review_only; do not treat as direct scene inputs unless listed in scene task references",
    no_person_rule: "if the source image has no person, the redraw prompt must not add people",
    style_rule: "style references are style-only and must not be copied as layout, collage, labels, or panels",
  };
}

function scenePolicy(group) {
  return {
    mode: "source_locked",
    direct_inputs: ["source_image"],
    source_image: group.image,
    uses_story_reference_assets: false,
    character_source: "source_image_or_prompt_only",
    audit_before_i2v: true,
  };
}

function referenceTasks(title, sourceImages) {
  return [
    {
      id: "style_board_v1",
      output: "references/redraw_v1_style_board.jpg",
      prompt: `Create a people-free visual style board for this MemoryArk life-story short film: ${title}. Use warm cinematic painterly realism, coherent color palette, Taiwanese memory documentary tone when relevant, natural light, no readable text, no logos, no watermark, no labels, no collage.`,
      references: sourceImages,
      review_only: true,
      direct_scene_input: false,
      usage_note: "Review/audit only for generated source-locked redraw scenes; do not pass to xAI image edit unless a scene task explicitly lists it.",
    },
    {
      id: "main_reference_v1",
      output: "references/redraw_v1_main_reference.jpg",
      prompt: `Create one single full-frame main subject reference for this MemoryArk story: ${title}. Base it on the provided storybook image and narration. Do not create a reference sheet, multiple views, collage, labels, text, logos, or watermark.`,
      references: sourceImages.slice(0, 1),
      review_only: true,
      direct_scene_input: false,
      usage_note: "Review/audit only for generated source-locked redraw scenes; character continuity comes from the direct source image unless a hand-curated scene task explicitly lists character_references.",
    },
  ];
}

function sceneTasks(rows) {
  return imageGroups(rows).map((group, i) => ({
    id: `scene_${String(i + 1).padStart(3, "0")}`,
    output: `stills_redraw_v1/scene_${String(i + 1).padStart(3, "0")}.jpg`,
    prompt: scenePrompt(group),
    references: [group.image],
    redraw_policy: scenePolicy(group),
  }));
}

function imageGroups(rows) {
  const groups = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last.image === row.image) {
      last.rows.push(row);
    } else {
      groups.push({ image: row.image, rows: [row] });
    }
  }
  return groups;
}

const regroupGenerated = process.argv.includes("--regroup-generated");

fs.mkdirSync(batchRoot, { recursive: true });

const manifests = [];
for (const root of scriptRoots) {
  for (const script of walk(root).sort()) {
    const slug = script.split(path.sep).at(-3);
    const outputDir = path.join(batchRoot, slug);
    const manifestPath = path.join(outputDir, "scene_asset_manifest_redraw_v1.json");
    if (fs.existsSync(manifestPath)) {
      if (regroupGenerated) {
        const existing = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const generated = (existing.reference_tasks || []).some((task) => task.id === "main_reference_v1");
        if (generated) {
          const rows = readTsv(script);
          const sourceImages = uniq(rows.map((r) => r.image)).slice(0, 3);
          existing.redraw_workflow = redrawWorkflow();
          existing.reference_tasks = referenceTasks(titleFromSlug(slug), sourceImages);
          existing.scene_tasks = sceneTasks(rows);
          fs.writeFileSync(manifestPath, `${JSON.stringify(existing, null, 2)}\n`);
          manifests.push({ slug, status: "regrouped", manifest: manifestPath, scenes: existing.scene_tasks.length });
          continue;
        }
      }
      manifests.push({ slug, status: "exists", manifest: manifestPath });
      continue;
    }

    const rows = readTsv(script);
    const sourceImages = uniq(rows.map((r) => r.image)).slice(0, 3);
    const story = promptText(rows, 12);
    const title = titleFromSlug(slug);

    fs.mkdirSync(outputDir, { recursive: true });
    const manifest = {
      output_dir: outputDir,
      model: "grok-imagine-image-quality",
      aspect_ratio: "9:16",
      resolution: "1k",
      concurrency: 2,
      summary: "scene_asset_run_summary_redraw_v1.json",
      logs_dir: "scene_asset_logs_redraw_v1",
      story,
      redraw_workflow: redrawWorkflow(),
      reference_tasks: referenceTasks(title, sourceImages),
      scene_tasks: sceneTasks(rows),
    };

    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    manifests.push({ slug, status: "created", manifest: manifestPath });
  }
}

fs.writeFileSync(path.join(batchRoot, "reference_manifest_plan.json"), `${JSON.stringify(manifests, null, 2)}\n`);
console.log(JSON.stringify({
  batchRoot,
  total: manifests.length,
  created: manifests.filter((m) => m.status === "created").length,
  regrouped: manifests.filter((m) => m.status === "regrouped").length,
  existing: manifests.filter((m) => m.status === "exists").length,
}, null, 2));
