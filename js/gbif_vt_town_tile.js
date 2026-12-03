//Map style with Vermont town outlines. hostConfig is gbifDataConfig.js's, whose appUrls give the server's folders.
export const townsBasemap = hostConfig => ({
  "version": 8,
  "name": "ESRI towns",
  "metadata": {
    "gb:reproject": false
  },
  "sources": {
    "outline": {
      "type": "geojson",
      "data": `${hostConfig.appUrls.leaflet}geojson/Polygon_VT_Town_Boundaries.geojson`,
    },
    "topo": {
      "type": "raster",
      "tiles": [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"
      ],
      "maxzoom": 20,
      "tileSize": 256,
      "attribution": "Tiles &copy; Esri"
    }
  },
  "layers": [
    {
      "id": "background",
      "paint": {
        "background-color": "#e5e9cd"
      },
      "type": "background"
    },
    {
      "id": "base-layer",
      "type": "raster",
      "source": "topo"
    },
    {
      "id": "geojson-layer",
      "type": "line",
      "source": "outline",
      "paint": {
        "line-color": "#00f",
        "line-width": 2
      }
    }
  ],
  "id": "esri-towns"
});
