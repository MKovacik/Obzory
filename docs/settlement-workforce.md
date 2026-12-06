# Settlement workforce

## Assigning workers

Each household provides two workers. A productive building has one slot. Open **City** and assign a free worker or release the worker currently assigned to that building. Each change applies immediately to the seasonal forecast and can be reversed until the season ends. Assignments use neither work points nor supplies. Construction still uses its usual work points and materials.

Choose **Move worker** on an occupied building to transfer its worker directly to an empty slot. The dialog compares both buildings' inputs and output and the settlement's projected reserves before the move. A single confirmation changes both assignments. The total assigned count stays constant, so a transfer also works when everyone is assigned.

A newly built productive site gets one available worker if the settlement has room in its worker pool. The site opens unstaffed when everyone is already assigned. New households increase the pool at the next season reset. Assignments carry over between seasons, including winter. Idle buildings keep their workers until the player releases or moves them. A finished scenario preserves its last assignments for inspection.

## Work by building

| Building | Effect of assigning one worker |
| --- | --- |
| Field | Harvests 8 grain in open-ended play or 8 food in the two-winter challenge, rising to 10 by a river. Staffed fields in open-ended play deliver to reachable storage. Fields are sown in spring, and crops need a worker at the autumn harvest. |
| Logging site | Harvests from a finite nearby stand for storage, or replants it. In the two-winter challenge, staff instead boost manual gathering within two hexes. |
| Sawmill | In open-ended play, turns 2 delivered logs into 3 planks when the heating reserve is covered. |
| Quarry | Produces 2 stone at the end of each season outside winter. |
| Watermill | Adds 2 food to each adjacent staffed, sown field at harvest. The benefit applies once per field. When several staffed mills cover the same field, its bonus is credited to the mill on the lowest hex index. |
| Workshop | Converts 1 wood and 1 stone into 1 tool outside winter if inputs are available. Stone from the current season's quarries is available immediately. Workshops use available inputs in hex index order. |
| Market | Trades 1 tool for 4 food when projected food before meals is below 4 per household and a tool is available. It can use a tool made in the current season and can trade in winter. |
| Masonry | Converts 2 stone and 1 tool into 2 dressed stone outside winter, after the market has a chance to trade. Sites use the remaining supplies in hex index order. |

Housing, storage protection, well protection, and the Town Hall's work-point bonus are passive benefits. These buildings have no staffing slot. Upgrading a house adds capacity for one household on the same hex. [Building upgrade rules](settlement-growth.md)

## Reading the forecast

The current-season forecast in **City** shows stock produced, stock used, and projected closing reserves for every resource. Inputs, spoilage, meals, and winter heating all count toward stock used. Per-building lines show the production and inputs the current plan supports. A field's base harvest is credited to the field and the extra food to its mill. The forecast and the season report use the same production resolver. The final confirmation also reflects the cost and effect of any last-point action. New events can change the reserves recorded in the report once the season advances.

For example, assigning a quarry worker can produce 2 stone. With one staffed workshop and enough wood, that stone can enable the workshop to use 1 stone and 1 wood to make 1 tool. The combined forecast shows 2 stone made, 1 stone used, and 1 tool made before any trade. Releasing a worker can change multiple buildings' forecasts when their production depends on each other.

The map uses a limited number of workers to show activity at staffed sites. A farm worker tends a sown field outside winter. Active work sites may have someone working nearby or moving a load when a suitable route connects them. The animation reflects the plan, while production takes place when the season resolves.

## Saved games

Versions 3 onward include assignments. Versions 1 and 2 import with the same stocks, season, work points, and recorded reports. In those two formats, the initial staffing plan assigns fields first, then one quarry, workshop, market, watermill, and logging site in that order where available. Any remaining workers fill the remaining sites in the same order. Sites of the same type use ascending hex index. Once imported, assignments can be adjusted in **City** like any other save.
