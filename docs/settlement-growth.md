# Historical growth from homestead to city

## Growth loop

A settlement develops by building housing and services, assigning workers, then proving that its seasonal economy can support more households. The next stage gives the player a new use for the economy they have built. Growth adds demand as well as capacity. More residents bring more workers and consume more food and winter fuel. A newly unlocked workshop still competes for those workers and supplies.

The design uses earned civic milestones, building upgrades in place, and production chains with visible dependencies. See the [growth research](research-settlement-growth.md) for comparative evidence and design inferences. See the [governance research](research-city-governance.md) for proposed policies, public finance, and district services.

| Settlement stage | Earned by | New decisions |
| --- | --- | --- |
| Homestead | Start with one household | Decide where to put food production and how to prepare for winter. |
| Village | Reach two households | Allocate labor among fields, quarrying, workshops, milling, and eventually trade. |
| Township | Build Town Hall I with at least three households and a market | Choose which buildings to upgrade and whether to spend reserves on denser housing. |
| City | Upgrade Town Hall II after meeting the housing, population, and winter milestones | Operate masonry and begin saving dressed stone for larger civic works. |
| Later city growth | Repeatable neighborhood development and optional city projects are proposed for future cycles | Choose which services to extend, how to fund them, and where to add land or increase density. |

The City overview exposes the requirements for the next milestone. An earned stage stays available even if a later season has a shortage. Current production, coverage, and reserves still respond to the shortage. Keeping the two concepts separate prevents the catalogue from disappearing after a setback.

## First playable cycle

1. Establish a village and build a well and market. Keep the existing quarry, workshop, mill, and market rules.
2. Upgrade a house to House II in place. The house admits one additional household once the usual food and season conditions are met. Housing capacity and occupied households are shown separately in City. At most one household arrives at a time outside winter when housing is available and at least five meals' worth of ready food or accessible grain remains after meals.
3. Keep at least one winter fully supplied with food and heat. A previously supplied winter counts. Raise four households and have at least one House II before paying for Town Hall II.
4. Upgrade the existing Town Hall. The settlement reaches City immediately and can build Masonry. The next work-point reset includes its added civic capacity.
5. Build and staff Masonry. Verify the inputs and output in City before committing the season and check the same movements in the report.

| Action | Work | Wood | Stone | Tools | Other requirements and result |
| --- | ---: | ---: | ---: | ---: | --- |
| House I to II | 3 | 3 | 2 | 0 | Existing House I, a built well, and a built market. Expands the house from one to two household slots on the same hex. |
| Town Hall I to II | 4 | 4 | 4 | 2 | Existing Town Hall I, four households, a completed House II, and at least one completed winter with meals and fuel fully supplied. Establishes City, unlocks Masonry, and adds one civic work point from the next season reset. |
| Build Masonry | 3 | 3 | 3 | 0 | City and a free meadow hex. Adds one worker slot. A staffed site outside winter uses two stone and one tool to make two dressed stone. |

Housing upgrades use existing construction work and material costs. The tile stays occupied and retains its identity in the inventory and save. An upgrade using the last work point follows the existing season confirmation, which includes the exact action and forecast. Upgrades and requirements are visible from the building in City and on the map.

Masonry uses stone produced by quarries and tools made by workshops. At season end the emergency market gets its normal opportunity to use one tool before the masonry sites operate. Where inputs run out, masonry sites take available supplies in ascending hex index order. City shows why each site is idle and the report has a dressed stone line. Dressed stone is a distinct stock reserved for future civic projects in this first cycle.

Town Hall I contributes one civic work point and Town Hall II two. Combined with the existing population bonus, the maximum budget becomes ten in spring, summer, and autumn, or nine in winter. Opening work budgets and the existing fuel and meal rules remain part of the balance.

## Proposed work budgets for larger towns

Keep the seasonal base of 6 work points, or 5 in winter. The second and third households already add one point each. Playtest additional points at 6, 10, and 16 households in open-ended play. With Town Hall II, those trial milestones would give 11, 12, and 13 work points outside winter and one fewer in winter. Show the next population milestone and when the new budget takes effect in City. Preserve the introductory challenge budget.

Households also add workers. Assigned workers repeat resource production, transport, and processing each season. Work points pay for player actions such as construction, upgrades, emergency gathering, and event responses. Growing a town should make several meaningful projects possible in a season. Compare points spent on those projects with points spent on repeated chores. At larger sizes, test district priorities and bulk controls alongside any further budget increases.

## Open-ended play

New valleys default to open-ended play. Seasons, incoming events, staffing, production, housing, and plans continue beyond the second winter and after promotion to City. A shortage is recorded and the player can recover in later seasons. The two-winter scenario remains a selectable introductory challenge with its original ending and separate save mode. Existing saves import into their original scenario rules.

The current valley has 32 × 32 hexes. The open-ended calendar and repeatable seasonal economy provide continued play on this map. The spatial growth roadmap starts with density and reuse of existing land, then adds bounded neighborhoods, and eventually adds explicit neighboring land expansion. Regional expansion needs its own map and save design so each new area has meaningful costs, access, and service demand.

A regional prototype should preserve the starting valley and derive new terrain from the world seed, region coordinates, and generator version. Persist discovered borders, construction, transport links, and other player changes. Generate terrain and coverage as needed. Resolve shared transfers in a stable order so the result agrees after an offline reload. Compare a compact valley with an expanded one before adding more tiers. Measure end-of-season time, save size, and the number of manual actions needed to recover from a disruption. Use those measurements to decide where districts, bulk controls, or automated priorities belong.

## Expanding the game after the first cycle

1. **Services and neighborhoods.** Prototype one locally visible staffed service. A fire ward can require workers and water access and reduce an existing seasonal risk for the homes it covers. Show its radius or reachable routes and expected effect before building. Add health and security only when each has a different decision and a clear scale boundary.
2. **Treasury and taxation.** Start with a simple seasonal levy and a small list of public costs. City should preview income, upkeep, remaining funds, and household consequences at each rate. A tax should fund a visible service and create an intelligible tradeoff with migration or local satisfaction.
3. **Mayor and council.** Treat the mayor as a civic responsibility the player exercises through one policy decision per term. Give policy choices a clear term, target, cost, and review in the seasonal flow. Add public priorities and reversible policies before considering factions or elections.
4. **Long runs and land.** Make industrial districts and neighborhood policies useful once the per-building controls become cumbersome. Provide optional repeatable projects and storage goals. Let logistics, route capacity, workforce competition, and service upkeep create new decisions as the city grows. Advance the calendar independently of project completion.

## Specifying a new mechanic

Record the player decision, prerequisites, costs, input and output, season and resolution order, effect on labor and other systems, player-facing preview, progression reward, and save migration. Include a repeatable scenario for the first successful use, one blocked attempt, and one mature-city use. A proposed unlock should justify the new option it gives the player or the constraint it introduces.

For this cycle, play the same valley through House II, four households, a supplied winter, Town Hall II, and the first masonry batch. Compare expansion through housing density with building another house. Verify delayed arrivals, a missed winter gate, zero worker availability, insufficient tools after the market, false confirmation cancellation, and saving after year two. Track the number of manual decisions required as the settlement grows before proposing district automation.
