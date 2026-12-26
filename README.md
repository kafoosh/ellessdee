# ellessdee

A phone web app that turns the live camera into a strange, melting world. Made to be held right up to your face.

- **Tap** for a ripple and the controls. **Drag** to smear the world. **Turn your head** and it sloshes after you.
- It starts nearly normal and builds over 25 seconds, then drifts between seven worlds.
- **Hide controls** keeps them away even when you tap. Press and hold to bring them back.
- **Two eyes** splits the screen for a cardboard-style headset.
- Video is processed on the phone and never uploaded.

## Running it

Plain static files with no build step. Phones only allow camera access over **https**, so host the folder on
any static https host (GitHub Pages works: Settings → Pages → Deploy from branch → `main`).
On a computer, `python3 -m http.server` and `http://localhost:8000` is enough.

On iPhone, use Share → Add to Home Screen to lose the browser bars.

## Changing it

Worlds are lists of effect strengths in `worlds.js`; the effects themselves are in `shaders.js`.
