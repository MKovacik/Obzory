# Settlement growth research

This comparison covers civic milestones, building upgrades, housing and services, land expansion, and management in long-running settlements. The sources are developer guides, release notes, and design diaries. They document particular mechanics and their intended tradeoffs. The Obzory proposals are inferences to test in its turn-based economy. The playable rules and timings are recorded in [Historical growth from homestead to city](settlement-growth.md).

## Comparable mechanics

### Farthest Frontier — civic tiers and household conditions

Crate's guide describes a Town Center that advances after the player reaches a population threshold and builds prerequisite structures. Higher Town Center tiers unlock buildings and upgrades. Homes have their own desirability and goods requirements, and better housing can increase residential capacity. Building panels expose work slots, output, and upgrade requirements. [Crate's buildings guide](https://www.farthestfrontier.com/guide/gameplay/buildings/)

**Obzory implication.** Use a Town Hall upgrade to recognize a functioning settlement. Check occupied households, an upgraded house, and a supplied winter. Show those conditions together in City, plus the work and supplies to pay. Keep available housing separate from population so the player can see why building an empty home leaves the milestone incomplete.

### Foundation — density and local urban services

Polymorph's 1.0 release notes identify separate residential density and quality tiers. Medium-density homes need consistent patrol coverage, and paving roads helps satisfy higher-tier housing requirements. The release also gives estate progression different emphases, including taxation and trade relations. [Polymorph's 1.0 release notes](https://www.polymorph.games/foundation/news/2025/01/31/foundation-full-release/)

**Obzory implication.** House II turns the same hex into space for another household. Extra housing still consumes land, so the two choices can compete. A later density level could require a local service. Put reachable homes and the staffing cost on the map before construction so the player can choose where to concentrate improvements. Introduce spatial coverage once players understand the first settlement-wide service gates.

### Anno 1800 and Anno 117 — needs and supply choices

Ubisoft's Anno 1800 guide shows how meeting residence needs allows household upgrades and why the earlier workforce remains important after promotion. Anno 117 explains how different goods can meet the same need category and give different population or income benefits. In its early Latium example, either sardines or porridge helps reach the food requirement. The residence panel exposes the categories and the contribution from each good. [Anno 1800 starter guide](https://news.ubisoft.com/en-ca/article/6z7wAll2mXTdQtp79h2B2x/anno-1800-console-edition-4-tips-for-getting-started), [Anno 117 starter guide](https://www.anno-union.com/getting-started-in-anno-117-pax-romana/), [Anno 117 needs diary](https://www.anno-union.com/devblog-fulfil-needs-your-way/)

**Obzory implication.** Keep quarries, workshops, farms, and markets relevant after promotion. Tools used in masonry are also useful for construction and emergency trade. That makes staffing and reserving materials part of planning a season. When advanced household needs are added, test two ways to meet the same requirement. For example, a river seed and an agricultural seed could support different food chains. Each route needs an advantage, a cost, and a way to handle a shortage.

### Cities: Skylines II — specialisation, land and district control

Colossal Order's feature diaries pair broad milestones with development points that let players choose the order of service specialisation. Districts can have their own policies or service assignments. The map expansion panel shows the resources, buildable area, and purchase cost of a candidate tile. An Economy 2.0 diary later introduced recurring costs for purchased land as a pacing tool. [Game progression diary](https://www.paradoxinteractive.com/games/cities-skylines-ii/features/game-progression), [City services and districts diary](https://www.paradoxinteractive.com/games/cities-skylines-ii/features/city-services-districts-policies), [Maps and themes diary](https://www.paradoxinteractive.com/games/cities-skylines-ii/features/maps-themes), [Tile upkeep diary](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/tile-upkeep-explained)

**Obzory implication.** A civic tier gives the player a basic capability. Subsequent public investments can choose how to extend it. Show the land, access, and upkeep consequences of a future expansion before committing. District-level priorities become useful when it takes too many actions to preserve food reserves or restore public services after a seasonal change. Keep the individual building controls for exceptions and diagnosis.

### Timberborn — recurring pressure and projects that permit continued play

Mechanistry describes a sandbox built around managing recurring drought and contaminated water. Its Update 6 introduced Wonders with a completion screen and the option to keep playing. The 1.0 automation tools can pause buildings based on triggers, including when inputs must be reserved for more important work. [Mechanistry's Steam product page](https://store.steampowered.com/app/1062090/Timberborn/), [Wonders of Water release notes](https://steamcommunity.com/games/1062090/announcements/detail/4617965876718311949), [Timberborn 1.0 release notes](https://steamcommunity.com/games/1062090/announcements/detail/526491913334818796)

**Obzory implication.** Let players keep managing their valley after a city milestone or a later public project. Recurring winter stocks, workforce limits, and production inputs should still give them decisions. If mature cities need relief from repeated transfers, prototype a visible reserve or priority rule that leaves players in control of which work can pause. Add a way to inspect why a priority rule took effect in the forecast.

## Design choices for long-running cities

| Decision | Required information | Tradeoff to preserve |
| --- | --- | --- |
| Upgrade a house or build another | Current and resulting capacity, work, materials, occupancy, and next possible arrival | Give up scarce materials for density or use another viable hex. |
| Upgrade the Town Hall this season | Exact prerequisites, progress toward them, costs, and the next season's work budget | Spend reserves on an increasing set of options or keep them for seasonal resilience. |
| Staff the first masonry site | Inputs available after higher-priority uses and the output with and without a worker | Use a worker and feedstock now or preserve them for food, heat, trade, or housing. |
| Add later service or territory | Coverage, access, staffing, expected upkeep, and effects on households | Increase density and make use of existing services or fund wider coverage with more land. |

The calendar can continue on a finite map. Density and reuse extend the life of the starting valley. Neighboring territory, with access requirements and recurring costs, would add a separate decision about scale. Optional projects can create medium-term goals and consume surplus materials while seasonal risks continue. A proposed new tier or project should add a choice about land, labor, supply, or public services that the player could reasonably answer in more than one way.

## Playtest questions

| Scenario | Evidence to collect |
| --- | --- |
| First promotion from homestead to city | Can the player identify the next requirement from City? Record seasons to Township and City, the main blocker in each, and unplanned seasonal transitions. Verify an empty House II does not count as a new household and an undersupplied winter does not count as a supplied one. |
| Low-stone valley versus a valley with easy quarry access | Is the wait for House II meaningful in both? Compare expanding onto a second hex with upgrading in place. Record supply shortages, spare work, and seasons until the fourth household arrives. |
| First masonry batch with constrained tools | Before advancing, can the player tell whether trade or masonry will get the available tool? Compare the city forecast, actual inventory delta, and report when labor or any input is short. |
| Play past the introductory ending and city milestone | Save and reload after year two, then simulate a long run with both surplus and shortages. Check repeatable seasonal reports, recoverability after shortages, and milestones that remain earned. |
| Several workshops and later neighborhood services | Count manual assignments or transfers needed to handle one seasonal disruption. Prototype reserve thresholds or district priorities if this effort scales with identical buildings. Compare actions saved and the player's ability to explain any idle site. |
