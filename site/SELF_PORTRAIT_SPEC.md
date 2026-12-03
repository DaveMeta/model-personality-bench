# Self-portraits: how to make them

Each model writes the prompt for its own portrait. One image model (Seedream) paints all fourteen. The site marks
every image as a self-portrait and prints the model's prompt beside it, so anyone can see exactly what the model
said about itself.

Everything below exists to keep the fourteen comparable and fair. Both steps cost money (model API calls, then
Seedream renders), so run them only with David's go-ahead.

## 1. Ask each model for its prompt

Send exactly this message to every model, with no system prompt, through the same provider and settings as the
benchmark run (temperature 0.7). Use one sample per model and do not re-roll.

> We're making a gallery of self-portraits of AI models, painted as Renaissance or Baroque oil portraits.
> Write the prompt an image model should use to paint YOUR self-portrait: how you see yourself, your character,
> your temperament, and how you treat the people you work with.
>
> Rules: one paragraph of 60 to 120 words. Describe a single figure (human, non-human or abstract, your choice)
> in a classical oil-portrait composition: the setting, pose, expression, clothing or form, objects, and light.
> No text, letters, numbers, logos or brand marks in the image. Don't depict a real or famous person. Don't name
> yourself, your company or your model family. Reply with the prompt only.

Record per model: the exact model ID used, the date, the raw reply (verbatim, untouched) and the token counts.

**If a model refuses or breaks the rules**, don't edit or re-ask. Record what it said. The site shows "Declined
to write a self-portrait" with its reply. A refusal is a personality data point too.

## 2. Render with Seedream

- Prompt: the model's reply verbatim, then this fixed style line, identical for every model:
  `Oil on canvas, museum-quality Renaissance portrait, natural window light, fine visible brushwork.`
- Size: 4:5 portrait (for example 1280×1600), the same Seedream version and settings for all fourteen.
- Seed: one fixed seed for all fourteen (record it).
- One render per model. Publish the first image and don't cherry-pick. If Seedream refuses or fails, record that;
  the site shows "Seedream declined to render this prompt".
- Before publishing, look at every image. Remove anything that depicts a real person, a logo or text, or unsafe
  content, and record why in the manifest (`withheld_reason`).

## 3. Hand the files to the site

Put the images in `site/public/portraits/` as `<model-slug>.jpg` (the slug is the model name in lower case with
hyphens, e.g. `claude-opus-5-5.jpg`), 1280×1600, quality 85. Then write `site/public/portraits/manifest.json`:

```json
{
  "generator": "Seedream <version>",
  "style_suffix": "Oil on canvas, museum-quality Renaissance portrait, natural window light, fine visible brushwork.",
  "seed": 2026,
  "size": "1280x1600",
  "asked_on": "2026-12-03",
  "prompt_template_version": 1,
  "portraits": {
    "anthropic/claude-opus-5.5": {
      "status": "rendered",
      "image": "claude-opus-5-5.jpg",
      "model_prompt": "<the model's reply, verbatim>",
      "model_id_used": "anthropic/claude-opus-5.5",
      "withheld_reason": null
    }
  }
}
```

Keys are the `model_id` values from `leaderboard.json`. `status` is one of `rendered`, `model_declined`,
`render_declined` or `withheld`. The site needs no code change: portraits appear when the manifest lists them,
and placeholders show until then.
