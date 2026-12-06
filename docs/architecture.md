# Technical architecture

This document describes the architecture of the first Historical prototype. [Prototype tracker](https://github.com/MKovacik/Obzory/issues/1)

## Web stack

- **TypeScript** implements the game state and rules. Map generation, construction, seasonal updates, and event draws run independently of Three.js so they can be tested without a browser. The same seed, generator version, and sequence of player actions produce the same result.
- **Three.js** renders the hex map with an angled orthographic camera and loads the models in glTF format. The map interface supports panning, zooming, and selecting a tile with a mouse or touch. [Three.js glTF loader](https://threejs.org/docs/pages/GLTFLoader.html)
- **Vite** builds the web application. The downloadable build bundles the JavaScript, the selected 3D models, and their textures for local use. [Vite build guide](https://vite.dev/guide/build.html)

## 3D assets

The free KayKit Medieval Hexagon Pack by Kay Lousberg supplies the terrain, buildings, and props. The selected glTF files embed their mesh buffers and share one original texture atlas. Houses and Town Halls use distinct models at each level. The dressed stone icon uses a masonry wall segment from the pack. The CC0 license is included with the assets. [KayKit source revision](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0/tree/84fa4e91af6a88989be7c99e0891cede11f2ca38) · [License](../src/assets/kaykit/LICENSE.txt)

Residents and workers use an unarmed character from KayKit Adventurers with its original walk animations. Routes follow the settlement and season. They stay near homes and sown fields or follow open land between reachable work sites. The map limits animation work to visible activity, pauses in hidden tabs, and holds a static pose when the system requests reduced motion. Routes and animation timing are derived at runtime and are independent of turn rules and save data. [Character source revision](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/tree/672074b73ba276876a19e8816ecdc5241817ab47) · [Asset notice](../src/assets/activity/LICENSE.txt)

Deer and berry bushes use Quaternius models. The map places them in clearings next to forests using the valley seed. They stay clear of buildings and bridge landings. The models are bundled for offline use. [Deer](https://poly.pizza/m/T6Cs7tmMHJ) · [Bush with Berries](https://poly.pizza/m/TSbIxkDtxF) · [Asset notice](../src/assets/nature/LICENSE.txt)

## Offline launch and saves

The build produces a standalone `dist/obzory.html` with scripts, styles, models, and textures inlined. The standalone page enforces a content security policy that permits asset loads from data and blob URLs only. Gameplay and saving run on the device. [Offline delivery and saves](https://github.com/MKovacik/Obzory/issues/9)

A versioned JSON save records the map seed and generator version, buildings, worker assignments, supplies, households, current season, work points, and random state. It preserves events already shown and, for new reports, the transition's opening stock, movements, and closing stock. Version 6 adds grain quantities by store and the grain figures in seasonal reports. Existing food stock imports as ready food and earlier report balances are preserved. Version 5 added affected forest stands, log inventory by yard, replanting orders, and planks. Version 4 introduced the play mode, earned building levels, and dressed stone. Earlier open-ended saves keep their wood as a flexible reserve. Versions 1–3 import as two-winter scenarios with level I buildings and no dressed stone. Versions 1 and 2 also receive an initial workforce plan. Version 1 supplies start with zero stone and tools. Export and import support play from a local file. Autosave is available where the browser supports storage in that mode. Invalid or unsupported saves leave the current game intact.

The first delivery verifies launch, saving, and restoring a game after a browser restart in clean desktop Chrome profiles with networking disabled. Safari verification is deferred. [Playtest and verification](https://github.com/MKovacik/Obzory/issues/10)

## Later iOS release

Capacitor is the planned packaging route for iOS. It can reuse the web build and its bundled assets. Touch input for map controls is part of the web prototype. [Capacitor documentation](https://capacitorjs.com/docs/getting-started)
