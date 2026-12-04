# Starlane Drift

An original 2D space-exploration game for the make.fun bounty. Fly a ship
through a procedurally generated galaxy: mine resource planets, dodge
asteroid fields, and dock to bank your haul.

## Run

The game is plain ES modules with no build step and no dependencies.
ES modules must be served over http(s) — opening the file directly will
fail on the `import` in `main.js` in most browsers.

    cd game
    python3 -m http.server 8080
    # then open http://localhost:8080/

Or any static server pointed at `game/`.

To build the dossier manifest:

    mkdir -p out && node main.ts
    # prints: out/dossier.json

## Controls

    W / ↑   thrust forward
    S / ↓   brake
    A / D   turn (← / → also work)
    Space   hold near a mint-marked planet to mine its resource
    E       dock while touching a planet to bank your cargo

Touching an asteroid above ~3.5 units/s costs one hull point. Three hits
resets the flight.

## Files

    game/index.html     canvas element, page shell, module script tag
    game/src/main.js    game loop: input, physics, collision, rendering, HUD
    game/src/world.js   seeded RNG + procedural star-system generator
    main.ts             Node entrypoint: writes out/dossier.json

## Notes

- The galaxy is deterministic. Append `?seed=12345` to the page URL to
  generate a different but reproducible universe.
- Resource planets are marked with a mint dot above them; each system's star
  glows in its spectral colour, and ringed planets have a visible ring.
- `main.ts` uses only erasable TypeScript syntax so Node 22 can run it
  directly via type-stripping (`node main.ts`) with no compiler.
