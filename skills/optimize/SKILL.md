---
name: optimize
description: Make what you build fast and light (web pages, games, apps and scripts), and check its speed the way you check that it works.
---

# Optimize

Speed is part of done. A page that stutters, a game that heats the laptop or a script that hangs on a big file is not finished, even if it "works". Comedy Harness checks the files you changed for slow spots and tells you what it found; fix those first.

## Web pages and web apps

- Look up elements once (`const score = document.getElementById('score')`), outside loops and event handlers that run often.
- Change the page in one go: build HTML in a string or a `DocumentFragment` and set it once; never `innerHTML +=` inside a loop.
- Animate with `requestAnimationFrame`, and only `transform` and `opacity` (not `top`, `left`, `width`, `height`, `margin`).
- Heavy handlers on `scroll`, `resize`, `input` or `mousemove`: throttle or debounce them.
- No synchronous `XMLHttpRequest`, no busy-wait loops. Use `fetch` with `await`.
- Images: the size they show at (not a 4000 px photo in a 200 px box), compressed (WebP or JPEG for photos, PNG or SVG for flat art), `loading="lazy"` below the fold. Never paste a big picture into the code as base64.
- Load scripts with `defer`; no library for something a few lines can do.

## Games

- One loop driven by `requestAnimationFrame` (or `clock.tick(60)` in pygame). Move things by the time since the last frame (`x += speed * dt`), so the game runs the same on a 60 Hz and a 144 Hz screen.
- Create everything once at the start: images, sounds, the drawing context, event listeners. Nothing `new` in the loop that could be reused (pool bullets and particles).
- Draw only what changed when you can; clear with one `clearRect`, not by redrawing the whole background pixel by pixel.
- Check collisions only between things that can meet (a grid or simple bounding boxes before exact checks).
- Pause the loop when the tab is hidden (`document.hidden`) or the game is paused.

## Apps and software

- Keep the main thread (the UI) free: long work goes to a worker, a background thread or `async` code.
- Fit the approach to the data: a `Map` or `Set` instead of searching a list again and again; no nested loops over two big lists when one pass with a lookup will do.
- Read a file or call an API once and keep the result, instead of on every use.
- Start fast: load only what the first screen needs; the rest when it is needed.

## Scripts and data

- Stream big files line by line instead of reading them whole.
- pandas and numpy: work on whole columns; no `iterrows()` loops.
- Batch requests and database writes instead of one per item.

## Check the speed

Like checking that it works, and say what you checked under **Verified**:

- It opens fast: open the page (Comedy Harness serves the folder at its preview address) and look at it with `web_interact`.
- It runs smoothly: no work repeated every frame that could be done once; a game loop has its frame cap.
- A big input does not hang it: try it with a larger file or list than the example, when that is cheap to do.
