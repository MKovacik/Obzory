# Game design

## Historical prototype

The player starts with a small settlement in a Central European valley. The first playable scene lets them build a house, establish a field, and reach the first season change. The full prototype spans two in-game years and checks after the second winter whether the settlement survived and became self-sufficient. The longer-term game follows the settlement from village to town and eventually to a city. Today and Future are planned modes. [Prototype scope](https://github.com/MKovacik/Obzory/issues/1)

## Seasonal turns

The year runs through spring, summer, autumn, and winter. Each season gives the player a budget of work points. The prototype starts with six. Initial costs are one point to gather wood, two to establish a field, and three plus wood to build a granary.

Spending the last point advances the season. The player can see in advance when an action will end the season and can also advance with points left over. The game accounts for the outgoing season's production and consumption, then restores work points for the next season. [Construction and economy](https://github.com/MKovacik/Obzory/issues/6) · [Seasonal cycle](https://github.com/MKovacik/Obzory/issues/7)

## Settlement economy

The prototype tracks food, wood, and households. Houses provide space for new households if enough food is available. Fields sown in spring produce food in autumn, a granary protects some of the stored supplies, and a logging site gathers wood from a nearby forest. A well can reduce the effects of drought.

Wood is both a building material and winter fuel. A field near the river can provide a better harvest and face a greater risk of flooding. At the end of the prototype, the player can see how occupied houses and reserves of food and wood contributed to the result. [Construction and economy](https://github.com/MKovacik/Obzory/issues/6) · [Seasonal cycle](https://github.com/MKovacik/Obzory/issues/7)

## Seasonal events

Each season change draws exactly three favorable and three adverse events. The season, terrain, and state of the settlement determine which events are eligible. General events fill any gaps in the draw. Events do not repeat within the same draw, and at most one is severe. The overview shows every effect and lets the player respond to one or two of the events. Loading a saved game preserves the existing draw and any pending choices. [Event rules](https://github.com/MKovacik/Obzory/issues/8)

## Map

The prototype starts with a 32 × 32 hex map. Each map has a continuous river, meadows, forests, hills, and mountains. A lake is optional. The starting area needs buildable land, fertile soil, and access to wood. Different resource layouts should encourage different opening decisions. A seed and generator version reproduce the terrain and starting location. [Map generation](https://github.com/MKovacik/Obzory/issues/4)
