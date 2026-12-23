# Heartline

Create a transparent "My Next Relationship" animation for a vertical reaction video.

Open [index.html](index.html) in your browser. The app uses vanilla HTML, CSS and JavaScript with local assets. It needs no installation, server or build step. Preview footage stays on your device. Reloading clears your edits.

## Create an overlay

1. In **Style**, choose **Vertical** for the [yellow track](https://www.tiktok.com/@onlyndne/video/7703649636245851399), **Zigzag** for the [red track](https://www.tiktok.com/@erennnnjuslim/video/7706433843355503924), or **Hearts** for the pink variation. Switching styles keeps your answers. **Load example fields and timing** replaces them with an editable example.
2. In **Fields**, type answers directly. Click a label to rename it or set random choices. Enter a comma-separated list or one inclusive whole-number range such as `18-65`, `150–200 cm`, `40–120 kg` or `0–100%`. Leave the choices blank to keep an answer fixed. **Randomize** can pick the current answer again. Each draw applies to both preview and export. Reorder up to 16 fields with the drag handles or focus a handle and press the up or down arrow. Hold a dragged field near the top or bottom of the visible list to scroll.
3. The preview starts with a checkerboard showing transparent areas. Under **Background**, choose your own photo or recording to rehearse the timing, or select **Transparent** to return to the checkerboard. Video previews are muted, cropped to 9:16 and freeze at the end of shorter clips.
4. In **Timing**, set **Travel time to first reveal**. The marker moves from an unlabeled circle to the first answer over 1.5 seconds by default. Set it to zero for an immediate reveal. Editing a reveal time shifts all following answers by the same amount. Changing the interval resets the spacing. The last answer stays visible for one regular interval plus **Extra time on last answer**. Use the circular arrow to replay from zero.
5. Choose **Export overlay** and keep the tab open while it renders. The export starts at zero and excludes the preview background, editor controls and audio.
6. In a 9:16 video project, put the overlay on the track above the recording and align their starting points. Keep the original audio.

All exports use 30 fps. Select 1080 x 1920 for full HD or 720 x 1280 to reduce memory usage.

| Format | Background | When to use it |
| --- | --- | --- |
| MOV | Straight alpha | Lossless QuickTime Animation (32-bit ARGB). Works without WebCodecs. |
| WebM | Alpha | Smaller VP9 files for editors that support WebM transparency. |
| MP4 | Green | H.264 for editors without alpha support. Apply chroma key and avoid green accents. |

Some players render transparency as black. Check the file over a colored layer in your editor. If it still appears black, try the other transparent format or use green-screen MP4. WebM and MP4 require a compatible browser encoder. If either is unavailable locally, try the published HTTPS site or choose MOV.

## Where to make changes

| File | Responsibility |
| --- | --- |
| [index.html](index.html) and [style.css](src/style.css) | Editor structure, controls and responsive layout |
| [editor.js](src/editor.js) | Project state, fields, timing controls, dialogs and downloads |
| [preview.js](src/preview.js) | Playback, seeking and local background media |
| [overlay.js](src/overlay.js) | Presets, reveal schedule and canvas drawing |
| [video.js](src/video.js) | Video encoders and container writers |
| [icons.js](src/icons.js) | Shared interface icons |

The scripts load in order with `defer` so the editor also works when opened from disk. Keep background media outside the rendering canvas so it cannot enter a transparent export.

Preview and export use the same animation calculations. The preview reuses its reveal schedule across frames. Call `preview.updateTiming()` when the field count, order or timing changes. Each export builds its own schedule once from a copy of the project.

The exporter batches MOV and MP4 samples into small blobs. It packages WebM in two-second clusters, pairing color and transparency by timestamp. The browser still needs storage for the complete file, so long projects can exceed device limits.

## Publish on GitHub Pages

1. Push this repository to GitHub. In **Settings --> Pages**, choose **Deploy from a branch**, select **main** and **/(root)**, then save.
2. Open the published URL shown in Pages. Relative asset paths support hosting under a repository name.

Keep `index.html`, `.nojekyll`, `src/` and `assets/` together in the repository root. The site is served directly from these files.

See [GitHub's publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Assets and format references

The editor uses the system interface font. The preview and export share the overlay font stack defined on `:root` in [style.css](src/style.css). Lettering may vary across devices.

The MOV writer implements [QuickTime Animation run-length encoding](https://wiki.multimedia.cx/index.php/Apple_QuickTime_RLE). WebM pairs the color and mask streams using the [WebM alpha design](https://wiki.webmproject.org/alpha-channel) and [Matroska elements](https://www.matroska.org/technical/elements.html).
