---
name: picture-craft
description: Make create_image pictures look finished instead of like a first try (illustrations, animals and characters, scenes, posters, banners, thumbnails, mascots): plan, palette, light and shadow, depth, detail and texture, text, a worked SVG example, and how to check it.
autoinvoke: true
---

# Picture craft: from first try to finished

A first try is a few flat shapes in pure colours on an empty background. A finished picture has a plan, a palette, one light, depth and detail where the eye looks. Work through the steps below; the worked example at the end uses every one of them.

## 1. Plan in two lines before drawing

- **Subject, mood, moment:** "a round robin on a branch, warm evening, calm" beats "a bird".
- **Composition:** where the subject sits (a third in from an edge, or centred for icons and portraits), what is behind it and in front of it, and the viewpoint (eye level; from below looks big and heroic, from above small and cute).
- **One light:** pick its side (top left is the usual) and its colour (warm sun, cool moon). Every highlight faces it, every shadow points away from it.
- **Shape:** the user's pick for the chat, else `ratio` for the subject (icon 1:1, car 16:9, standing figure 9:16, poster 2:3); the viewBox is the size (`0 0 1600 900`). Wide: subject on a third; tall: stacked; square: centred.
- **The parts as numbers:** list each main part with its centre and size before writing any SVG, and check that they touch and overlap as they should. For a sitting cat: ground line y 860; body ellipse centre (512, 650), 210 wide each side, 220 tall each side (its bottom is at 870, on the ground); head circle centre (512, 400), radius 150 (it overlaps the body by about 60); ears are triangles whose bases sit inside the head's top edge.

## 2. Palette

- **3 to 5 colours** from one idea (warm evening: cream, peach, orange-red, brown, a purple for the darkest darks), each with a lighter and a darker version. Leave out colours that do not belong.
- **Shadows are never black or grey:** darker, a little more saturated, shifted toward blue or purple. **Highlights are never pure white:** lighter, shifted toward the light's colour.
- **The subject gets the most contrast**; the background is softer (less saturated, closer in value). One small accent colour pulls the eye.

## 3. Build in layers, back to front

1. **Background:** a gradient or a simple setting (sky, wall, floor, window), never one flat colour behind an illustration.
2. **Far things:** paler and closer to the background colour, soft or blurred (`feGaussianBlur`): this is what makes distance.
3. **The ground and contact shadows:** a soft dark ellipse under whatever stands on something, darkest where it touches. Without it, things float.
4. **The subject:** base shapes, then shading, then highlights, then details.
5. **Finish:** light effects, a fine grain (`feTurbulence`, opacity under 0.1) and a vignette (a radial gradient darkening the edges) tie it together.

## 4. Light makes shapes round

- **Gradients with the light in them:** a `radialGradient` with its centre toward the light (`cx="0.35" cy="0.3"`): lighter, base colour, darker at the far edge.
- **Core shadow:** a darker, soft-edged shape on the side away from the light (a blurred stroke inside a `clipPath` of the shape works well).
- **Highlights:** a small soft light shape on the lit side; sharp, almost white catchlights on shiny things (eyes, noses, glass, metal, wet surfaces).
- **Overlap:** an ear behind the head, a wing over the body, feet in front of the branch. Overlapping shapes are what read as depth; put each in the right order in the file.

## 5. Shapes that hold together

- **Build from simple overlapping shapes first:** ellipses and circles (turned with `transform="rotate(...)"` where needed) for the head, body and limbs. They are easy to place exactly, and a body of two or three overlapping ellipses reads better than one wrong curve. Use paths only for parts that need them (ears, tail, beak, a leaf), each with a few points.
- **Attach every part:** a part overlaps the part it grows from. Ear bases sink into the head by about a fifth of their size, legs start inside the body, the tail starts behind the body. A gap means it floats.
- **Stand on the ground:** the lowest point of the subject is on the ground line, and the contact shadow is centred under it on that line.
- **Silhouette first:** filled black, the subject must still read: a cat has two pointed ears on a round head, a body wider at the bottom, and a tail.
- **Not perfectly symmetric:** tilt a head, turn a body three quarters, give a pose. A front-on, centred, symmetric animal looks like clip art.
- **Cute:** big head, big eyes set low, small nose and mouth, round shapes. **Heroic:** small head, broad shoulders, seen from below. **Elegant:** long curves, thin parts.
- **Eyes carry life:** a dark iris with a lighter rim, a big catchlight and a small one on the light's side, and both eyes looking the same way.

## 6. Detail and texture where the eye looks

- The face (or the focal point) gets the most detail; everything else stays simpler.
- **Fur, hair, feathers:** groups of short curved strokes that follow the form (`stroke-linecap="round"`, a lighter or darker tone of the base, opacity 0.3 to 0.6), not lines everywhere. Stripes and patterns curve around the body.
- **Surface texture:** `feTurbulence` + `feColorMatrix` for paper, grain, stone, fabric, kept faint.

## 7. Text in a picture (posters, banners, thumbnails)

- **Fonts:** "Segoe UI", Georgia, Cambria, Consolas, Impact, then `system-ui, sans-serif` (macOS, Linux). Use `html` for real text layout; nothing loads from the internet.
- **Hierarchy:** one big title, one smaller line, nothing more. A title about 2.5 times the size of the line under it; heavy weight (700 to 900) for titles.
- **Readable:** text on a busy area gets a dark gradient or a panel behind it. Margins of at least 6% of the width. Big titles a little tighter (`letter-spacing: -0.02em`), small capitals spaced out (`0.15em`).

## 8. One style, all the way

Flat (two flat tones per colour, light on one side), soft 3D (gradients, soft shadows, no outlines), cartoon (a darker coloured outline that varies in width, flat fills plus one shadow tone) or painterly (many semi-transparent overlapping shapes, blur, texture). Mixing them in one picture looks wrong.

## 9. Worked example: every layer above, in order

A robin on a branch (`create_image` with this `svg`, `width` 1024). Read it for the technique (gradients toward the light, clip path for the core shadow, contact shadow, texture strokes, catchlights, grain and vignette), not to copy the bird.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <!-- Palette: warm evening. Light from the top left. -->
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fbe6c8"/><stop offset="1" stop-color="#e9a27e"/>
    </linearGradient>
    <radialGradient id="vignette" cx="0.45" cy="0.4" r="0.75">
      <stop offset="0.6" stop-color="#5a2a3a" stop-opacity="0"/><stop offset="1" stop-color="#5a2a3a" stop-opacity="0.45"/>
    </radialGradient>
    <radialGradient id="back" cx="0.35" cy="0.25" r="0.8">
      <stop offset="0" stop-color="#b08a6e"/><stop offset="0.55" stop-color="#7f5d48"/><stop offset="1" stop-color="#4b3329"/>
    </radialGradient>
    <radialGradient id="breast" cx="0.35" cy="0.3" r="0.75">
      <stop offset="0" stop-color="#ffa36b"/><stop offset="0.5" stop-color="#e8622f"/><stop offset="1" stop-color="#a83a22"/>
    </radialGradient>
    <radialGradient id="belly" cx="0.4" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#fff6ea"/><stop offset="1" stop-color="#e2c9b0"/>
    </radialGradient>
    <linearGradient id="bark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8a5a3e"/><stop offset="1" stop-color="#3f2418"/>
    </linearGradient>
    <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#9fcf6b"/><stop offset="1" stop-color="#3f7d3a"/>
    </linearGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="blur6"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/>
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.08 0"/>
    </filter>
    <clipPath id="bodyClip"><path d="M330 520 C330 360 450 270 560 280 C690 292 760 400 740 530 C722 660 620 730 520 728 C410 726 330 650 330 520 Z"/></clipPath>
  </defs>

  <!-- 1. Background: gradient, soft out-of-focus shapes far away -->
  <rect width="1024" height="1024" fill="url(#sky)"/>
  <g filter="url(#soft)" opacity="0.55">
    <circle cx="170" cy="210" r="90" fill="#fff3dc"/>
    <circle cx="860" cy="170" r="120" fill="#ffd9b0"/>
    <circle cx="900" cy="560" r="70" fill="#f7c59a"/>
    <circle cx="120" cy="640" r="60" fill="#f4b48c"/>
  </g>

  <!-- 2. The branch, with a lit top edge, and leaves -->
  <path d="M-20 800 C200 760 380 770 560 760 C720 752 880 700 1050 640 L1050 700 C880 760 720 812 560 822 C380 832 200 830 -20 870 Z" fill="url(#bark)"/>
  <path d="M-20 800 C200 760 380 770 560 760 C720 752 880 700 1050 640" fill="none" stroke="#c48a62" stroke-width="6" stroke-linecap="round" opacity="0.8"/>
  <g>
    <path d="M820 712 C860 640 950 620 990 640 C960 700 900 730 820 712 Z" fill="url(#leaf)"/>
    <path d="M820 712 C880 680 940 652 990 640" fill="none" stroke="#2f5e2b" stroke-width="4" opacity="0.6"/>
    <path d="M150 790 C110 720 40 700 0 712 C30 770 90 800 150 790 Z" fill="url(#leaf)"/>
  </g>

  <!-- 3. Contact shadow where the bird sits -->
  <ellipse cx="540" cy="772" rx="190" ry="22" fill="#2a1410" opacity="0.45" filter="url(#blur6)"/>

  <!-- 4. The bird, back to front: tail, body, breast, belly, wing -->
  <path d="M640 650 C720 690 800 760 860 800 C800 806 720 780 660 720 Z" fill="#5c4033"/>
  <path d="M330 520 C330 360 450 270 560 280 C690 292 760 400 740 530 C722 660 620 730 520 728 C410 726 330 650 330 520 Z" fill="url(#back)"/>
  <g clip-path="url(#bodyClip)">
    <ellipse cx="455" cy="560" rx="150" ry="175" fill="url(#breast)"/>
    <ellipse cx="500" cy="700" rx="150" ry="95" fill="url(#belly)"/>
    <!-- core shadow on the side away from the light, soft-edged -->
    <path d="M330 520 C330 360 450 270 560 280 C690 292 760 400 740 530 C722 660 620 730 520 728 C410 726 330 650 330 520 Z" fill="none" stroke="#2b1712" stroke-width="70" opacity="0.18" filter="url(#blur6)" transform="translate(28 30)"/>
    <!-- feather texture: short strokes that follow the form -->
    <g fill="none" stroke="#fff0dc" stroke-width="4" stroke-linecap="round" opacity="0.35">
      <path d="M400 500 q14 10 28 0"/><path d="M440 540 q14 10 28 0"/><path d="M390 580 q14 10 28 0"/>
      <path d="M430 620 q14 10 28 0"/><path d="M480 590 q14 10 28 0"/><path d="M470 650 q14 10 28 0"/>
    </g>
  </g>
  <path d="M560 420 C660 420 730 500 720 590 C700 660 640 690 590 680 C640 610 620 500 560 420 Z" fill="#5a3f31"/>
  <g fill="none" stroke="#2f1f18" stroke-width="5" stroke-linecap="round" opacity="0.55">
    <path d="M600 520 C650 540 680 580 690 620"/><path d="M590 570 C630 590 650 620 660 655"/>
  </g>
  <path d="M600 470 C650 480 690 520 705 560" fill="none" stroke="#c9a487" stroke-width="5" stroke-linecap="round" opacity="0.6"/>

  <!-- 5. Face: the focal point gets the most detail -->
  <path d="M352 418 L290 440 L352 452 Z" fill="#3b2b25"/>
  <path d="M352 418 L300 436 L352 436 Z" fill="#7a6157"/>
  <circle cx="418" cy="410" r="36" fill="#1c1210"/>
  <circle cx="418" cy="410" r="36" fill="none" stroke="#f3dccb" stroke-width="5" opacity="0.7"/>
  <circle cx="405" cy="396" r="12" fill="#ffffff"/>
  <circle cx="428" cy="422" r="5" fill="#ffffff" opacity="0.8"/>

  <!-- feet gripping the branch (in front of it) -->
  <g fill="none" stroke="#a5532f" stroke-width="10" stroke-linecap="round">
    <path d="M478 722 L474 760 M474 760 q-22 2 -30 22 M474 760 q-2 14 -8 28 M474 760 q16 4 20 22"/>
    <path d="M558 722 L564 756 M564 756 q-22 2 -30 22 M564 756 q-2 14 -8 28 M564 756 q16 4 20 22"/>
  </g>

  <!-- 6. Finish: light from the top left, grain, vignette -->
  <path d="M380 360 C430 300 500 280 560 290" fill="none" stroke="#fff4e4" stroke-width="10" stroke-linecap="round" opacity="0.45" filter="url(#blur6)"/>
  <rect width="1024" height="1024" filter="url(#grain)"/>
  <rect width="1024" height="1024" fill="url(#vignette)"/>
</svg>
```

## 10. Check it like a critic

The picture comes back to you. Look at it before you answer, and ask:

- Does the subject read at a glance, also at thumbnail size, and is it the place with the most contrast?
- Is the light the same everywhere (highlights on one side, shadows on the other)?
- Anything flat that should be round, an empty background, black shadows, pure white?
- Anything cut off at an edge, in the wrong order (an ear in front of a face), or floating with no contact shadow?
- Do the eyes look at the same place?

The result also lists what Comedy Harness found (a missing `url(#id)`, another shape's viewBox, cut-off text, a missing font, an empty picture): fix those first.

Fix the biggest problem and make it again; one or two rounds is normal. Save tries in your scratchpad (`path: "scratchpad/robin-1.png"`) and only the finished picture where the user will find it. Then tell the user in a line what you made and where it is.

## 11. Still wrong after two rounds: switch how you draw it

Say so, then switch:
- SVG effects or text that break: `html` with CSS gradients, `box-shadow`, `filter: blur()` and real text; SVG only for exact shapes.
- `html` that overflows or will not line up: `svg`, every position a number.
- A real object with depth: `create_3d`. A chart: `html` with `libs: ["chart"]`.
- A scene that keeps breaking: build it in parts and check each.
