# Technical architecture

This document describes the planned architecture for the first Historical prototype. [Prototype tracker](https://github.com/MKovacik/Obzory/issues/1)

## Web stack

- **TypeScript** implements the game state and rules. Map generation, construction, seasonal updates, and event draws run independently of Three.js so they can be tested without a browser. The same seed, generator version, and sequence of player actions produce the same result.
- **Three.js** renders the hex map with an angled orthographic camera and loads the models in glTF format. The map interface supports panning, zooming, and selecting a tile with a mouse or touch. [Three.js glTF loader](https://threejs.org/docs/pages/GLTFLoader.html)
- **Vite** builds the web application. The downloadable build bundles the JavaScript, the selected 3D models, and their textures for local use. [Vite build guide](https://vite.dev/guide/build.html)

## 3D assets

The free KayKit Medieval Hexagon Pack supplies low-poly terrain, buildings, and props for the prototype. Use its existing models or recognizable props for the house, field, logging site, granary, and well. Record the source and CC0 license alongside the selected assets. [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) · [Asset preparation](https://github.com/MKovacik/Obzory/issues/3)

## Offline launch and saves

The downloaded prototype must open in a supported desktop browser on its first launch with networking disabled. Gameplay, asset loading, and saving run on the device without a server or database. The build must load the bundled models and textures when opened from disk. [Offline delivery and saves](https://github.com/MKovacik/Obzory/issues/9)

A versioned JSON save records the map, buildings, supplies, households, current season, work points, and random state, including events already shown to the player. Export and import support play from a local file. Autosave is available where the browser supports storage in that mode. Invalid or unsupported saves leave the current game intact.

Prototype verification includes first launch, saving, closing the browser, and restoring a game offline in clean profiles of desktop Chrome and Safari. [Playtest and verification](https://github.com/MKovacik/Obzory/issues/10)

## Later iOS release

Capacitor is the planned packaging route for iOS. It can reuse the web build and its bundled assets. Touch input for map controls is part of the web prototype. [Capacitor documentation](https://capacitorjs.com/docs/getting-started)
