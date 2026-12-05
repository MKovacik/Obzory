# Obzory

Obzory is an offline, turn-based 3D city-building game. In Historical mode, you grow a settlement in a Central European valley. With a limited number of work points each season, you decide when to build, tend fields, gather wood, and prepare for winter.

Development starts with a web prototype that takes a small riverside settlement through two winters toward a self-sufficient village. The planned map uses procedurally generated hex tiles and KayKit models, viewed from an angled overhead camera. [First playable prototype and tasks](https://github.com/MKovacik/Obzory/issues/1)

## Run locally

Use Node.js 24 LTS or later. Node.js 22.18 or later in the 22.x series also works.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. The page shows the 3D preview and the initial Historical game state. The preview requires a browser with WebGL 2 support.

Run the browser-independent tests and build the production bundle with the following commands. The preview command serves the build from `dist/` locally.

```sh
npm test
npm run build
npm run preview
```

## Documentation

- [Documentation index](docs/README.md)
- [Game design](docs/game-design.md)
- [Technical architecture](docs/architecture.md)

## Project workflow

Track work in GitHub Issues. Write issues, pull requests, commit messages, and repository documentation in English. [Issue list](https://github.com/MKovacik/Obzory/issues)
