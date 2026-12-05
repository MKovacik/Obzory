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
