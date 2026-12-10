# Peg Drop

A Plinko-style chip-drop game with a 1-5 star upgrade draft, 10 levels and a Death Match prize wheel.

- `web/` is the whole game (index.html, game.js, icon.png). It runs in any browser.
- The Windows app (`Program.cs`, WebView2) wraps the same files in a window.
- The website is a Render static site, set up by `render.yaml`. Every push to `main` redeploys it.
