# Historical playtest iterations

Five short scripted playtests compared the same decision before and after each change. The scenarios used seed 42, prepared saves, and offline Chrome.

| Iteration | Observed friction | Change and verification |
| --- | --- | --- |
| 1. Opening direction | A new homestead showed the same victory requirements before and after its first field. | The footer suggests sowing a field, then building a second house. The original scenario goal is available in City. |
| 2. Seasonal risk | With 1 food and 0 wood, the winter confirmation gave no indication of the shortages. | The confirmation shows 1 food and 2 wood missing before commitment. A last-point gather action is included in the projection. Canceling leaves the save and work points intact. |
| 3. Storage | A 20-food harvest lost only 1 food without a granary. | That harvest loses 3 food without a granary and 0 with one. Loss grows with yield and is capped at 3. Prior reports keep their recorded losses. |
| 4. Watermill siting | Two sites covering a different number of fields showed identical previews. | The selected site now shows its extra harvest. The checked sites give 2 or 4 additional food. An overlapping mill shows that the fields already have coverage. |
| 5. Event decisions | Closing the report hid the remaining response, and the season could end without a reminder. | Report shows the remaining response count. The confirmation warns about decisions that would expire. Taking a response with the last work point excludes that response from the warning. |

The full Township scenario remains achievable within two winters. Existing construction controls, reports, and save imports continue through the same offline game flow. [Implementation tracker](https://github.com/MKovacik/Obzory/issues/32)

## First City cycle

An offline Chrome run from a fresh open-ended valley on seed `42` reached City in year two and made its first dressed stone in year three. This route was recorded on map version 1 before bridges. The current [growth test](../test/growth.test.mjs) uses a west-bank route. Hex labels use the coordinates below. All wood gathering in the original run uses the forest at `(6, 14)`.

| Season | Decisions and observed result |
| --- | --- |
| Spring and summer, year 1 | Sow fields at `(4, 16)` and `(7, 17)`, and build a house at `(4, 15)`. Once the second household arrives, build quarries at `(19, 13)` and `(20, 13)` and gather wood twice. |
| Autumn and winter, year 1 | Release the second quarry worker so the new workshop can operate. Build the workshop at `(4, 13)`, the well at `(5, 16)`, and a house at `(5, 14)`. In winter, gather twice and build the market at `(5, 12)`. Restaff the quarry and release the market worker to reserve tools. Gather twice again. |
| Spring and summer, year 2 | Upgrade the starting house at `(5, 15)`, sow a third field at `(4, 18)`, and gather twice. Capacity increases from three to four immediately. The fourth household arrives with the next season. In summer, build the Town Hall at `(3, 13)` and gather twice. |
| Autumn and winter, year 2 | Gather wood five times in autumn to leave four work points. Cancel the Town Hall II confirmation and check that the stage and budget stay the same. Confirm the upgrade to reach City and start winter with nine work points. Build Masonry at `(2, 13)` and gather twice more. Masonry is idle until spring. |
| Spring, year 3 | City forecasts two dressed stone with a staffed Masonry, zero without a worker, and two again after reassigning one. The report records `+2` and storage holds two. Export and import agree on the upgraded buildings, assignments, stock, and calendar. |

A separate run on seed `21` recovered from a food or fuel shortage in the second winter. It saved and reloaded in year three, planted a field, recovered its harvest, and reached year four after a fully supplied winter. Chrome at 360 × 640 with touch also verified the two-winter challenge selection, blocked upgrade explanations, an in-place Town Hall upgrade, and imports of earlier saves. [Growth issues](https://github.com/MKovacik/Obzory/issues/41) · [Building upgrades](https://github.com/MKovacik/Obzory/issues/42) · [Masonry](https://github.com/MKovacik/Obzory/issues/43)
