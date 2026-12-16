<p align="center">
  <a href="../zh-CN/plugins.md">中文（简体）</a> |
  <a href="../en/plugins.md">English</a> |
  <a href="../fr/plugins.md">Français</a> |
  <a href="../de/plugins.md">Deutsch</a> |
  <a href="../id/plugins.md">Bahasa Indonesia</a> |
  <a href="../ja/plugins.md">日本語</a> |
  <a href="../ko/plugins.md">한국어</a> |
  <a href="../pt/plugins.md">Português</a> |
  <a href="../ru/plugins.md">Русский</a> |
  <a href="../es/plugins.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Hidden plugins

Plugins with no button or setting that work for every model: built-in vision, the colour picker, video frames, looking closer at a video, hearing, and wordplay and jokes.

**On this page:** [Hidden plugin: built-in vision](#hidden-plugin-built-in-vision) · [Hidden plugin: the colour picker](#hidden-plugin-the-colour-picker) · [Hidden plugins: video frames and picture numbers](#hidden-plugins-video-frames-and-picture-numbers) · [Hidden plugin: looking closer at a video](#hidden-plugin-looking-closer-at-a-video) · [Hidden plugin: hearing](#hidden-plugin-hearing) · [Hidden plugins: wordplay and jokes](#hidden-plugins-wordplay-and-jokes)

<a id="hidden-plugin-built-in-vision"></a>

## Hidden plugin: built-in vision

Works for every AI in Comedy Harness (local and cloud models, every mode, helper agents and the terminal CLI), in two ways:

- **Models without native vision:** attach a picture and the chip says *This model does not support images. Use Comedy Harness's built-in vision instead? It won't be 100% accurate.* Say yes and Comedy Harness measures every picture of that chat from its pixels; the full report (with the colour picture: one letter per spot that names its colour, `R` red, `B` blue, `D` black, `W` white…) rides along with the picture. Browser, preview, e2e and screen screenshots are also measured so blind models can inspect them.
- **Models with native vision (silent double source):** runs quietly in the background with no warning or visible card, giving the model both the raw image and compact pixel-exact measurements (exact dimensions, exact hex/RGB palette, layout dividers, text padding/centering, WCAG contrast ratios, EXIF/PNG metadata, multi-pass OCR with pixel boxes, reconstructed tables, and exact pixel + text diffs when comparing images). Tool and browser screenshots get silent companion measurements too.

Any model with tools (vision or non-vision, app or CLI) can also call `look_at_image` on attached images or image files to zoom into a `region` (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), auto-zoom to text with `find_text`, read exact colours at `points`, inspect UI padding (`show: "layout"`), or pixel-diff two images (`compare` / `show: "diff"`).

The measurements are built from EveryInk's tools ported to JavaScript (`lib/vision/`, Node built-ins plus Windows' image decoder and persistent warm OCR helper):

- picture details, DPI/PNG metadata, light, exposure clipping, sharpness & depth of field, EXIF (camera, date, focal length, aperture, shutter, ISO, GPS presence);
- the background (EveryInk's background scan and "rethink"), the main subject box, and 3×3 spatial zones for photos;
- structural layout dividers (header/sidebar/footer splits) and areas/shapes (including pills and bordered frames) with exact inner text padding and centering offsets;
- multi-pass OCR (Standard, Pixel Boost, Colour-Channel Dark Mode, Adaptive Local Contrast, Scribble, Inverted, Binarized) with multilingual CJK/Cyrillic/code-aware scoring, line boxes, fg/bg hex colours, WCAG contrast ratings, and reconstructed multi-column tables;
- multi-image pixel + text visual diff (similarity %, changed bounding boxes with before→after colours, added/removed/changed text);
- refined colour palette, the colour picture (below), an ASCII brightness picture on request (`show: "ascii"`), Sobel outlines, all with pixel rulers, and exact colours at points (the colour picker's, below).

**The colour picture** (2026-12-09, the user's idea): each letter names its spot's colour by itself: `R` red, `O` orange, `Y` yellow, `G` green, `T` teal/cyan, `B` blue, `P` purple, `M` pink/magenta, `C` brown (chocolate, as `B` is blue), `W` white, `S` gray (silver, slate), `D` black (dark). Lowercase is a darker shade of the same colour (`b` navy, `r` dark red, `s` dark gray, `w` light gray). A detail drawn on the background (text, a line) wins its spot when it covers 12% of it, so black text on white reads `WDWDW`. The legend gives each letter's own hex in that picture. The card's *What the model gets as a picture* shows the letters on their colours.

Built-in vision cannot recognise what an object, person or animal is, and blind-model reports say so plainly. Questions about pictures also get focused measurement lines placed right next to the question. Code: `lib/vision/`, `public/plugins/vision.js`. The text reader is Windows' or Apple's own; on Linux it is Tesseract, once you install it (`sudo apt install tesseract-ocr`). On Linux, the terminal and the browser version open JPEG and WebP files with ImageMagick, GTK or ffmpeg, whichever is there.

<a id="hidden-plugin-the-colour-picker"></a>

## Hidden plugin: the colour picker

No model guesses a colour by eye: `pick_color` (every model, app and CLI, `lib/vision/pick.js`) reads colours from the pixels, HEX and RGB first and every other format with `formats: "all"` (RGB %, 0-1, HSL, HSV/HSB, HWB, CMYK, OKLCH, OKLab, CIE Lab/LCH, decimal, 0x, Android/Flutter ARGB, SwiftUI, UIKit, Unity, xterm-256 and true colour, nearest CSS name, WCAG contrast). Give `points` ("x,y; x,y"), `find_text` (a text's colour and what it sits on), a `region`, or nothing for the picture's colour roles: background, surfaces, up to three accents, text, what is drawn on the accent, gradients, and ready CSS variables.

Compression is cleaned out, because a JPEG turns one colour into many:
- a point is measured over the flat area it sits in (a magic wand from the point, never across an edge), not one pixel; the answer says what it sits on: one exact colour, noise (how many shades, how far apart), a gradient (which way), a thin detail (the stroke, even from a point on its anti-aliased edge) or an edge (the side it belongs to, and the other side);
- a picture's colours count only flat pixels, each painted area measured on its own (a page and a card two steps apart stay two colours); gradients and thin details are found apart from blends;
- a JPEG moves a whole flat area by a step or two (measured: 2 at quality 70, 3 at 35); the file's own quantisation tables say how far, and a design colour (Tailwind's palette, the CSS names, pure white and black) is taken only within that distance, with the measured value beside it. On the test picture at quality 70 the background, card, button, yellow and gradient came back as their exact original colours;
- thin text in a JPEG keeps its lightness but loses tint for good (below the file's own rounding), and the answer says so.

A message that makes something in a picture's colours ("make a UI in this image's colours", "buatkan website pakai warna gambar ini", "この画像の色で作って"; 10 languages) or asks for a colour code gets the colours picked before the model starts, in a hidden note next to it, so models that never call tools use them too. Code: `lib/vision/pick.js`, `public/plugins/colorpick.js`.

<a id="hidden-plugins-video-frames-and-picture-numbers"></a>

## Hidden plugins: video frames and picture numbers

- **Video frames** (Settings → General → *Show videos to the AI frame by frame*, on by default): an attached video becomes its frames, 5 per second (one every 0.2 s, at most 300; a longer video is spread over its whole length). A frame that looks the same as the one kept before it is sent once, and its tag says which frame numbers it stands for. Before each request the frames are tiled on a few contact sheets (2×2 to 4×4, other grids for tall and very wide videos), each frame's tag (`clip.mp4 #12 frame`) and time written under it, so a minute of video is a handful of pictures. How many sheets a model gets follows its context window; when not every frame fits, it gets the key frames (first, last, one per 5 s, the biggest changes). In the chat, **N frames** under the video opens every frame with its tag. Turned off, a video gives 8 still frames as before. Its sound track is measured by the hearing plugin (below).
- **Picture numbers**: pictures are numbered in the order you attach them in a chat (**Image 1**, **Image 2**…), shown under each picture and sent to the model after each one. *"Do it like image 1, now it looks like image 2"*, *"use images 4-9"*, *"the last image"*, *"frame 12"* and *"frames 10-20"* are read in the app's 10 languages, and a hidden note says which pictures or frames those are (or that one doesn't exist). A picture keeps its number for good.

Both work for every model that sees pictures, local and cloud; Ollama, which can't put text between pictures, gets a note listing them in order. The terminal CLI numbers pictures too but can't read video frames (no browser there). Code: `public/plugins/videoframes.js`, `public/plugins/imagetags.js`.

<a id="hidden-plugin-looking-closer-at-a-video"></a>

## Hidden plugin: looking closer at a video

Five frames a second is enough to follow what happens, but not to read a stack trace in a corner or to see what happened between two frames. While a chat has a video, the AI gets three tools that read the video again, in the app's page, from the file itself:

- **`inspect_frame`**: one frame at full size (big videos at most 2048 px), by its tag (`frame: 12`) or a time, or a region of it (`x 900-1280, y 620-720`, `top right quarter`, percentages), enlarged up to 4× so small text can be read.
- **`scrub_clip`**: a short stretch at 6 to 30 frames a second on one sheet, each tile with its tag (`clip.mp4 #11 frame`, or `clip.mp4 after #11` between them) and its time (`0:02.15`) under it. A stretch too long for the rate is cut short, and the answer says where.
- **`diff_frames`**: what changed between two frames (or the same region of both), measured by built-in vision's compare: how much changed, the changed areas largest first with their colours before and after, in the video's own pixels, and on Windows the text that changed (only where pixels changed, so a small line read two ways isn't reported as a change). Models that see get the two frames side by side with the changed areas outlined and numbered.

A model that can't see gets built-in vision's measured report instead of pictures (a region is enlarged first, so its text reader gets small text right), and no `scrub_clip`. The video is kept when it is attached, in the hearing plugin's store (`DATA/sounds`, at most 200 MB a file and 2 GB in all, the ones used longest ago go first): with its sound track when that is measured, or on its own when it has none. A chat from before, or a video removed since, still has the tools: they say plainly that the original is gone and the video has to be attached again. The terminal CLI has no browser, so there the tools say they need the app. Code: `public/plugins/videotools.js` (plans, texts, tool definitions), `public/app.js` (`runVideoTool`), `lib/videotools.js` (the compare route), `lib/vision` (`compareFrames`).

<a id="hidden-plugin-hearing"></a>

## Hidden plugin: hearing

No model here hears sound, and Comedy Harness doesn't use any provider's own audio input, so every model gets the same thing: sound turned into measurements it can read and a picture it can look at. Attach a sound (MP3, WAV, M4A, OGG, FLAC, AAC, Opus, AIFF and the rest, up to 15 minutes and 200 MB) and the chip shows its length and loudness. A video's sound track is measured the same way, after its frames.

- **The Sound Sheet** (text, for every model): length, channels and sample rate; loudness by the broadcast standards (BS.1770 integrated LUFS, loudness range, loudest moment, true peak); clipping with its times; quiet parts, gaps, the lead-in and the tail; stereo (how alike the sides are, what is lost in mono, parts out of phase); where the energy sits from sub-bass to air compared with pink noise; the beat (BPM with how sure it is, onsets); the key; the melody (the main pitch line as notes with times, how far off the tuning is); and a short timeline of the parts, each with its loudness, brightness and main note. The beat and key say how sure they are, and when they aren't sure the sheet says so (*no steady beat*, *not judged*) rather than guessing.
- **The sound picture** (for models that see pictures): one labelled picture with the waveform with clipping marked in red, a spectrogram on a musical (log) frequency axis with the pitch line drawn on it, and loudness over time against the -14 and -23 LUFS marks. **Sound picture** under a sent sound opens it.
- **`listen_to_sound`**: listen closer to a part (`start`, `end` in seconds), to a band (`low_hz`, `high_hz`, e.g. only the bass or only the voice range), or put two sounds side by side (`compare_with`). It gets a new sheet of just that part, and in the app a picture of it too. Works in the app and the terminal CLI.
- **What it can't do**: it doesn't turn speech into text or name what makes a sound (a dog, a guitar, a voice); both would need a model download, and the sheet says so plainly.
- **Where it decodes**: the app decodes in the page (Web Audio) and measures in a background worker; the original file is kept for `listen_to_sound` (`DATA/sounds`, at most 2 GB, oldest first out), and an attached video's for the video tools (above). The terminal CLI reads WAV itself and other formats with ffmpeg (`COMEDY_FFMPEG`), or `afconvert` on macOS.

`create_sound` checks its own renders with the same Sound Sheet and picture. Code: `public/hearing/` (measuring, picture, worker, page side), `public/plugins/hearing.js` (sheet, tool and rule), `lib/hearing.js` (Node side: WAV, ffmpeg, the sound store).

<a id="hidden-plugins-wordplay-and-jokes"></a>

## Hidden plugins: wordplay and jokes

Two plugins help with jokes and sound-alike puns, for every AI in Comedy Harness (cloud and local models, every mode, helper agents and the terminal CLI). They have no button, setting or Skills entry. They are **off until you tag a message**: write `/j` (joking) or `/hj` (half joking) as its own word, like `why did the chicken cross the road /j`. Code in backticks or code blocks doesn't count as a tag. Without a tag your words are read at face value, so an ordinary message is never taken for a pun, and the AI doesn't answer it like a dad joke. The AI can also ask for the same help itself when it spots a joke: it loads the built-in guide `skills/jokes-and-wordplay` with `find_guide`. Big Brain (below) is not part of this and still reads every message. On a tagged message each plugin adds a short rule to the system prompt and reads the message; when it finds something, a hidden note goes to the model next to your message. Both work in many languages: each message's language is detected (Indonesian/Malay, Spanish, Portuguese, French, German, Italian, Dutch, Tagalog, Turkish, Polish, Vietnamese, Russian, Greek, Japanese, Korean, Chinese, English) and the model is told to answer in it.

- **Wordplay** (`public/plugins/wordplay.js`): reads your message "out loud", in its own language, and spots words written the way they sound:
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta;
  - letters said the local way: Indonesian *Cet Ge Pe Te*, Spanish *Chat Ge Pe Te*, German *Tschätt Dschi Pi Ti*, and French *chat, j'ai pété* (how ChatGPT sounds in French);
  - names in other scripts: クロード, 클로드, Клод, 克劳德 = Claude; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT; plus Chinese names like 通义千问 (Qwen) and 豆包 (Doubao);
  - chat shorthand and number puns: *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, Chinese *520* (I love you) and *鸭梨* (压力, stress), Korean *8282* (hurry), Thai *555* (hahaha).
  Ordinary sentences are left alone in every language ("teach her how to code", "Gemas banget", コーヒーを飲みたい). If a small model just echoes the pun spelling without showing it understood, the real name is put in its reply.
- **Jokes** (`public/plugins/jokes.js`): knows about 330 classic jokes, riddles and pickup lines (dad, puns, anti-jokes, dark, absurd, dry/deadpan, one-liners, programmer, science, AI, knock-knock), about 60 of them in Indonesian, Spanish, Portuguese, French, German, Italian, Russian, Japanese, Korean and Chinese, each with why it is funny. It also recognizes the shapes of new ones in those languages ("¿Qué le dijo…?", "Apa bedanya…?", "Quel est le comble…?", "Treffen sich zwei…", "왕이 넘어지면?", "小明…").
  - A joke setup ("Why did the chicken cross the road?", "Kenapa matahari tenggelam?") gets its punchline first, not a lecture; the reply is checked and redone once if the punchline is missing. An unknown setup gets a made-up punchline.
  - A joke you tell gets a reaction like a friend's, with no fact-checking. Dark jokes are taken as jokes (but a message that sounds like real distress, in any of these languages, is never treated as one).
  - Knock-knock jokes are played in turns, whichever side tells them, and in the right language ("Tok tok" → "Siapa?", "Toc toc" → "¿Quién es?", "Klopf klopf" → "Wer ist da?").
  - **Riddle game**: "give me a riddle" / "tebak-tebakan dong" → the AI asks one and waits; a wrong guess gets a hint without the answer, a right one a cheer, "I give up" the answer.
  - "I don't get it" / "gak ngerti" / "no lo entiendo" explains the latest joke: the expectation, the word that flips it, why that's funny.
  - "Tell me a dark / dad / absurd / programmer joke (about X)", a pickup line or a pun gets how that kind works, sound-alikes to build a pun from, and a fitting classic in your language when the book has one. "Roast me" gets a friendly roast.
  - A pure joke needs no web search or tools, so "Why did the PowerPoint presentation cross the road?" doesn't build a PowerPoint. A message that only might be a joke keeps search and tools.
- Shared parts: `lang.js` (which language a message is in), `sound.js` and `sound-intl.js` (spelling → sounds in each language and script, and how close two sounds are), `lexicon.js` and `lexicon-intl.js` (word lists, names, homophones, double meanings, slang and number puns), `jokebook.js` (the jokes and pun material), `jokes-intl.js` (joke forms in other languages), `index.js` (what `app.js` and `cli.js` call).
- `public/textrules.js` (the rules every model gets) knows other languages too: a rule to reply in the user's language, search relevance that leaves out each language's little words and ignores accents, "look it up first" for fact questions like *Sebutkan 5 karakter Silksong* or *¿Quién creó Undertale?*, and earlier-chat lookups for *kemarin kita bahas…* or *¿te acuerdas…?*.

---

← [Built-in tools](tools.md) · [All pages](README.md) · [Environments, Git and GitHub](git.md) →
