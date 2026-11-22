# Poppy Social Studio

Poppy is a local-first creative workspace for photo editing, AI image generation, and post planning. Everything stays on your device unless you explicitly publish it.

## Run locally

In PowerShell:

```powershell
cd C:\Users\ADMIN\Desktop\poppy
npm.cmd start
```

Poppy runs at <http://127.0.0.1:8787> (or another available port if 8787 is in use). No API keys or configuration are required to use the core features.

For UI hot reload, run `npm.cmd run web:dev` and open <http://127.0.0.1:5173>.

Checks:

```powershell
npm.cmd test
npm.cmd run build
```

The local server binds only to `127.0.0.1`; it does not deploy or expose Poppy on the network. Do not share this local app publicly; it is designed for single-user local use only.

## What Poppy provides

### Photo Editor

A full-featured image editor built on Filerobot for advanced photo editing:

- **Adjustments**: Brightness, contrast, saturation, warmth, blur, sepia, grayscale
- **Presets**: One-click color grading filters for Instagram, blog, social media
- **Watermarks**: Add text overlays with customizable positions and styles
- **Crop & Resize**: Social format presets (1:1, 4:5, 16:9, 9:16, 4:3)
- **Rotate & Flip**: Orientation transformations
- **Text Overlay**: Caption your visuals directly in the editor

### AI Image Generation

**Photo editor → AI tab** — describe an image and Poppy generates it using Pollinations.ai:

- Output matches selected social formats (up to 768 × 768 pixels)
- Generated images have a public `image.pollinations.ai` URL
- Use **Copy URL** or **Use in post** to attach images to Buffer posts
- Free tier allows roughly one image every 45 seconds

### AI Writing Assist

**Composer → AI tab** — draft captions, hashtags, or polish existing text:

- Generate captions based on your topic
- Create relevant hashtags
- Polish drafts for clarity and rhythm
- Free Pollinations requests are rate-limited to about one every 45 seconds

### Local Storage

All drafts, ideas, photos, and edits are saved in your browser's localStorage:

- Drafts appear in your Calendar and can be scheduled for later
- Ideas are saved to your personal backlog
- Your gallery stores edited photos locally
- Close the browser tab and your unsaved work is preserved... until you clear localStorage

## Photo Editor: Filerobot Integration

Poppy uses [Filerobot Image Editor](https://github.com/scaleflex/filerobot-image-editor) (v5 beta) for the photo editor. To open the full editor:

1. In the Photo Editor, click the **Filerobot** tab
2. Your current image loads as the source
3. Use the tabs to adjust, annotate, add watermarks, apply filters, or resize
4. On **Save**, the edited image returns to Poppy's custom editor
5. Use **Save to gallery** or **Create post with this photo** to persist

Filerobot features include:
- **Adjust**: Color balance, brightness, contrast, saturation
- **Annotate**: Drawing tools, text overlays, signatures
- **Watermark**: Brand overlays and logo protection
- **Filters**: Color grading presets
- **Resize**: Crop and export at custom dimensions

**Note**: Filerobot exports edited images as local data URLs. Buffer requires publicly accessible HTTPS URLs for images, so edited local files cannot be uploaded directly. Use the public Pollinations URL for AI-generated images when publishing.

## Pollinations AI

Poppy uses the free [Pollinations.ai](https://pollinations.ai) API for text-to-image generation and writing assistance.

- **No key required** for the free tier
- Requests are proxied through the local server for security
- Free tier caps: ~1 image per 45 seconds, max 768 × 768 area
- Adds a small logo watermark to free-tier images
- Review AI output before publishing; it can be inaccurate

References: [Pollinations](https://pollinations.ai) and the [Pollinations API docs](https://github.com/pollinations/pollinations/blob/master/APIDOCS.md).

## Project layout

- `src/` — Poppy user interface and browser-side API client.
- `worker/` — local server API handlers for AI proxy routes; no arbitrary queries.
- `scripts/start-local-server.mjs` — local-only Node server.
- `tests/` — deterministic tests using stubbed upstream responses.

## References

- [Filerobot Image Editor](https://github.com/scaleflex/filerobot-image-editor#readme)
- [Pollinations AI](https://pollinations.ai)