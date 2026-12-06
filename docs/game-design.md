# Game design

## Historical prototype

The player starts with a small settlement in a Central European valley. The first playable scene lets them build a house, establish a field, and reach the first season change. New valleys default to open-ended play. The optional two-winter challenge checks at the end of the second winter whether the settlement survived and became self-sufficient. Today and Future are planned modes. [Historical growth rules](settlement-growth.md)

## Seasonal turns

The year runs through spring, summer, autumn, and winter. The initial budget is six work points from spring through autumn and five in winter. Growing to two and three households and each level of the Town Hall can add one point. Gathering wood costs one point. Construction costs two to four points plus any required materials. [Work-point budgets and building rules](settlement-economy.md)

Spending the last point advances the season. The player can see in advance when an action will end the season and can also advance with points left over. The game accounts for the outgoing season's production and consumption, then restores work points for the next season. [Construction and economy](https://github.com/MKovacik/Obzory/issues/6) · [Seasonal cycle](https://github.com/MKovacik/Obzory/issues/7)

## Settlement economy

Historical mode tracks supplies and households. Open-ended valleys store grain from the autumn harvest so households can cook meals throughout the year. A homestead can grow into a village with a quarry, mills, and workshops, then become a township by building a market and Town Hall. Improved housing and a fully supplied winter help unlock the Town Hall upgrade that earns City status. Housing, winter reserves, seasonal production, and placement determine how quickly the settlement can grow. [Progression and production rules](settlement-economy.md) · [Grain and household meals](food-production.md)

Open-ended valleys store logs for heat and mill surplus logs into construction planks. The two-winter scenario uses a shared wood stock for both uses. A field near the river can provide a better harvest and face a greater risk of flooding. The two-winter scenario shows how household count and reserves contributed to the result. [Seasonal timber production](timber-production.md) · [Seasonal cycle](https://github.com/MKovacik/Obzory/issues/7)

The map shows the work that supplies the settlement. Forest management is the first example of how land, labor, transport, and storage can create a recurring decision. [Living settlements and production chains](living-settlements.md)

## Seasonal events

Each season change draws exactly three favorable and three adverse events. The season, terrain, and state of the settlement determine which events are eligible. General events fill any gaps in the draw. Events do not repeat within the same draw, and at most one is severe. The overview shows every effect and lets the player respond to one or two of the events. Loading a saved game preserves the existing draw and any pending choices. [Event rules](https://github.com/MKovacik/Obzory/issues/8)

## Map

The prototype starts with a 32 × 32 hex map. Each map has a wide, continuous river, meadows, forests, hills, and mountains. A lake is optional. The settlement starts on the west bank and needs a bridge to build on the east bank. The starting area has buildable land, fertile soil, access to wood, and a possible bridge crossing. A seed and generator version reproduce the terrain and starting location. [Map generation](https://github.com/MKovacik/Obzory/issues/4)

Deer and berry bushes appear in open areas beside woods. They are scenery for the current prototype. Foraging and hunting are proposals in the food design. [Food production and winter reserves](food-production.md)
