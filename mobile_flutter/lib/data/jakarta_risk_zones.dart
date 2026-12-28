import 'dart:convert';

enum MapBasemap { dark, city, satellite }

extension MapBasemapExt on MapBasemap {
  String get label => switch (this) {
        MapBasemap.dark => 'Gelap',
        MapBasemap.city => 'Kota',
        MapBasemap.satellite => 'Satelit',
      };

  String get styleString => switch (this) {
        MapBasemap.dark => 'https://tiles.openfreemap.org/styles/dark',
        MapBasemap.city => 'https://tiles.openfreemap.org/styles/liberty',
        MapBasemap.satellite => jsonEncode({
            'version': 8,
            'sources': {
              'esri-satellite': {
                'type': 'raster',
                'tiles': [
                  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                ],
                'tileSize': 256,
                'attribution': '© Esri World Imagery',
                'maxzoom': 18,
              },
            },
            'layers': [
              {
                'id': 'esri-satellite-layer',
                'type': 'raster',
                'source': 'esri-satellite',
                'minzoom': 0,
                'maxzoom': 19,
              },
            ],
          }),
      };
}

Map<String, dynamic> buildJakartaRiskZonesGeoJson() {
  return {
    'type': 'FeatureCollection',
    'features': [
      {
        'type': 'Feature',
        'properties': {
          'id': 'jakut-rob-pesisir',
          'nama_zona': 'Pesisir Utara & Muara Angke – Penjaringan',
          '_fillColor': '#ef4444',
          '_strokeColor': '#ef4444',
          '_opacity': 0.24,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [
            [
              [106.755, -6.105],
              [106.835, -6.102],
              [106.865, -6.122],
              [106.845, -6.142],
              [106.765, -6.136],
              [106.755, -6.105],
            ],
          ],
        },
      },
      {
        'type': 'Feature',
        'properties': {
          'id': 'jakut-kelapa-gading',
          'nama_zona': 'Sunter – Kelapa Gading – Cilincing',
          '_fillColor': '#ef4444',
          '_strokeColor': '#ef4444',
          '_opacity': 0.24,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [
            [
              [106.875, -6.115],
              [106.955, -6.118],
              [106.962, -6.168],
              [106.882, -6.172],
              [106.875, -6.115],
            ],
          ],
        },
      },
      {
        'type': 'Feature',
        'properties': {
          'id': 'jakbar-cengkareng',
          'nama_zona': 'Cengkareng – Rawa Buaya – Pesing',
          '_fillColor': '#ef4444',
          '_strokeColor': '#ef4444',
          '_opacity': 0.24,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [
            [
              [106.715, -6.142],
              [106.785, -6.145],
              [106.788, -6.192],
              [106.718, -6.188],
              [106.715, -6.142],
            ],
          ],
        },
      },
      {
        'type': 'Feature',
        'properties': {
          'id': 'jaktim-kampung-melayu',
          'nama_zona': 'Kampung Melayu – Bidara Cina – Cawang',
          '_fillColor': '#ef4444',
          '_strokeColor': '#ef4444',
          '_opacity': 0.24,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [
            [
              [106.848, -6.218],
              [106.882, -6.222],
              [106.885, -6.265],
              [106.845, -6.262],
              [106.848, -6.218],
            ],
          ],
        },
      },
      {
        'type': 'Feature',
        'properties': {
          'id': 'jaksel-kemang',
          'nama_zona': 'Kemang – Cipete – Petogogan',
          '_fillColor': '#eab308',
          '_strokeColor': '#f59e0b',
          '_opacity': 0.20,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [
            [
              [106.798, -6.245],
              [106.834, -6.245],
              [106.832, -6.286],
              [106.795, -6.284],
              [106.798, -6.245],
            ],
          ],
        },
      },
      {
        'type': 'Feature',
        'properties': {
          'id': 'jakpus-karet-petamburan',
          'nama_zona': 'Petamburan – Karet Tengsin – Bendungan Hilir',
          '_fillColor': '#eab308',
          '_strokeColor': '#f59e0b',
          '_opacity': 0.20,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [
            [
              [106.796, -6.188],
              [106.832, -6.188],
              [106.832, -6.224],
              [106.796, -6.224],
              [106.796, -6.188],
            ],
          ],
        },
      },
    ],
  };
}
