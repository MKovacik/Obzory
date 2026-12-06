# Obzory

Obzory is an offline, turn-based 3D city-building game. In Historical mode, you grow a settlement in a Central European valley. With a limited number of work points each season, you decide when to build, tend fields, gather wood, and prepare for winter.

Grow from a riverside homestead to a city in an open-ended valley, or take the two-winter survival challenge. Each valley is generated from a seed and rendered with KayKit models from an angled overhead camera. [Historical growth rules](docs/settlement-growth.md)

## Play offline

Download `obzory.html` from the GitHub Releases page and open it directly in desktop Chrome with WebGL 2. Open **Menu** to start a new valley, export a save, or import one. [Releases](https://github.com/MKovacik/Obzory/releases)

Select an empty meadow and use **Choose a building** to build there. You can also open **Build** first, select a structure, and click or tap a highlighted hex. Build a **Bridge** on the river to open construction on the opposite bank. Focus the map and use the arrow keys to select a tile, Enter to place a chosen structure, or Escape to cancel placement. Click or tap a tile at any other time to inspect it. Drag to pan, scroll or pinch to zoom, and use **Center settlement** to return to the starting house.

Open **City** to assign workers, forecast seasonal supplies, and check what you need to upgrade houses and the Town Hall. Reaching City unlocks Masonry, which turns stone and tools into dressed stone. **End season** opens the transition confirmation. The report highlights incoming supplies after the transition and remains available through **Report**.

## Run locally

Use Node.js 24 LTS or later. Node.js 22.18 or later in the 22.x series also works.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. The map requires a browser with WebGL 2 support.

Run the browser-independent tests and build the production bundle with the following commands. The preview command serves the build from `dist/` locally.

```sh
npm test
npm run build
npm run preview
```

The production build also creates the standalone `dist/obzory.html` for launch from disk.

## Documentation

- [Documentation index](docs/README.md)
- [Game design](docs/game-design.md)
- [Historical growth from homestead to city](docs/settlement-growth.md)
- [Historical settlement economy](docs/settlement-economy.md)
- [Settlement workforce](docs/settlement-workforce.md)
- [Technical architecture](docs/architecture.md)

## Project workflow

Track work in GitHub Issues. Write issues, pull requests, commit messages, and repository documentation in English. [Issue list](https://github.com/MKovacik/Obzory/issues)
