# Contributing to Deckhand

Thanks for helping. Bug reports, ideas and pull requests are all welcome, and every one is read by a person.

## Reporting a problem

Open an [issue](https://github.com/syed-usman/deckhand/issues/new/choose) and pick the closest template. For anything to do with the controller, voice or Deckhand quitting, attach `~/.config/deckhand/diagnostics.log` and `diagnostics.previous.log`: they say how the controller is read and why Deckhand last quit.

## Working on the code

Linux, Node 20+ and Python 3 are all you need. No native Node modules, no compiler.

```bash
npm install          # also copies UI assets into vendor/
npm start            # run the app
npm run preview      # the UI in any browser at http://127.0.0.1:5178/src/renderer/index.html, with a fake session
npm run check        # syntax checks
npm run dist         # build dist/Deckhand-x.y.z-x86_64.AppImage
```

- **Self-test:** `npx electron . --selftest --no-sandbox` opens a session headlessly and checks the terminal, PTY sizing and voice worker, then writes a report and a screenshot.
- **Screenshots:** with `npm run preview` running, `npx electron scripts/screenshots.cjs` regenerates `docs/screenshots/`, and `npx electron --force-device-scale-factor=2 scripts/banner.cjs` the banner in `docs/art/`.
- **Releases:** pushing a `v*` tag builds the AppImage and tar.gz and publishes a GitHub release.

The layout of the code and the design rules are in [docs/architecture.md](docs/architecture.md). The most important rule: Deckhand drives the official Claude Code CLI with the keys a keyboard would send, and never re-implements it.

## Pull requests

- Keep each one to one change, and say how you tested it (on a Deck, in the preview, or the self-test).
- Match the look: Zed One Dark, terminal first, nothing that looks like a game.
- Run `npm run check` before pushing.

By contributing you agree that your work is released under the [MIT license](LICENSE) and that you follow the [code of conduct](CODE_OF_CONDUCT.md).
