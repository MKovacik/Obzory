# Food production and winter reserves

Fields, grain storage, and household cooking form the first playable food chain in open-ended Historical valleys. Later proposals add flour, bread, and supplemental food from forests and waterways. [Living settlements and production chains](living-settlements.md)

## Playable grain and meals

1. Fields sown in spring produce grain at the end of autumn when staffed. Location and the existing watermill harvest bonus still affect yield. The forecast shows how much each field can harvest and where it can be delivered.
2. The first home provides a pantry with room for 12 grain. A granary costs 3 work points and 4 planks and stores up to 20 grain. Fields need a route to a grain store. A harvest can use multiple reachable stores. Harvest that cannot be delivered or fit into reachable storage is lost. Workers carry sacks along the delivery paths shown by the plan.
3. Use ready food for meals first, prioritizing homes that have no route to a grain store. Households then cook one stored grain into one meal when a delivery is possible. Winter still requires two meals per household. City shows accessible reserves and how much grain the cookery plan uses. The autumn confirmation forecasts how many winter meals are covered before incoming events. The season report records harvest, deliveries, loss, and cooking separately.

Fresh open-ended valleys start with 9 ready food and 2 grain in the pantry. The emergency market can trade when reserves fall below four meals per household or when local deliveries cannot cover this season's meals. The delivery plan can send a batch to another reachable store or draw grain for meals from a different one to serve more deliveries. A stock loss can affect grain after ready food is exhausted. Reports show actual losses and preserve the original balances of older saves. The two-winter challenge keeps its introductory food rules. [Grain and household meals issue](https://github.com/MKovacik/Obzory/issues/49)

## Proposed flour and bread chain

**Field → granary → mill → bakery → households.** Each step should give the player a reason to consider where it belongs and who works there.

| Step | Proposed rules | Visible on the map |
| --- | --- | --- |
| Field | Sow in spring. Staff fields for the autumn harvest. Location affects yield and exposure to seasonal events. The harvest produces grain that can supply meals through the following year. | Show sown, growing, and harvested fields. Take grain from the field to a reachable granary. |
| Granary | Store grain across seasons with limited capacity. Start with a small stock at the homestead. Show how much of the harvest can be stored and how much is exposed to loss. Expand when additional harvest justifies the space and building cost. | Show incoming sacks and whether the store has room. Selecting the granary reveals the fields it can serve. |
| Mill | Give a staffed mill grain from nearby storage and produce flour. A watermill uses river access and has a throughput limit. Preserve a clear route between the store, mill, and bakery. Flour can wait for an available baker. | Show grain deliveries, grinding work, and flour departing for the bakery. Show the limit or missing input when the mill is idle. |
| Bakery | A staffed bakery uses flour and firewood to make bread. Reserve the fuel needed for winter heating first. Milling and baking should provide more meals per unit of grain in return for labor, fuel, and buildings. | Show flour and fuel arriving and bread leaving for homes. Smoke and work at the bakery indicate a planned or completed batch. |

Households can prepare simple meals from stored grain. That supports the first winter and provides a fallback when a mill or bakery stops. Adding the full chain should increase food available from the same fields when the settlement can staff it and cover its fuel. Keep enough seasonal grain in storage for basic meals and show what the next milling batch will use. Tune the yields so building another field, expanding storage, or improving processing can each make sense in a different valley.

## Food sources shaped by the valley

| Source | Role in the food economy | Map activity and tradeoff |
| --- | --- | --- |
| Forest foragers | A staffed gathering hut brings in berries and other forest foods during the growing season. It can help a new settlement before its first harvest or during a lean summer. | Follow workers to productive woodland patches. Heavy clearing can reduce their supply, so keeping some mature woodland near town has value. |
| Fishers | A staffed fishery provides food from an accessible river or lake. Its normal catch can bridge the gap between harvests. Show when seasonal water conditions or fishing pressure make a location less productive. | People work along the bank and carry the catch to storage. The player chooses which water to use and when to give a fishing ground time to recover. |
| Hunters | A staffed hunting lodge provides an occasional larger delivery from nearby wildlife habitat. The sustainable catch depends on the state of that area. Resting the area allows recovery over several seasons. | Show available hunting grounds, workers going out and returning with supplies, and changes in wildlife abundance. The player decides whether to take a larger catch now or preserve supply for later. |

For the first version, these foods can count toward the same household meals. Track the source of each delivery so the forecast and report explain which jobs fed the settlement. Allocate shared forage, fishing, and wildlife supply across workplaces using the same area. A second workplace can use spare supply or serve another area. Add separate stocks, drying, or smoking when storing and preserving a particular food becomes a useful decision. Every valley should support a viable opening and at least one source of supplemental food. Local terrain and seasons can favor different combinations.

## Seasonal planning and shortages

Preview harvest and deliveries, storage space, grain and firewood reserves, processing, and meals in that order. The player should be able to answer whether to assign a worker to the mill or to food gathering before advancing. Each transfer needs a source, a destination, and space for its output. Leave inputs in storage when a job cannot complete. The emergency market can cover part of the predicted shortfall after local production. Show its use of tools alongside the remaining meal shortage or surplus.

When a mill stops, City should show whether the settlement can still feed itself from grain, bread already stored, or direct food sources. When a forest is harvested or an autumn crop is lost, the food forecast should show the consequence in the same terms. Changes to map conditions, stocks, and deliveries should agree after the season and after reloading the save. Animation follows the recorded jobs and does not change their outcome.

## Proposed first playable cycle

1. Follow one autumn harvest into finite grain storage and through milling and baking. Verify that bread is used for meals and households can also get through winter on grain and other food.
2. Add foraging as a second way to feed households. Compare a woodland start and a farming start. Test where to put the first worker, where to store food, and whether to conserve nearby forest despite demand for construction timber.
3. Add fishing and hunting in separate passes. Check that they create different choices across map seeds and seasons, and that recovery rules are visible before the player overuses a source.

Playtest a full granary, a mill with no worker, a bakery waiting for fuel, and an import with existing food stores and partially prepared winter supplies. Use the same valley to compare the additional meals gained from a bakery with those gained from expanding a farm or staffing an alternative food source. Keep earlier saves' food available for meals during migration and preserve their recorded reports. Costs, yields, and recovery times need playtest values.
