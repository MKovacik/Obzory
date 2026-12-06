# Living settlements and production chains

This proposal makes the settlement's work visible on the map. A player should be able to follow a worker from a source to a destination and tell what the trip contributes. A busy sawmill should correspond to a planned or completed batch. An idle one should show whether it needs a worker, logs, or space for its output.

The player chooses what to build, whom to assign, which resources to protect, and where to expand. Workers repeat their assignments as seasons pass. The player can change the plan when demand, land, or supplies change. [Seasonal turns](game-design.md) · [Current workforce and forecasts](settlement-workforce.md)

## Forestry and timber

See [Seasonal timber production](timber-production.md) for the playable rules and starting values.

**Forest → timber yard → sawmill → construction.** The timber yard also supplies logs for heating.

| Step | Game rule | What the player sees and decides |
| --- | --- | --- |
| Grow | Each forest hex has a finite stock of standing timber. Trees recover slowly when a stand is rested. Assigning a forestry worker to replant speeds up future regrowth and takes that worker away from harvesting. | Mature trees, stumps, and saplings show the state of the stand. Inspection shows available timber and expected regrowth. The player can keep a nearby forest productive or harvest more now and plan for a leaner future season. |
| Cut | A staffed logging site harvests from an accessible stand each season. The job is bounded by the stand's remaining stock and the timber yard's available space. Manual gathering remains an emergency source and uses the same forest stock. | The job preview shows the stand it will use and the expected harvest. Workers go to that stand. A depleted stand or a full yard pauses the job and shows the reason. |
| Store and move | Logs go to a reachable timber yard with limited capacity. Start with a small yard at the homestead. Use the existing walkable map to check access and include transport in the logging or milling assignment. | A worker carrying a load has a visible origin and destination. Stacks reflect how much was delivered. The player chooses when to expand storage or build closer to woods and customers. |
| Process and use | A staffed sawmill turns delivered logs into construction planks. The seasonal plan sets aside logs for heating before deciding how much to mill. New construction consumes planks already in storage. | The forecast shows how many logs will be kept for fuel and how many planks will be ready next season. The player can use those planks in a visible build, such as a new house. |

For the first version, keep the forest hex's terrain identity while its tree cover changes. A sparse stand can recover in place. Tree regrowth, storage capacity, and worker output need playtest values. A fresh settlement starts with enough usable building material for its first steps and can gather fuel and survive its first winter while the sawmill is being established.

## Seasonal resolution and map activity

1. Read the current assignments, sources, routes, and available stock space. Use a stable rule to allocate a shared stand or yard when two jobs compete. Show any blocked job and the amount that can be delivered.
2. Resolve cutting and deliveries, reserve the required winter fuel, then process the remaining usable logs. Reduce forest stock only for wood that can be delivered. Resolve natural growth and replanting at the season boundary. Construction can use newly processed planks from the next season.
3. Use the same calculation for the forecast and the committed work. Show planned work while the player is choosing actions and record actual deliveries, harvest, processing, and consumption in the report. Incoming seasonal events can still change the closing balance.

The renderer uses the work plan or completed deliveries for its actors. A logging route can show a walk to the stand, work at the trees, and a loaded return to the yard. A still view can show the same state through highlighted sources and destinations, tree cover, stock piles, and job status. The seasonal rules determine the quantities independently of frame rate, camera position, and reduced motion. A visible actor may represent a whole crew as the city grows.

## Applying the pattern elsewhere

- **Food.** Follow grain from field to granary, mill, and bakery. Let foraging, fishing, and hunting supplement that chain according to the terrain and season. [Food production and winter reserves](food-production.md)
- **Stone.** Follow quarry stone to masonry and assign dressed stone to a specific civic project. The map can show where a project such as bank reinforcement will protect fields.
- **Larger towns.** Give the player ways to set reserves, staffing, and service priorities for groups of buildings. Preserve building-level status and let the player investigate a stalled chain from the map.

## First playtest

- From a fresh valley, prepare food and heat for winter while assigning the first two workers. Check that the player can recover from a poor starting plan with reachable wood and open storage.
- Compare intensive cutting with resting or planting in the same forest across several seasons. The next harvest preview, stock counts, and tree cover should tell the same story.
- Fill the yard, leave the sawmill unstaffed, and exercise an inaccessible route. The map and City should identify the bottleneck and show the result of removing it.
- Follow a batch to the yard and through the sawmill, then spend the resulting planks on a building. Check the season ledger, the resulting map state, and an exact save and reload.
- Import an older valley with wood on hand. Initialize forest stocks at their normal starting level and preserve the existing wood as a reserve usable for the same construction and heating costs until spent. Keep earlier reports readable and check that active construction options and winter preparedness survive migration.
