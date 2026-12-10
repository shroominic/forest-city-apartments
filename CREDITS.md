# Credits and data licences

This file covers the third-party data and pictures in this repository. It gives no licence for the project's own code
or pictures: no licence has been chosen yet, so all rights to them are reserved.

## Map data (inputs in `data/` and `attempts/`, results in `public/data/`)

| Data | Provider and licence |
|---|---|
| Roads, coast, land use, names, footprints | (c) OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright) |
| Building footprints and heights (`attempts/buildings/out/buildings.geojson`) | A combined database from [Overture Maps Foundation](https://overturemaps.org) (ODbL; includes Esri Community Maps and Microsoft data), [Google Open Buildings](https://sites.research.google/open-buildings/) (CC BY 4.0 / ODbL), [Microsoft Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) (ODbL) and [3D-GloBFP](https://zenodo.org/records/11319912) (CC BY 4.0). Treat the combined file as ODbL. |
| Land cover | (c) [ESA WorldCover 2021](https://esa-worldcover.org) (CC BY 4.0) |
| Canopy height | [Meta and World Resources Institute](https://registry.opendata.aws/dataforgood-fb-forests/) (CC BY 4.0) |
| Elevation | Copernicus DEM GLO-30: (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved |
| Sea floor | NOAA NCEI ETOPO 2022 |
| Satellite imagery | Contains modified Copernicus Sentinel data 2025-2026; Landsat 8 courtesy of the U.S. Geological Survey |
| World coastline in the flight map | [world-atlas](https://github.com/topojson/world-atlas) / Natural Earth (public domain) |

Buildings, facades, trees, water and other scenery in the 3D view are an illustration, not a survey.

## Apartment explorer

The apartment layer uses Island 1 footprints from © OpenStreetMap contributors, available under the [ODbL](https://www.openstreetmap.org/copyright). The [generated footprints](src/apartments/footprints.json) and [generator](scripts/build_apartment_plans.py) are available in this fork.

Typical-floor counts, design series and reference sizes come from the 2017 Country Garden Pacificview Forest City floor-plan brochure. The [block records](src/apartments/published-plates.json) link to the source for each design. The registered stack positions cover [Ataraxia Park](src/apartments/stack-positions.json), [Starview Bay](src/apartments/starview-stacks.json), [Regalia Park](src/apartments/regalia-stacks.json), and [Cerulean Bay and Nigella Park](src/apartments/coastal-stacks.json). The 3D interiors use room arrangements from Country Garden Pacificview’s floor-plan and luxury residence brochures. The source link for each typical interior is stored with its measured data. [Residence Floor Plans](https://forestcity-mm2h.com/wp-content/uploads/2026/08/Residence20Floor20Plans.pdf) · [Luxury Residence Brochure](https://forestcity-mm2h.com/wp-content/uploads/2026/08/Luxury20Residence20Brochure.pdf)

## Software

[three.js](https://github.com/mrdoob/three.js) (MIT) and the packages in `package.json`, each under its own licence.

## Photos from Wikimedia Commons

Used under their licences. The site shows cropped or resized copies in `public/media/` (CC BY-SA copies stay CC BY-SA).

| File | Author | Licence | Source |
|---|---|---|---|
| `201905_forest_city_johor_in_development.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201905_Forest_City,_Johor_in_development.jpg) |
| `201906_carnelian_tower_forest_city_johor_in_construction.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Carnelian_Tower,_Forest_City,_Johor,_in_construction.jpg) |
| `201906_carnelian_tower_forest_city_johor_in_construction_02.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Carnelian_Tower,_Forest_City,_Johor,_in_construction_02.jpg) |
| `201906_commercial_street_of_forest_city_johor_01.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Commercial_street_of_Forest_City,_Johor_01.jpg) |
| `201906_commercial_street_of_forest_city_johor_02.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Commercial_street_of_Forest_City,_Johor_02.jpg) |
| `201906_forest_city_golf_hotel_johor.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Forest_City_Golf_Hotel,_Johor.jpg) |
| `201906_forest_city_golf_hotel_johor_04.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Forest_City_Golf_Hotel,_Johor_04.jpg) |
| `201906_forest_city_golf_hotel_johor_05.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Forest_City_Golf_Hotel,_Johor_05.jpg) |
| `201906_forest_city_golf_hotel_johor_06.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Forest_City_Golf_Hotel,_Johor_06.jpg) |
| `201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_10.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_10.jpg) |
| `201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_12.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_12.jpg) |
| `201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_15.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_15.jpg) |
| `201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_17.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_17.jpg) |
| `201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_6.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_6.jpg) |
| `201906_garden_and_beach_outside_of_marina_hotel_forest_city_johor_7.jpg` | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_7.jpg) |
| `carnelian_tower_forest_city_cropped.jpg` | YankeeHo | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Carnelian_Tower,_Forest_City_(cropped).jpg) |
| `forest_city_220308_01.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_(220308)_01.jpg) |
| `forest_city_220308_05.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_(220308)_05.jpg) |
| `forest_city_beach_231031.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_beach_(231031).jpg) |
| `forest_city_chongkian.jpg` | Chongkian | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City.jpg) |
| `forest_city_commercial_street.jpg` | Chongkian | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_Commercial_Street.jpg) |
| `forest_city_cropped.jpg` | Chongkian | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_(cropped).jpg) |
| `forest_city_day_view.jpg` | YankeeHo | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_day_view.jpg) |
| `forest_city_johor_1.jpg` | Slleong | [CC0](http://creativecommons.org/publicdomain/zero/1.0/deed.en) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_Johor_1.jpg) |
| `forest_city_johor_231031_01.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City,_Johor_(231031)_01.jpg) |
| `forest_city_johor_231031_06.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City,_Johor_(231031)_06.jpg) |
| `forest_city_johor_231031_12.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City,_Johor_(231031)_12.jpg) |
| `forest_city_johor_231031_15.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City,_Johor_(231031)_15.jpg) |
| `forest_city_johor_231031_16.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City,_Johor_(231031)_16.jpg) |
| `forest_city_night_view.jpg` | YankeeHo | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_night_view.jpg) |
| `forest_city_phoenix_international_marina_hotel.jpg` | Chongkian | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_Phoenix_International_Marina_Hotel.jpg) |
| `forest_city_santhiran91.jpg` | Santhiran91 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:FOREST_CITY.jpg) |
| `forest_city_street_view.jpg` | sukri-samsudin Recorded at: 27 May 2020 06:42 Coordinate: 1.341981, 103.589908 Platform: Android | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_street_view.jpg) |
| `forest_city_water_park.jpg` | Chongkian | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_Water_Park.jpg) |
| `forest_city_water_park_231031_01.jpg` | *angys* | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Forest_City_Water_Park_(231031)_01.jpg) |
| `indo_serimaju_duty_free_shop_forest_city.jpg` | Encik Tekateki | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Indo_Serimaju_Duty_Free_Shop,_Forest_City.jpg) |
| `malaysia_singapore_second_link_bridge.jpg` | Nigos | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Malaysia-Singapore_Second_Link_bridge.jpg) |
| `malaysia_singapore_second_link_linkedua.jpg` | No machine-readable author provided. Calvin Teo assumed (based on copyright claims). | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5) | [source](https://commons.wikimedia.org/wiki/File:Malaysia-Singapore_Second_Link_Linkedua.jpg) |
| `marina_hotel_forest_city.jpg` | Encik Tekateki | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Marina_Hotel,_Forest_City.jpg) |
| `raffles_marina_lighthouse_with_tuas_second_link_in_background.jpg` | Wzhkevin | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [source](https://commons.wikimedia.org/wiki/File:Raffles_Marina_Lighthouse_with_Tuas_Second_Link_in_background.jpg) |
| `secondlink_bridge.jpg` | mailer_diablo | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [source](https://commons.wikimedia.org/wiki/File:SecondLink-Bridge.JPG) |
| `singapore_panoramio_228.jpg` | Андрей Бобровский | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) | [source](https://commons.wikimedia.org/wiki/File:Singapore_-_panoramio_(228).jpg) |
| `sultan_abu_bakar_check_point_tanjung_kupang.jpg` | Johnwxh30 at English Wikipedia | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | [source](https://commons.wikimedia.org/wiki/File:Sultan_Abu_Bakar_Check_point,_Tanjung_Kupang.jpg) |
| `the_second_link_connecting_singapore_and_johor_malaysia.jpg` | mohamed.shaaz | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [source](https://commons.wikimedia.org/wiki/File:The_Second_Link_connecting_Singapore_and_Johor,_Malaysia.jpg) |
| `tuas_second_link.jpg` | Terence Ong | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5) | [source](https://commons.wikimedia.org/wiki/File:Tuas_Second_Link.JPG) |

## The same photos as shown on the site

| Name in `public/media/` | Credit |
|---|---|
| `beach.jpg` | [Jonashtand, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_17.jpg) |
| `beach-deck.jpg` | [Jonashtand, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_10.jpg) |
| `beach-view.jpg` | [Jonashtand, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_12.jpg) |
| `checkpoint.jpg` | [Johnwxh30 at English Wikipedia, Public domain, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Sultan_Abu_Bakar_Check_point,_Tanjung_Kupang.jpg) |
| `garden.jpg` | [Santhiran91, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:FOREST_CITY.jpg) |
| `hotel-front.jpg` | [Chongkian, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Forest_City_Phoenix_International_Marina_Hotel.jpg) |
| `hotel-garden.jpg` | [Jonashtand, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:201906_Garden_and_beach_outside_of_Marina_Hotel,_Forest_City,_Johor_15.jpg) |
| `island.jpg` | [YankeeHo, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Forest_City_day_view.jpg) |
| `pool.jpg` | [Chongkian, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Forest_City_Water_Park.jpg) |
| `second-link.jpg` | [No machine-readable author provided. Calvin Teo assumed (based on copyright claims)., CC BY-SA 2.5, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Malaysia-Singapore_Second_Link_Linkedua.jpg) |
| `shops.jpg` | [Chongkian, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Forest_City_Commercial_Street.jpg) |
| `shops-inside.jpg` | [Jonashtand, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:201906_Commercial_street_of_Forest_City,_Johor_02.jpg) |
| `skyline.jpg` | [Slleong, CC0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Forest_City_Johor_1.jpg) |
| `towers.jpg` | [sukri-samsudin Recorded at: 27 May 2020 06:42 Coordinate: 1.341981, 103.589908 Platform: Android, CC BY-SA 4.0, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Forest_City_street_view.jpg) |
