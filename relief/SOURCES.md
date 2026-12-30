# Heights

`heights.bin` is made from the [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) of Mapzen, on AWS: zoom 5 of the `terrarium` tiles, turned into a map of 4096 × 2048 heights, about 10 km apart at the equator, in steps of 8 m. Each height is the mean of its area, so peaks are lower than their summit: Everest reaches 6.5 km.

They give the height of the rock, under the seas and under the ice. They stop at 85° north and south. The last 5 degrees around each pole are not measured: they are filled in from the edge to a rough height at the pole, -4261 m in the north and 50 m in the south.

## Attribution

- Mapzen
- ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and
  funded under National Science Foundation awards 1043681, 1559691, and 1542736;
- Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017;
- Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM)
  Österreich;
- Canada terrain data contains information licensed under the Open Government
  Licence – Canada;
- Europe terrain data produced using Copernicus data and information funded by the
  European Union - EU-DEM layers;
- Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration
- Mexico terrain data source: INEGI, Continental relief, 2016;
- New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New
  Zealand and the New Zealand Government (All rights reserved);
- Norway terrain data © Kartverket;
- United Kingdom terrain data © Environment Agency copyright and/or database right
  2015. All rights reserved;
- United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data
  courtesy of the U.S. Geological Survey.

# Plates

`plates.json` has the borders of the tectonic plates from [tectonicplates](https://github.com/fraxen/tectonicplates) by Hugo Ahlenius, Nordpil and Peter Bird, under the [Open Data Commons Attribution License](http://opendatacommons.org/licenses/by/1.0/), rounded to 0.01 degree. They were published by Peter Bird in _An updated digital model of plate boundaries_, 2003.
