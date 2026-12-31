import 'dart:convert';

enum MapBasemap { esriGis, esriStreet, dark, city, satellite }

const String _openFreeMapGlyphsUrl =
    'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

extension MapBasemapExt on MapBasemap {
  String get label => switch (this) {
        MapBasemap.esriGis => 'Esri GIS',
        MapBasemap.esriStreet => 'Esri Street',
        MapBasemap.dark => 'Gelap',
        MapBasemap.city => 'Kota',
        MapBasemap.satellite => 'Satelit',
      };

  String get styleString => switch (this) {
        MapBasemap.esriGis => jsonEncode({
            'version': 8,
            'glyphs': _openFreeMapGlyphsUrl,
            'sources': {
              'esri-world-imagery': {
                'type': 'raster',
                'tiles': [
                  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                ],
                'tileSize': 256,
                'attribution': '© Esri World Imagery',
                'maxzoom': 18,
              },
              'esri-boundaries-places': {
                'type': 'raster',
                'tiles': [
                  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
                ],
                'tileSize': 256,
                'attribution': '© Esri Reference',
                'maxzoom': 18,
              },
            },
            'layers': [
              {
                'id': 'esri-world-imagery-layer',
                'type': 'raster',
                'source': 'esri-world-imagery',
                'minzoom': 0,
                'maxzoom': 19,
              },
              {
                'id': 'esri-boundaries-places-layer',
                'type': 'raster',
                'source': 'esri-boundaries-places',
                'minzoom': 0,
                'maxzoom': 19,
              },
            ],
          }),
        MapBasemap.esriStreet => jsonEncode({
            'version': 8,
            'glyphs': _openFreeMapGlyphsUrl,
            'sources': {
              'esri-world-street': {
                'type': 'raster',
                'tiles': [
                  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
                ],
                'tileSize': 256,
                'attribution': '© Esri World Street Map',
                'maxzoom': 18,
              },
            },
            'layers': [
              {
                'id': 'esri-world-street-layer',
                'type': 'raster',
                'source': 'esri-world-street',
                'minzoom': 0,
                'maxzoom': 19,
              },
            ],
          }),
        MapBasemap.dark => 'https://tiles.openfreemap.org/styles/dark',
        MapBasemap.city => 'https://tiles.openfreemap.org/styles/liberty',
        MapBasemap.satellite => jsonEncode({
            'version': 8,
            'glyphs': _openFreeMapGlyphsUrl,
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

class RiskZoneInfo {
  final String id;
  final String namaZona;
  final String wilayah;
  final String tingkatRisiko;
  final double indeksIrbi;
  final String kerentanan;
  final String deskripsi;
  final List<List<double>> polygonRing;

  const RiskZoneInfo({
    required this.id,
    required this.namaZona,
    required this.wilayah,
    required this.tingkatRisiko,
    required this.indeksIrbi,
    required this.kerentanan,
    required this.deskripsi,
    required this.polygonRing,
  });
}

const List<RiskZoneInfo> jakartaRiskZoneItems = [
  RiskZoneInfo(
    id: 'jakut-rob-pesisir',
    namaZona: 'Pesisir Utara & Muara Angke – Penjaringan',
    wilayah: 'Jakarta Utara',
    tingkatRisiko: 'Tinggi',
    indeksIrbi: 112.6,
    kerentanan: 'Banjir Rob & Penurunan Muka Tanah',
    deskripsi:
        'Kawasan rawan rob pasang laut dan luapan muara kali di pesisir utara DKI Jakarta.',
    polygonRing: [
      [106.755, -6.105],
      [106.835, -6.102],
      [106.865, -6.122],
      [106.845, -6.142],
      [106.765, -6.136],
      [106.755, -6.105],
    ],
  ),
  RiskZoneInfo(
    id: 'jakut-kelapa-gading',
    namaZona: 'Sunter – Kelapa Gading – Cilincing',
    wilayah: 'Jakarta Utara',
    tingkatRisiko: 'Tinggi',
    indeksIrbi: 105.4,
    kerentanan: 'Drainase Datar & Luapan Kali Sunter',
    deskripsi:
        'Koridor cekungan timur laut Jakarta Utara dengan risiko genangan saat curah hujan ekstrem.',
    polygonRing: [
      [106.875, -6.115],
      [106.955, -6.118],
      [106.962, -6.168],
      [106.882, -6.172],
      [106.875, -6.115],
    ],
  ),
  RiskZoneInfo(
    id: 'jakbar-cengkareng',
    namaZona: 'Cengkareng – Rawa Buaya – Pesing',
    wilayah: 'Jakarta Barat',
    tingkatRisiko: 'Tinggi',
    indeksIrbi: 104.2,
    kerentanan: 'Luapan Kali Angke & Pesanggrahan',
    deskripsi:
        'Zona pertemuan aliran Kali Angke dan Cengkareng Drain yang rawan genangan.',
    polygonRing: [
      [106.715, -6.142],
      [106.785, -6.145],
      [106.788, -6.192],
      [106.718, -6.188],
      [106.715, -6.142],
    ],
  ),
  RiskZoneInfo(
    id: 'jaktim-kampung-melayu',
    namaZona: 'Kampung Melayu – Bidara Cina – Cawang',
    wilayah: 'Jakarta Timur',
    tingkatRisiko: 'Tinggi',
    indeksIrbi: 109.8,
    kerentanan: 'Bantaran Sungai Ciliwung',
    deskripsi:
        'Bantaran Ciliwung terdampak kiriman hulu Katulampa dan Depok.',
    polygonRing: [
      [106.848, -6.218],
      [106.882, -6.222],
      [106.885, -6.265],
      [106.845, -6.262],
      [106.848, -6.218],
    ],
  ),
  RiskZoneInfo(
    id: 'jaksel-kemang',
    namaZona: 'Kemang – Cipete – Petogogan',
    wilayah: 'Jakarta Selatan',
    tingkatRisiko: 'Sedang',
    indeksIrbi: 89.5,
    kerentanan: 'Luapan Kali Krukut',
    deskripsi:
        'Cekungan Kali Krukut di Jakarta Selatan yang rentan genangan saat hujan lokal deras.',
    polygonRing: [
      [106.798, -6.245],
      [106.834, -6.245],
      [106.832, -6.286],
      [106.795, -6.284],
      [106.798, -6.245],
    ],
  ),
  RiskZoneInfo(
    id: 'jakpus-karet-petamburan',
    namaZona: 'Petamburan – Karet Tengsin – Bendungan Hilir',
    wilayah: 'Jakarta Pusat',
    tingkatRisiko: 'Sedang',
    indeksIrbi: 84.1,
    kerentanan: 'Bantaran Kanal Banjir Barat',
    deskripsi:
        'Koridor tengah DKI Jakarta di sepanjang Kanal Banjir Barat dan Kali Cideng.',
    polygonRing: [
      [106.796, -6.188],
      [106.832, -6.188],
      [106.832, -6.224],
      [106.796, -6.224],
      [106.796, -6.188],
    ],
  ),
];

Map<String, dynamic> buildJakartaRiskZonesGeoJson() {
  return {
    'type': 'FeatureCollection',
    'features': jakartaRiskZoneItems.map((z) {
      final isHigh = z.tingkatRisiko == 'Tinggi';
      return {
        'type': 'Feature',
        'properties': {
          'id': z.id,
          'nama_zona': z.namaZona,
          '_fillColor': isHigh ? '#ef4444' : '#eab308',
          '_strokeColor': isHigh ? '#ef4444' : '#f59e0b',
          '_opacity': isHigh ? 0.24 : 0.20,
        },
        'geometry': {
          'type': 'Polygon',
          'coordinates': [z.polygonRing],
        },
      };
    }).toList(),
  };
}
