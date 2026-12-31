import 'dart:async';
import 'dart:math' show Point, pow;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../data/jakarta_risk_zones.dart';
import '../models/tracking_models.dart';
import '../utils/map_icon_generator.dart';

class MapOfficerMarker {
  final String id;
  final String label;
  final double lat;
  final double lng;

  const MapOfficerMarker({
    required this.id,
    required this.label,
    required this.lat,
    required this.lng,
  });
}

class SiagaGisMapView extends StatefulWidget {
  final bool isAdmin;
  final List<MapOfficerMarker> officers;
  final List<ZonaRisiko> radarZones;
  final List<TitikRujukan> titikRujukan;
  final List<KegiatanPloting> kegiatanList;
  final List<PlotingItem> plotingItems;
  final List<JalurEvakuasi> jalurEvakuasiList;
  final List<JalurPipaGas> jalurPipaGasList;
  final ({double lat, double lng, int seq})? focusTarget;
  final LatLng initialCenter;
  final double initialZoom;
  final Widget? extraBottomLeftControls;
  final Future<void> Function({
    required String namaZona,
    required double latitude,
    required double longitude,
    required double merahRadius,
    required double kuningRadius,
    required double hijauRadius,
  })? onSaveRadarGroup;
  final Future<void> Function(ZonaRisiko zone)? onDeleteRadarZone;
  final Future<void> Function(ZonaRisiko zone, bool published)?
      onToggleRadarPublish;
  final Future<void> Function(String id, bool published)?
      onToggleKegiatanPublish;
  final Future<void> Function({
    required String nama,
    required String kategori,
    String? keterangan,
  })? onCreateKegiatanPloting;

  const SiagaGisMapView({
    super.key,
    required this.isAdmin,
    required this.officers,
    required this.radarZones,
    required this.titikRujukan,
    this.kegiatanList = const [],
    required this.plotingItems,
    required this.jalurEvakuasiList,
    this.jalurPipaGasList = const [],
    this.focusTarget,
    this.initialCenter = const LatLng(-6.2088, 106.8456),
    this.initialZoom = 12.6,
    this.extraBottomLeftControls,
    this.onSaveRadarGroup,
    this.onDeleteRadarZone,
    this.onToggleRadarPublish,
    this.onToggleKegiatanPublish,
    this.onCreateKegiatanPloting,
  });

  @override
  State<SiagaGisMapView> createState() => SiagaGisMapViewState();
}

class SiagaGisMapViewState extends State<SiagaGisMapView>
    with WidgetsBindingObserver {
  MapLibreMapController? _mapController;
  bool _styleReady = false;
  final Map<String, Symbol> _officerSymbols = {};

  MapBasemap _basemap = MapBasemap.esriGis;
  bool _showRiskLayer = true;
  bool _showRadarLayer = true;
  bool _showOfficersLayer = true;
  bool _showPlotingLayer = true;
  bool _showEvacuationLayer = true;
  late bool _showHospitalLayer;
  bool _showPuskesmasLayer = false;
  bool _showTrafficLayer = false;
  bool _showGasPipelineLayer = false;

  Timer? _radarPulseTimer;
  int _pulseStartMs = DateTime.now().millisecondsSinceEpoch;
  bool _appResumed = true;

  // Admin 3-ring radar builder state
  bool _isAddingRadar = false;
  bool _savingRadar = false;
  double? _draftLat;
  double? _draftLng;
  double _merahRadius = 300;
  double _kuningRadius = 600;
  double _hijauRadius = 1000;
  final _radarNameController = TextEditingController(text: 'Titik Rawan Banjir');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _showHospitalLayer = widget.isAdmin;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _appResumed = state == AppLifecycleState.resumed;
    _updateRadarPulseTimer();
  }

  Future<void> animateTo(double lat, double lng, {double zoom = 15.8}) async {
    await _mapController?.animateCamera(
      CameraUpdate.newLatLngZoom(LatLng(lat, lng), zoom),
    );
  }

  @override
  void didUpdateWidget(covariant SiagaGisMapView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.officers != oldWidget.officers) {
      unawaited(_syncOfficerMarkers());
    }
    if (widget.radarZones != oldWidget.radarZones) {
      _syncRadarGeoJson();
      _updateRadarPulseTimer();
    }
    if (widget.titikRujukan != oldWidget.titikRujukan) {
      _syncRujukanGeoJson();
    }
    if (widget.plotingItems != oldWidget.plotingItems) {
      _syncPlotingGeoJson();
    }
    if (widget.jalurEvakuasiList != oldWidget.jalurEvakuasiList) {
      _syncEvacuationGeoJson();
    }
    if (widget.jalurPipaGasList != oldWidget.jalurPipaGasList) {
      _syncGasPipelineGeoJson();
    }
    if (widget.focusTarget != null &&
        widget.focusTarget?.seq != oldWidget.focusTarget?.seq) {
      unawaited(
        animateTo(
          widget.focusTarget!.lat,
          widget.focusTarget!.lng,
          zoom: 16.0,
        ),
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _radarPulseTimer?.cancel();
    _radarNameController.dispose();
    super.dispose();
  }

  Future<void> _onStyleLoaded() async {
    final controller = _mapController;
    if (controller == null) return;

    _officerSymbols.clear();

    try {
      final ByteData data = await rootBundle.load('assets/ambulance-marker.png');
      await controller.addImage('ambulance', data.buffer.asUint8List());
    } catch (_) {}

    try {
      final ByteData pk3dData =
          await rootBundle.load('assets/ploting/ambulans-pk3d.png');
      await controller.addImage(
        'ploting-ambulans-pk3d',
        pk3dData.buffer.asUint8List(),
      );
      await controller.addImage(
        'ploting-tenda',
        await MapIconGenerator.buildTendaMedisIcon(),
      );
      await controller.addImage(
        'ploting-ambulans-dinkes',
        await MapIconGenerator.buildAmbulansDinkesIcon(),
      );
      await controller.addImage(
        'ploting-mobil-pmi',
        await MapIconGenerator.buildMobilPmiIcon(),
      );
      await controller.addImage(
        'ploting-label-lokasi',
        await MapIconGenerator.buildMarkerPillIcon(
          fillColor: const Color(0xFFDC2626),
          borderColor: Colors.white,
          dotColor: Colors.white,
        ),
      );
      await controller.addImage(
        'ploting-stage',
        await MapIconGenerator.buildMarkerPillIcon(
          fillColor: Colors.white,
          borderColor: const Color(0xFFDC2626),
          dotColor: const Color(0xFFDC2626),
        ),
      );
      await controller.addImage(
        'ploting-vip',
        await MapIconGenerator.buildMarkerPillIcon(
          fillColor: const Color(0xFFFEF08A),
          borderColor: const Color(0xFFCA8A04),
          dotColor: const Color(0xFF713F12),
        ),
      );
      await controller.addImage(
        'rs-pemerintah',
        await MapIconGenerator.buildHospitalBadge(
          fillColor: const Color(0xFF0284C7),
        ),
      );
      await controller.addImage(
        'rs-swasta',
        await MapIconGenerator.buildHospitalBadge(
          fillColor: const Color(0xFFD97706),
        ),
      );
      try {
        final ByteData pkmData =
            await rootBundle.load('assets/ploting/puskesmas-logo.png');
        await controller.addImage('puskesmas', pkmData.buffer.asUint8List());
      } catch (_) {
        await controller.addImage(
          'puskesmas',
          await MapIconGenerator.buildHospitalBadge(
            fillColor: const Color(0xFF059669),
          ),
        );
      }
    } catch (_) {}

    // 1. Jakarta Risk Zones
    try {
      await controller.addGeoJsonSource(
        'jakarta-risk-zones',
        _showRiskLayer
            ? buildJakartaRiskZonesGeoJson()
            : {'type': 'FeatureCollection', 'features': <Map<String, dynamic>>[]},
      );
      await controller.addFillLayer(
        'jakarta-risk-zones',
        'jakarta-risk-fill',
        const FillLayerProperties(
          fillColor: ['get', '_fillColor'],
          fillOpacity: ['get', '_opacity'],
        ),
      );
      await controller.addLineLayer(
        'jakarta-risk-zones',
        'jakarta-risk-line',
        const LineLayerProperties(
          lineColor: ['get', '_strokeColor'],
          lineWidth: 2.0,
        ),
      );
    } catch (_) {}

    // 2. Concentric 3-Ring Radar Zones
    try {
      await controller.addGeoJsonSource('radar-zones', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addFillLayer(
        'radar-zones',
        'radar-zones-fill',
        const FillLayerProperties(
          fillColor: ['get', '_fillColor'],
          fillOpacity: ['get', '_opacity'],
        ),
      );
      await controller.addLineLayer(
        'radar-zones',
        'radar-zones-line',
        const LineLayerProperties(
          lineColor: ['get', '_strokeColor'],
          lineWidth: 2.0,
        ),
      );
      await controller.addGeoJsonSource('radar-pulse', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addLineLayer(
        'radar-pulse',
        'radar-pulse-line',
        const LineLayerProperties(
          lineCap: 'round',
          lineJoin: 'round',
          lineColor: ['coalesce', ['get', '_pulseColor'], '#ef4444'],
          lineWidth: ['coalesce', ['get', '_pulseWidth'], 2.4],
          lineOpacity: ['coalesce', ['get', '_pulseOpacity'], 0.55],
        ),
      );
    } catch (_) {}

    // 3. Draft Radar Builder Preview (Admin)
    try {
      await controller.addGeoJsonSource('draft-radar', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addFillLayer(
        'draft-radar',
        'draft-radar-fill',
        const FillLayerProperties(
          fillColor: ['get', '_fillColor'],
          fillOpacity: ['get', '_opacity'],
        ),
      );
      await controller.addLineLayer(
        'draft-radar',
        'draft-radar-line',
        const LineLayerProperties(
          lineColor: ['get', '_strokeColor'],
          lineWidth: 2.2,
        ),
      );
    } catch (_) {}

    // 3b. Jalur Pipa Gas (Casing + Core + Warning Dash + Label)
    try {
      await controller.addGeoJsonSource('gas-pipeline-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addGeoJsonSource('gas-pipeline-high-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addGeoJsonSource('gas-pipeline-labels-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });

      await controller.addLineLayer(
        'gas-pipeline-source',
        'gas-pipeline-casing',
        const LineLayerProperties(
          lineCap: 'round',
          lineJoin: 'round',
          lineColor: [
            'match',
            ['get', 'tekanan'],
            'tinggi',
            '#000000',
            '#18181B',
          ],
          lineWidth: [
            'match',
            ['get', 'tekanan'],
            'tinggi',
            7.5,
            'menengah',
            6.5,
            5.5,
          ],
          lineOpacity: 0.92,
        ),
      );
      await controller.addLineLayer(
        'gas-pipeline-source',
        'gas-pipeline-core',
        const LineLayerProperties(
          lineCap: 'round',
          lineJoin: 'round',
          lineColor: [
            'match',
            ['get', 'tekanan'],
            'tinggi',
            '#FACC15',
            'menengah',
            '#F59E0B',
            '#FDE047',
          ],
          lineWidth: [
            'match',
            ['get', 'tekanan'],
            'tinggi',
            3.8,
            'menengah',
            3.2,
            2.6,
          ],
          lineOpacity: 0.96,
        ),
      );
      await controller.addLineLayer(
        'gas-pipeline-high-source',
        'gas-pipeline-dash-high',
        const LineLayerProperties(
          lineCap: 'butt',
          lineJoin: 'round',
          lineColor: '#000000',
          lineWidth: 2.0,
          lineDasharray: [2.0, 2.5],
          lineOpacity: 0.78,
        ),
      );
      await controller.addSymbolLayer(
        'gas-pipeline-labels-source',
        'gas-pipeline-labels',
        const SymbolLayerProperties(
          symbolPlacement: 'point',
          textField: ['get', 'nama_jalur'],
          textSize: [
            'interpolate',
            ['linear'],
            ['zoom'],
            11.5,
            0.0,
            12.5,
            9.5,
            15.0,
            11.5,
          ],
          textColor: '#FEF08A',
          textHaloColor: '#090B0F',
          textHaloWidth: 1.4,
          textAllowOverlap: false,
        ),
      );
    } catch (_) {}

    // 4. Jalur Evakuasi Arrows + Auto-Fit Street Labels
    try {
      await controller.addGeoJsonSource('evac-arrows-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addFillLayer(
        'evac-arrows-source',
        'evac-arrows-fill',
        const FillLayerProperties(
          fillColor: '#DC2626',
          fillOpacity: 0.78,
        ),
      );
      await controller.addLineLayer(
        'evac-arrows-source',
        'evac-arrows-outline',
        const LineLayerProperties(
          lineColor: '#FCA5A5',
          lineWidth: 1.4,
          lineOpacity: 0.85,
        ),
      );

      await controller.addGeoJsonSource('evac-labels-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addSymbolLayer(
        'evac-labels-source',
        'evac-labels-layer',
        const SymbolLayerProperties(
          symbolPlacement: 'point',
          textField: ['get', 'nama_jalur'],
          textSize: [
            'interpolate',
            ['exponential', 2],
            ['zoom'],
            13,
            ['*', 0.8125, ['coalesce', ['get', '_textScale'], 1]],
            15,
            ['*', 3.25, ['coalesce', ['get', '_textScale'], 1]],
            17,
            ['*', 13, ['coalesce', ['get', '_textScale'], 1]],
            19,
            ['*', 52, ['coalesce', ['get', '_textScale'], 1]],
          ],
          textRotate: ['coalesce', ['get', '_textRotate'], 0],
          textAnchor: 'center',
          textJustify: 'center',
          textMaxWidth: 40,
          textRotationAlignment: 'map',
          textPitchAlignment: 'map',
          textAllowOverlap: true,
          textIgnorePlacement: true,
          textColor: '#FFFFFF',
          textHaloColor: '#7F1D1D',
          textHaloWidth: 1.2,
        ),
      );
    } catch (_) {}

    // 5. Titik Rujukan (RS Pemerintah, RS Swasta, Puskesmas/Pustu)
    try {
      await controller.addGeoJsonSource('titik-rujukan-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addSymbolLayer(
        'titik-rujukan-source',
        'titik-rujukan-layer',
        const SymbolLayerProperties(
          iconImage: ['get', '_icon'],
          iconSize: [
            'interpolate',
            ['linear'],
            ['zoom'],
            10,
            ['*', 0.34, ['coalesce', ['get', '_iconScale'], 1.0]],
            14,
            ['*', 0.46, ['coalesce', ['get', '_iconScale'], 1.0]],
            17,
            ['*', 0.58, ['coalesce', ['get', '_iconScale'], 1.0]],
          ],
          iconAllowOverlap: true,
          textField: ['get', 'nama'],
          textSize: 10.0,
          textOffset: [0, 1.55],
          textAnchor: 'top',
          textMaxWidth: 11,
          textColor: '#F4F4F5',
          textHaloColor: '#090B0F',
          textHaloWidth: 1.4,
          textOptional: true,
        ),
      );
    } catch (_) {}

    // 6. Ploting Kegiatan (Tenda, Ambulans PK3D/Dinkes, Label Lokasi, Stage, VIP)
    try {
      await controller.addGeoJsonSource('ploting-items-source', {
        'type': 'FeatureCollection',
        'features': <Map<String, dynamic>>[],
      });
      await controller.addSymbolLayer(
        'ploting-items-source',
        'ploting-items-layer',
        const SymbolLayerProperties(
          iconImage: ['get', '_icon'],
          iconSize: [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            ['*', 0.35, ['coalesce', ['get', '_iconScale'], 0.5]],
            15,
            ['*', 0.72, ['coalesce', ['get', '_iconScale'], 0.5]],
            17,
            ['*', 0.96, ['coalesce', ['get', '_iconScale'], 0.5]],
            19,
            ['*', 1.25, ['coalesce', ['get', '_iconScale'], 0.5]],
          ],
          iconAllowOverlap: true,
          iconIgnorePlacement: true,
          textField: ['get', 'nama'],
          textSize: [
            'interpolate',
            ['linear'],
            ['zoom'],
            13,
            8.0,
            16,
            9.5,
            18,
            10.5,
          ],
          textOffset: [0, 1.55],
          textAnchor: 'top',
          textMaxWidth: 12,
          textColor: '#FFFFFF',
          textHaloColor: '#090B0F',
          textHaloWidth: 1.5,
          textOptional: true,
        ),
      );
    } catch (_) {}

    _styleReady = true;
    try {
      await controller.setSymbolIconAllowOverlap(true);
      await controller.setSymbolIconIgnorePlacement(true);
      await controller.setSymbolTextAllowOverlap(true);
    } catch (_) {}

    _syncRiskGeoJson();
    _syncRadarGeoJson();
    _updateRadarPulseTimer();
    _syncDraftRadarGeoJson();
    await _syncTrafficLayer();
    _syncGasPipelineGeoJson();
    _syncEvacuationGeoJson();
    _syncRujukanGeoJson();
    _syncPlotingGeoJson();
    await _syncOfficerMarkers();
  }

  Future<void> _syncTrafficLayer() async {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    if (_showTrafficLayer) {
      try {
        await controller.addSource(
          'google-traffic-source',
          const RasterSourceProperties(
            tiles: [
              'https://mt1.google.com/vt/lyrs=h,traffic&x={x}&y={y}&z={z}',
            ],
            tileSize: 256,
          ),
        );
        await controller.addRasterLayer(
          'google-traffic-source',
          'google-traffic-layer',
          const RasterLayerProperties(rasterOpacity: 0.9),
          belowLayerId: 'gas-pipeline-casing',
        );
      } catch (_) {}
    } else {
      try {
        await controller.removeLayer('google-traffic-layer');
      } catch (_) {}
      try {
        await controller.removeSource('google-traffic-source');
      } catch (_) {}
    }
  }

  void _syncRiskGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;
    unawaited(
      controller.setGeoJsonSource(
        'jakarta-risk-zones',
        _showRiskLayer
            ? buildJakartaRiskZonesGeoJson()
            : {'type': 'FeatureCollection', 'features': <Map<String, dynamic>>[]},
      ),
    );
  }

  void _syncRadarGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final features = <Map<String, dynamic>>[];
    if (_showRadarLayer) {
      for (final z in widget.radarZones) {
        final color = switch (z.tingkatRisiko) {
          'Tinggi' => '#ef4444',
          'Sedang' => '#f59e0b',
          _ => '#10b981',
        };
        final outer =
            createCircleRingCoords(z.latitude, z.longitude, z.radiusMeter);
        final rings = <List<List<double>>>[outer];
        if (z.innerRadiusMeter != null &&
            z.innerRadiusMeter! > 0 &&
            z.innerRadiusMeter! < z.radiusMeter) {
          final inner = createCircleRingCoords(
            z.latitude,
            z.longitude,
            z.innerRadiusMeter!,
          );
          rings.add(inner.reversed.toList());
        }
        features.add({
          'type': 'Feature',
          'properties': {
            'id': z.id,
            '_fillColor': color,
            '_strokeColor': color,
            '_opacity': z.fillOpacity ?? 0.24,
          },
          'geometry': {
            'type': 'Polygon',
            'coordinates': rings,
          },
        });
      }
    }

    unawaited(
      controller.setGeoJsonSource('radar-zones', {
        'type': 'FeatureCollection',
        'features': features,
      }),
    );
  }

  void _updateRadarPulseTimer() {
    _radarPulseTimer?.cancel();
    _radarPulseTimer = null;

    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final shouldPulse =
        _appResumed && _showRadarLayer && widget.radarZones.isNotEmpty;
    if (!shouldPulse) {
      unawaited(
        controller.setGeoJsonSource('radar-pulse', {
          'type': 'FeatureCollection',
          'features': <Map<String, dynamic>>[],
        }),
      );
      return;
    }

    final groupCenters =
        <String, ({double lat, double lng, double maxRadius, String color})>{};
    for (final z in widget.radarZones) {
      final key = z.groupId ?? z.id;
      final existing = groupCenters[key];
      final color = switch (z.tingkatRisiko) {
        'Tinggi' => '#ef4444',
        'Sedang' => '#f59e0b',
        _ => '#10b981',
      };
      if (existing == null || z.radiusMeter > existing.maxRadius) {
        groupCenters[key] = (
          lat: z.latitude,
          lng: z.longitude,
          maxRadius: z.radiusMeter < 150 ? 150.0 : z.radiusMeter,
          color: color,
        );
      }
    }
    final centers = groupCenters.values.toList();
    _pulseStartMs = DateTime.now().millisecondsSinceEpoch;
    const cycleMs = 2400;

    _radarPulseTimer = Timer.periodic(const Duration(milliseconds: 45), (_) {
      if (!mounted || !_styleReady || !_appResumed || !_showRadarLayer) return;
      final nowMs = DateTime.now().millisecondsSinceEpoch;
      final basePhase = ((nowMs - _pulseStartMs) % cycleMs) / cycleMs;
      final features = <Map<String, dynamic>>[];

      for (final c in centers) {
        for (final offset in const [0.0, 0.5]) {
          final p = (basePhase + offset) % 1.0;
          final eased = 1.0 - pow(1.0 - p, 2).toDouble();
          final radius = c.maxRadius * (0.28 + eased * 0.8);
          final opacity = (0.68 * pow(1.0 - p, 1.35).toDouble()).clamp(0.0, 1.0);
          final width = (3.2 - eased * 1.7).clamp(1.2, 3.5);
          if (opacity > 0.02) {
            features.add({
              'type': 'Feature',
              'properties': {
                '_pulseColor': c.color,
                '_pulseOpacity': double.parse(opacity.toStringAsFixed(3)),
                '_pulseWidth': double.parse(width.toStringAsFixed(2)),
              },
              'geometry': {
                'type': 'LineString',
                'coordinates': createCircleRingCoords(
                  c.lat,
                  c.lng,
                  radius,
                  steps: 44,
                ),
              },
            });
          }
        }
      }

      unawaited(
        controller.setGeoJsonSource('radar-pulse', {
          'type': 'FeatureCollection',
          'features': features,
        }),
      );
    });
  }

  void _syncDraftRadarGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final features = <Map<String, dynamic>>[];
    if (widget.isAdmin &&
        _isAddingRadar &&
        _draftLat != null &&
        _draftLng != null) {
      final merahRing =
          createCircleRingCoords(_draftLat!, _draftLng!, _merahRadius);
      final kuningOuter =
          createCircleRingCoords(_draftLat!, _draftLng!, _kuningRadius);
      final hijauOuter =
          createCircleRingCoords(_draftLat!, _draftLng!, _hijauRadius);

      features.addAll([
        {
          'type': 'Feature',
          'properties': {
            '_fillColor': '#10b981',
            '_strokeColor': '#10b981',
            '_opacity': 0.16,
          },
          'geometry': {
            'type': 'Polygon',
            'coordinates': [hijauOuter, kuningOuter.reversed.toList()],
          },
        },
        {
          'type': 'Feature',
          'properties': {
            '_fillColor': '#f59e0b',
            '_strokeColor': '#f59e0b',
            '_opacity': 0.22,
          },
          'geometry': {
            'type': 'Polygon',
            'coordinates': [kuningOuter, merahRing.reversed.toList()],
          },
        },
        {
          'type': 'Feature',
          'properties': {
            '_fillColor': '#ef4444',
            '_strokeColor': '#ef4444',
            '_opacity': 0.28,
          },
          'geometry': {
            'type': 'Polygon',
            'coordinates': [merahRing],
          },
        },
      ]);
    }

    unawaited(
      controller.setGeoJsonSource('draft-radar', {
        'type': 'FeatureCollection',
        'features': features,
      }),
    );
  }

  void _syncEvacuationGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final polyFeatures = <Map<String, dynamic>>[];
    final labelFeatures = <Map<String, dynamic>>[];

    if (_showEvacuationLayer) {
      for (final j in widget.jalurEvakuasiList) {
        final itemScale = j.scale.clamp(0.4, 2.5);
        polyFeatures.add({
          'type': 'Feature',
          'properties': {'id': j.id, 'nama_jalur': j.namaJalur},
          'geometry': {
            'type': 'Polygon',
            'coordinates': buildBlockArrowPolygonCoords(
              j.startLat,
              j.startLng,
              j.endLat,
              j.endLng,
              scaleFactor: itemScale,
            ),
          },
        });

        final upperName = j.namaJalur.toUpperCase();
        labelFeatures.add({
          'type': 'Feature',
          'properties': {
            'id': j.id,
            'nama_jalur': upperName,
            '_textRotate': computeArrowTextRotateDeg(
              j.startLat,
              j.startLng,
              j.endLat,
              j.endLng,
            ),
            '_textScale': computeArrowAutoFitTextScale(
              j.startLat,
              j.startLng,
              j.endLat,
              j.endLng,
              upperName,
              scaleFactor: itemScale,
            ),
          },
          'geometry': {
            'type': 'Point',
            'coordinates': getArrowShaftMidpointCoord(
              j.startLat,
              j.startLng,
              j.endLat,
              j.endLng,
              scaleFactor: itemScale,
            ),
          },
        });
      }
    }

    unawaited(
      controller.setGeoJsonSource('evac-arrows-source', {
        'type': 'FeatureCollection',
        'features': polyFeatures,
      }),
    );
    unawaited(
      controller.setGeoJsonSource('evac-labels-source', {
        'type': 'FeatureCollection',
        'features': labelFeatures,
      }),
    );
  }

  void _syncPlotingGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final features = <Map<String, dynamic>>[];
    if (_showPlotingLayer) {
      for (final item in widget.plotingItems) {
        final (iconName, baseScale) = switch (item.tipe) {
          'tenda' => ('ploting-tenda', 0.56),
          'ambulans_pk3d' => ('ploting-ambulans-pk3d', 0.48),
          'ambulans_dinkes' => ('ploting-ambulans-dinkes', 0.54),
          'mobil_pmi' => ('ploting-mobil-pmi', 0.54),
          'label_lokasi' => ('ploting-label-lokasi', 0.52),
          'stage' => ('ploting-stage', 0.58),
          'vip' => ('ploting-vip', 0.58),
          _ => ('ploting-tenda', 0.54),
        };
        final itemScale = item.scale.clamp(0.4, 2.5);
        features.add({
          'type': 'Feature',
          'properties': {
            'id': item.id,
            'nama': item.nama.toUpperCase(),
            '_icon': iconName,
            '_iconScale': baseScale * itemScale,
          },
          'geometry': {
            'type': 'Point',
            'coordinates': [item.lng, item.lat],
          },
        });
      }
    }

    unawaited(
      controller.setGeoJsonSource('ploting-items-source', {
        'type': 'FeatureCollection',
        'features': features,
      }),
    );
  }

  List<TitikRujukan> get _visibleRujukan {
    return widget.titikRujukan.where((r) {
      if (!r.isValidCoord) return false;
      if (r.kategori == 'rs_pemerintah' || r.kategori == 'rs_swasta') {
        return _showHospitalLayer;
      }
      if (r.kategori == 'puskesmas' || r.kategori == 'pustu') {
        return _showPuskesmasLayer;
      }
      return false;
    }).toList();
  }

  void _syncRujukanGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final features = <Map<String, dynamic>>[];
    for (final r in _visibleRujukan) {
      final (iconName, iconScale) = switch (r.kategori) {
        'rs_pemerintah' => ('rs-pemerintah', 1.0),
        'rs_swasta' => ('rs-swasta', 1.0),
        _ => ('puskesmas', 0.55),
      };
      features.add({
        'type': 'Feature',
        'properties': {
          'id': r.id,
          'nama': r.nama,
          '_icon': iconName,
          '_iconScale': iconScale,
        },
        'geometry': {
          'type': 'Point',
          'coordinates': [r.lng, r.lat],
        },
      });
    }

    unawaited(
      controller.setGeoJsonSource('titik-rujukan-source', {
        'type': 'FeatureCollection',
        'features': features,
      }),
    );
  }

  void _syncGasPipelineGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    if (!_showGasPipelineLayer || widget.jalurPipaGasList.isEmpty) {
      unawaited(
        controller.setGeoJsonSource('gas-pipeline-source', {
          'type': 'FeatureCollection',
          'features': <Map<String, dynamic>>[],
        }),
      );
      unawaited(
        controller.setGeoJsonSource('gas-pipeline-high-source', {
          'type': 'FeatureCollection',
          'features': <Map<String, dynamic>>[],
        }),
      );
      unawaited(
        controller.setGeoJsonSource('gas-pipeline-labels-source', {
          'type': 'FeatureCollection',
          'features': <Map<String, dynamic>>[],
        }),
      );
      return;
    }

    final lineFeatures = <Map<String, dynamic>>[];
    final highFeatures = <Map<String, dynamic>>[];
    final labelFeatures = <Map<String, dynamic>>[];

    for (final pipe in widget.jalurPipaGasList) {
      if (pipe.coordinates.length < 2) continue;
      final props = {
        'id': pipe.id,
        'nama_jalur': pipe.namaJalur,
        'tekanan': pipe.tekanan,
      };
      final feat = {
        'type': 'Feature',
        'properties': props,
        'geometry': {
          'type': 'LineString',
          'coordinates': pipe.coordinates,
        },
      };
      lineFeatures.add(feat);
      if (pipe.tekanan == 'tinggi') {
        highFeatures.add(feat);
      }
      final mid = pipe.midpointLngLat;
      if (mid != null) {
        labelFeatures.add({
          'type': 'Feature',
          'properties': props,
          'geometry': {
            'type': 'Point',
            'coordinates': mid,
          },
        });
      }
    }

    unawaited(
      controller.setGeoJsonSource('gas-pipeline-source', {
        'type': 'FeatureCollection',
        'features': lineFeatures,
      }),
    );
    unawaited(
      controller.setGeoJsonSource('gas-pipeline-high-source', {
        'type': 'FeatureCollection',
        'features': highFeatures,
      }),
    );
    unawaited(
      controller.setGeoJsonSource('gas-pipeline-labels-source', {
        'type': 'FeatureCollection',
        'features': labelFeatures,
      }),
    );
  }

  Future<void> _syncOfficerMarkers() async {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final desired = <String, MapOfficerMarker>{};
    if (_showOfficersLayer) {
      for (final item in widget.officers) {
        desired[item.id] = item;
      }
    }

    final toRemove =
        _officerSymbols.keys.where((k) => !desired.containsKey(k)).toList();
    for (final id in toRemove) {
      final sym = _officerSymbols.remove(id);
      if (sym != null) {
        try {
          await controller.removeSymbol(sym);
        } catch (_) {}
      }
    }

    for (final entry in desired.entries) {
      final id = entry.key;
      final info = entry.value;
      final existing = _officerSymbols[id];
      if (existing == null) {
        try {
          final sym = await controller.addSymbol(
            SymbolOptions(
              geometry: LatLng(info.lat, info.lng),
              iconImage: 'ambulance',
              iconSize: 1.65,
              iconRotate: 0.0,
              textField: info.label,
              textOffset: const Offset(0, 1.9),
              textSize: 10.5,
              textColor: '#f4f4f5',
              textHaloColor: '#090b0f',
              textHaloWidth: 1.6,
            ),
          );
          _officerSymbols[id] = sym;
        } catch (_) {}
      } else {
        try {
          await controller.updateSymbol(
            existing,
            SymbolOptions(
              geometry: LatLng(info.lat, info.lng),
              iconSize: 1.65,
              iconRotate: 0.0,
              textField: info.label,
            ),
          );
        } catch (_) {}
      }
    }
  }

  Future<String?> _queryFirstFeatureId(
    Point<double> point,
    List<String> layerIds, {
    double hitRadius = 14,
  }) async {
    final controller = _mapController;
    if (controller == null || !_styleReady) return null;
    try {
      final rect = Rect.fromCenter(
        center: Offset(point.x, point.y),
        width: hitRadius * 2,
        height: hitRadius * 2,
      );
      final features = await controller.queryRenderedFeaturesInRect(
        rect,
        layerIds,
        null,
      );
      for (final raw in features) {
        if (raw is Map) {
          final props = raw['properties'];
          if (props is Map && props['id'] != null) {
            return props['id'].toString();
          }
        }
      }
    } catch (_) {}
    return null;
  }

  Future<void> _handleMapClick(Point<double> point, LatLng coords) async {
    if (widget.isAdmin && _isAddingRadar) {
      setState(() {
        _draftLat = coords.latitude;
        _draftLng = coords.longitude;
      });
      _syncDraftRadarGeoJson();
      return;
    }

    // 1. RS / Puskesmas Marker Tap (rendered query + fallback)
    if (_showHospitalLayer || _showPuskesmasLayer) {
      final tappedId = await _queryFirstFeatureId(
        point,
        ['titik-rujukan-layer'],
        hitRadius: 16,
      );
      if (tappedId != null) {
        final match = _visibleRujukan.where((r) => r.id == tappedId).firstOrNull;
        if (match != null) {
          if (mounted) _showRujukanSheet(match);
          return;
        }
      }
    }

    // 2. Ploting Item Marker Tap (rendered query)
    if (_showPlotingLayer) {
      final tappedId = await _queryFirstFeatureId(
        point,
        ['ploting-items-layer'],
        hitRadius: 15,
      );
      if (tappedId != null) {
        final match =
            widget.plotingItems.where((i) => i.id == tappedId).firstOrNull;
        if (match != null) {
          if (mounted) _showPlotingItemSheet(match);
          return;
        }
      }
    }

    // 3. Jalur Evakuasi Tap (rendered polygon/label query + tight geometric fallback)
    if (_showEvacuationLayer) {
      final tappedId = await _queryFirstFeatureId(
        point,
        ['evac-labels-layer', 'evac-arrows-fill'],
        hitRadius: 10,
      );
      if (tappedId != null) {
        final match =
            widget.jalurEvakuasiList.where((j) => j.id == tappedId).firstOrNull;
        if (match != null) {
          if (mounted) _showEvacuationSheet(match);
          return;
        }
      }
      JalurEvakuasi? nearestEvac;
      var bestEvacDist = 36.0;
      for (final j in widget.jalurEvakuasiList) {
        final d = distancePointToSegmentMeters(
          coords.latitude,
          coords.longitude,
          j.startLat,
          j.startLng,
          j.endLat,
          j.endLng,
        );
        if (d <= bestEvacDist) {
          bestEvacDist = d;
          nearestEvac = j;
        }
      }
      if (nearestEvac != null) {
        if (mounted) _showEvacuationSheet(nearestEvac);
        return;
      }
    }

    // 3b. Jalur Pipa Gas Tap (rendered query + polyline distance fallback)
    if (_showGasPipelineLayer && widget.jalurPipaGasList.isNotEmpty) {
      final tappedId = await _queryFirstFeatureId(
        point,
        [
          'gas-pipeline-core',
          'gas-pipeline-casing',
          'gas-pipeline-dash-high',
        ],
        hitRadius: 16,
      );
      if (tappedId != null) {
        final match =
            widget.jalurPipaGasList.where((p) => p.id == tappedId).firstOrNull;
        if (match != null) {
          if (mounted) _showGasPipelineSheet(match);
          return;
        }
      }

      JalurPipaGas? closest;
      var bestDist = 45.0;
      for (final pipe in widget.jalurPipaGasList) {
        final d = distancePointToPolylineMeters(
          coords.latitude,
          coords.longitude,
          pipe.coordinates,
        );
        if (d < bestDist) {
          bestDist = d;
          closest = pipe;
        }
      }
      if (closest != null) {
        if (mounted) _showGasPipelineSheet(closest);
        return;
      }
    }

    // 4. Radar Zone (3 Cincin) Tap (rendered query + geometric fallback, smallest ring first)
    if (_showRadarLayer) {
      final tappedId = await _queryFirstFeatureId(
        point,
        ['radar-zones-fill', 'radar-zones-line'],
        hitRadius: 8,
      );
      if (tappedId != null) {
        final match =
            widget.radarZones.where((z) => z.id == tappedId).firstOrNull;
        if (match != null) {
          if (mounted) _showRadarZoneSheet(match);
          return;
        }
      }
      final sortedZones = [...widget.radarZones]
        ..sort((a, b) => a.radiusMeter.compareTo(b.radiusMeter));
      for (final z in sortedZones) {
        final dist = haversineMeters(
          coords.latitude,
          coords.longitude,
          z.latitude,
          z.longitude,
        );
        final inner = z.innerRadiusMeter ?? 0;
        if (dist <= z.radiusMeter && dist >= inner) {
          if (mounted) _showRadarZoneSheet(z);
          return;
        }
      }
    }

    // 5. Jakarta Risk Zone Polygon Tap (rendered query + pointInPolygon fallback)
    if (_showRiskLayer) {
      final tappedId = await _queryFirstFeatureId(
        point,
        ['jakarta-risk-fill', 'jakarta-risk-line'],
        hitRadius: 6,
      );
      if (tappedId != null) {
        final match =
            jakartaRiskZoneItems.where((rz) => rz.id == tappedId).firstOrNull;
        if (match != null) {
          if (mounted) _showRiskZoneSheet(match);
          return;
        }
      }
      for (final rz in jakartaRiskZoneItems) {
        if (pointInPolygon(coords.latitude, coords.longitude, rz.polygonRing)) {
          if (mounted) _showRiskZoneSheet(rz);
          return;
        }
      }
    }
  }

  Future<void> _openGoogleMapsUrl(String url) async {
    final uri = Uri.parse(url);
    try {
      final launched = await launchUrl(
        uri,
        mode: LaunchMode.externalApplication,
      );
      if (!launched) {
        await launchUrl(uri, mode: LaunchMode.platformDefault);
      }
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Tidak dapat membuka aplikasi Google Maps.'),
        ),
      );
    }
  }

  String _googleMapsPinRouteUrl(double lat, double lng) {
    return 'https://www.google.com/maps/dir/?api=1&destination=$lat,$lng';
  }

  String _googleMapsUrlForHospitalName(String name) {
    final q = name.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
    for (final r in widget.titikRujukan) {
      final rName = r.nama.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
      if (rName == q || rName.contains(q) || q.contains(rName)) {
        return _googleMapsPinRouteUrl(r.lat, r.lng);
      }
    }
    return 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent('$name DKI Jakarta')}';
  }

  void _showRujukanSheet(TitikRujukan item) {
    final (label, badgeColor) = switch (item.kategori) {
      'rs_pemerintah' => ('RS Pemerintah', const Color(0xFF0284C7)),
      'rs_swasta' => ('RS Swasta', const Color(0xFFD97706)),
      'puskesmas' => ('Puskesmas', const Color(0xFF059669)),
      'pustu' => ('Puskesmas Pembantu', const Color(0xFF10B981)),
      _ => ('Faskes Rujukan', const Color(0xFF0EA5E9)),
    };

    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: badgeColor),
                    ),
                    child: Text(
                      label,
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                item.nama,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (item.telepon != null && item.telepon!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  'Telp: ${item.telepon}',
                  style: const TextStyle(
                    color: Color(0xFF38BDF8),
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
              if (item.alamat != null && item.alamat!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  item.alamat!,
                  style: const TextStyle(
                    color: Color(0xFFCBD5E1),
                    fontSize: 12.5,
                  ),
                ),
              ],
              if (item.keterangan != null && item.keterangan!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  item.keterangan!,
                  style: const TextStyle(
                    color: Color(0xFF94A3B8),
                    fontSize: 12,
                  ),
                ),
              ],
              const SizedBox(height: 14),
              SizedBox(
                height: 44,
                child: ElevatedButton.icon(
                  onPressed: () => unawaited(
                    _openGoogleMapsUrl(
                      _googleMapsPinRouteUrl(item.lat, item.lng),
                    ),
                  ),
                  icon: const Icon(Icons.directions_rounded, size: 19),
                  label: const Text('Buka Rute Google Maps'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0EA5E9),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    textStyle: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPlotingItemSheet(PlotingItem item) {
    final (label, badgeColor) = switch (item.tipe) {
      'tenda' => ('Tenda Medis', const Color(0xFF0284C7)),
      'ambulans_pk3d' => ('Ambulans PK3D', const Color(0xFFEC4899)),
      'ambulans_dinkes' => ('Ambulans Dinkes', const Color(0xFF16A34A)),
      'mobil_pmi' => ('Mobil PMI', const Color(0xFFDC2626)),
      'label_lokasi' => ('Label Lokasi', const Color(0xFFDC2626)),
      'stage' => ('Stage', const Color(0xFFE11D48)),
      'vip' => ('Area VIP', const Color(0xFFCA8A04)),
      _ => ('Titik Ploting', const Color(0xFF0284C7)),
    };

    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: badgeColor),
                    ),
                    child: Text(
                      label,
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                item.nama,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (item.keterangan != null && item.keterangan!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  item.keterangan!,
                  style: const TextStyle(
                    color: Color(0xFFCBD5E1),
                    fontSize: 12.5,
                  ),
                ),
              ],
              const SizedBox(height: 6),
              Text(
                '${item.lat.toStringAsFixed(6)}, ${item.lng.toStringAsFixed(6)}',
                style: const TextStyle(
                  color: Color(0xFF64748B),
                  fontSize: 11.5,
                  fontFamily: 'monospace',
                ),
              ),
              const SizedBox(height: 14),
              SizedBox(
                height: 44,
                child: ElevatedButton.icon(
                  onPressed: () => unawaited(
                    _openGoogleMapsUrl(
                      _googleMapsPinRouteUrl(item.lat, item.lng),
                    ),
                  ),
                  icon: const Icon(Icons.directions_rounded, size: 19),
                  label: const Text('Buka Google Maps'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0EA5E9),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    textStyle: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showEvacuationSheet(JalurEvakuasi jalur) {
    final primaryUrl = jalur.rsTerdekat.isNotEmpty
        ? _googleMapsUrlForHospitalName(jalur.rsTerdekat.first.nama)
        : _googleMapsPinRouteUrl(jalur.endLat, jalur.endLng);

    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0x2EE11D48),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: const Color(0xFFE11D48)),
                    ),
                    child: const Text(
                      'JALUR EVAKUASI',
                      style: TextStyle(
                        color: Color(0xFFFDA4AF),
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                jalur.namaJalur,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (jalur.catatan != null && jalur.catatan!.isNotEmpty) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0x1FE11D48),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: const Color(0x4DE11D48)),
                  ),
                  child: Text(
                    'Catatan: ${jalur.catatan}',
                    style: const TextStyle(
                      color: Color(0xFFFECDD3),
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              const Text(
                'RUMAH SAKIT TERDEKAT',
                style: TextStyle(
                  color: Color(0xFF94A3B8),
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.6,
                ),
              ),
              const SizedBox(height: 6),
              if (jalur.rsTerdekat.isEmpty)
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF111822),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: const Color(0xFF1E293B)),
                  ),
                  child: const Text(
                    'Belum ada RS terdekat yang ditambahkan oleh admin.',
                    style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
                  ),
                )
              else
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 240),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: jalur.rsTerdekat.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 6),
                    itemBuilder: (_, idx) {
                      final rs = jalur.rsTerdekat[idx];
                      return Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF111822),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: const Color(0xFF1E293B)),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${idx + 1}. ${rs.nama.toUpperCase()}${rs.jarak.isNotEmpty ? " : ${rs.jarak}" : ""}',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            InkWell(
                              onTap: () => unawaited(
                                _openGoogleMapsUrl(
                                  _googleMapsUrlForHospitalName(rs.nama),
                                ),
                              ),
                              borderRadius: BorderRadius.circular(8),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0x260EA5E9),
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: const Color(0x660EA5E9),
                                  ),
                                ),
                                child: const Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.directions_rounded,
                                      size: 13,
                                      color: Color(0xFF38BDF8),
                                    ),
                                    SizedBox(width: 4),
                                    Text(
                                      'Rute',
                                      style: TextStyle(
                                        color: Color(0xFF38BDF8),
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              const SizedBox(height: 14),
              SizedBox(
                height: 44,
                child: ElevatedButton.icon(
                  onPressed: () => unawaited(_openGoogleMapsUrl(primaryUrl)),
                  icon: const Icon(Icons.directions_rounded, size: 19),
                  label: const Text('Buka Rute Google Maps'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFE11D48),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    textStyle: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showRadarZoneSheet(ZonaRisiko z) {
    final badgeColor = switch (z.tingkatRisiko) {
      'Tinggi' => const Color(0xFFEF4444),
      'Sedang' => const Color(0xFFF59E0B),
      _ => const Color(0xFF10B981),
    };

    // Collect all rings in the concentric group if available
    final groupRings = z.groupId != null
        ? (widget.radarZones
            .where((item) => item.groupId == z.groupId)
            .toList()
          ..sort((a, b) => a.radiusMeter.compareTo(b.radiusMeter)))
        : [z];

    final cleanTitle = z.namaZona.split(' — ').first.trim();

    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: badgeColor),
                    ),
                    child: Text(
                      'Radar Kejadian • ${z.tingkatRisiko}',
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const Spacer(),
                  Text(
                    z.wilayah,
                    style: const TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 11.5,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                cleanTitle.isEmpty ? z.namaZona : cleanTitle,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Status: ${z.jenisRisiko} • Diperbarui: ${formatWibTime(z.createdAt)}',
                style: const TextStyle(
                  color: Color(0xFF94A3B8),
                  fontSize: 11.5,
                ),
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFF111822),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF1E293B)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'RADIUS CINCIN RADAR',
                      style: TextStyle(
                        color: Color(0xFF94A3B8),
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 6),
                    for (var i = 0; i < groupRings.length; i++) ...[
                      Builder(builder: (_) {
                        final ring = groupRings[i];
                        final ringColor = switch (ring.tingkatRisiko) {
                          'Tinggi' => const Color(0xFFEF4444),
                          'Sedang' => const Color(0xFFF59E0B),
                          _ => const Color(0xFF10B981),
                        };
                        final inner = (ring.innerRadiusMeter ?? 0).round();
                        final outer = ring.radiusMeter.round();
                        final isSelected = ring.id == z.id;
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: Row(
                            children: [
                              Container(
                                width: 9,
                                height: 9,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: ringColor,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  'Ring ${i + 1} (${ring.tingkatRisiko}): ${inner > 0 ? "$inner m – " : "0 – "}$outer m',
                                  style: TextStyle(
                                    color: isSelected
                                        ? Colors.white
                                        : const Color(0xFFCBD5E1),
                                    fontSize: 12,
                                    fontWeight: isSelected
                                        ? FontWeight.w800
                                        : FontWeight.w500,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      }),
                    ],
                  ],
                ),
              ),
              if (z.deskripsi != null && z.deskripsi!.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  z.deskripsi!,
                  style: const TextStyle(
                    color: Color(0xFFCBD5E1),
                    fontSize: 12.5,
                  ),
                ),
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        unawaited(animateTo(z.latitude, z.longitude, zoom: 16.0));
                      },
                      icon: const Icon(Icons.center_focus_strong_rounded,
                          size: 17),
                      label: const Text('Fokus Titik'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF38BDF8),
                        side: const BorderSide(color: Color(0x6638BDF8)),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: () => unawaited(
                        _openGoogleMapsUrl(
                          _googleMapsPinRouteUrl(z.latitude, z.longitude),
                        ),
                      ),
                      icon: const Icon(Icons.directions_rounded, size: 17),
                      label: const Text('Navigasi'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0EA5E9),
                        foregroundColor: Colors.white,
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              if (widget.isAdmin && widget.onToggleRadarPublish != null) ...[
                const SizedBox(height: 8),
                ElevatedButton.icon(
                  onPressed: () async {
                    Navigator.of(ctx).pop();
                    await widget.onToggleRadarPublish!(
                      z,
                      !z.isPublishedToPetugas,
                    );
                  },
                  icon: Icon(
                    z.isPublishedToPetugas
                        ? Icons.visibility_off_rounded
                        : Icons.visibility_rounded,
                    size: 18,
                  ),
                  label: Text(
                    z.isPublishedToPetugas
                        ? 'Sembunyikan dari Petugas (Live)'
                        : 'Tampilkan ke Petugas (Draft)',
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: z.isPublishedToPetugas
                        ? const Color(0x26F59E0B)
                        : const Color(0xFF10B981),
                    foregroundColor: z.isPublishedToPetugas
                        ? const Color(0xFFFCD34D)
                        : const Color(0xFF090B0F),
                    elevation: 0,
                    side: z.isPublishedToPetugas
                        ? const BorderSide(color: Color(0x66F59E0B))
                        : BorderSide.none,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                ),
              ],
              if (widget.isAdmin && widget.onDeleteRadarZone != null) ...[
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: () async {
                    Navigator.of(ctx).pop();
                    await widget.onDeleteRadarZone!(z);
                  },
                  icon: const Icon(Icons.delete_outline_rounded, size: 18),
                  label: Text(
                    z.groupId != null
                        ? 'Hapus 3 Cincin Zona Radar Ini'
                        : 'Hapus Zona Radar',
                  ),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFFFCA5A5),
                    side: const BorderSide(color: Color(0x66EF4444)),
                    backgroundColor: const Color(0x1AEF4444),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  void _showRiskZoneSheet(RiskZoneInfo rz) {
    final badgeColor = rz.tingkatRisiko == 'Tinggi'
        ? const Color(0xFFEF4444)
        : const Color(0xFFF59E0B);

    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: badgeColor),
                    ),
                    child: Text(
                      'Risiko ${rz.tingkatRisiko} • IRBI ${rz.indeksIrbi}',
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const Spacer(),
                  Text(
                    rz.wilayah,
                    style: const TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 11.5,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                rz.namaZona,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Jenis Bahaya: ${rz.kerentanan}',
                style: const TextStyle(
                  color: Color(0xFF38BDF8),
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                rz.deskripsi,
                style: const TextStyle(
                  color: Color(0xFFCBD5E1),
                  fontSize: 12.5,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Sumber & Pembaruan: IRBI 2025 & InaRISK BNPB DKI Jakarta',
                style: TextStyle(
                  color: Color(0xFF64748B),
                  fontSize: 11,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showGasPipelineSheet(JalurPipaGas pipe) {
    final badgeColor = switch (pipe.tekanan) {
      'tinggi' => const Color(0xFFFACC15),
      'rendah' => const Color(0xFFFDE047),
      _ => const Color(0xFFF59E0B),
    };
    final mid = pipe.midpointLngLat;

    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: badgeColor),
                    ),
                    child: Text(
                      'Jalur Pipa Gas • ${pipe.tekananLabel}',
                      style: TextStyle(
                        color: badgeColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const Spacer(),
                  if (pipe.diameter != null && pipe.diameter!.trim().isNotEmpty)
                    Text(
                      'Ø ${pipe.diameter}',
                      style: const TextStyle(
                        color: Color(0xFFE2E8F0),
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                pipe.namaJalur,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Operator: ${pipe.operatorName?.trim().isNotEmpty == true ? pipe.operatorName : '-'} • ${pipe.coordinates.length} titik koordinat',
                style: const TextStyle(
                  color: Color(0xFF94A3B8),
                  fontSize: 12,
                ),
              ),
              if (pipe.keterangan != null &&
                  pipe.keterangan!.trim().isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  pipe.keterangan!,
                  style: const TextStyle(
                    color: Color(0xFFCBD5E1),
                    fontSize: 12.5,
                  ),
                ),
              ],
              if (mid != null) ...[
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      unawaited(
                        _openGoogleMapsUrl(
                          'https://www.google.com/maps/search/?api=1&query=${mid[1]},${mid[0]}',
                        ),
                      );
                    },
                    icon: const Icon(Icons.map_rounded, size: 18),
                    label: const Text('Buka Titik di Google Maps'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFFACC15),
                      foregroundColor: const Color(0xFF090B0F),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                      textStyle: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _saveConcentricRadar() async {
    if (_draftLat == null ||
        _draftLng == null ||
        widget.onSaveRadarGroup == null) {
      return;
    }
    if (_kuningRadius <= _merahRadius || _hijauRadius <= _kuningRadius) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Validasi: Radius Merah < Kuning < Hijau.'),
          backgroundColor: Color(0xFFEF4444),
        ),
      );
      return;
    }

    setState(() => _savingRadar = true);
    try {
      await widget.onSaveRadarGroup!(
        namaZona: _radarNameController.text.trim().isEmpty
            ? 'Zona Radar'
            : _radarNameController.text.trim(),
        latitude: _draftLat!,
        longitude: _draftLng!,
        merahRadius: _merahRadius,
        kuningRadius: _kuningRadius,
        hijauRadius: _hijauRadius,
      );
      if (!mounted) return;
      setState(() {
        _isAddingRadar = false;
        _draftLat = null;
        _draftLng = null;
      });
      _syncDraftRadarGeoJson();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Zona Radar 3 Cincin berhasil disimpan.'),
          backgroundColor: Color(0xFF10B981),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Gagal menyimpan radar: $e'),
          backgroundColor: const Color(0xFFEF4444),
        ),
      );
    } finally {
      if (mounted) setState(() => _savingRadar = false);
    }
  }

  int get _activeLayerCount {
    var c = 0;
    if (_showRiskLayer) c++;
    if (_showRadarLayer) c++;
    if (_showOfficersLayer) c++;
    if (_showPlotingLayer) c++;
    if (_showEvacuationLayer) c++;
    if (_showHospitalLayer) c++;
    if (_showPuskesmasLayer) c++;
    if (_showTrafficLayer) c++;
    if (_showGasPipelineLayer) c++;
    return c;
  }

  void _openLayerStyleSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          void toggle(VoidCallback fn) {
            setState(fn);
            setSheetState(() {});
          }

          return SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: const Color(0xFF334155),
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Basemap & Layer Peta',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'GAYA PETA UTAMA',
                    style: TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.6,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: MapBasemap.values.map((style) {
                      final active = _basemap == style;
                      return GestureDetector(
                        onTap: () {
                          if (_basemap == style) return;
                          toggle(() {
                            _styleReady = false;
                            _basemap = style;
                          });
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 11,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: active
                                ? const Color(0xFF0EA5E9)
                                : const Color(0xFF111822),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: active
                                  ? const Color(0xFF38BDF8)
                                  : const Color(0xFF1E293B),
                            ),
                          ),
                          child: Text(
                            style == MapBasemap.esriGis
                                ? '${style.label} (Utama)'
                                : style.label,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: active ? Colors.white : const Color(0xFFCBD5E1),
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'LAYER OPERASIONAL',
                    style: TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.6,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      _LayerChip(
                        icon: Icons.layers_rounded,
                        label: 'Risiko',
                        active: _showRiskLayer,
                        activeColor: const Color(0xFFEF4444),
                        onTap: () {
                          toggle(() => _showRiskLayer = !_showRiskLayer);
                          _syncRiskGeoJson();
                        },
                      ),
                      _LayerChip(
                        icon: Icons.radar_rounded,
                        label: 'Radar',
                        active: _showRadarLayer,
                        activeColor: const Color(0xFFF59E0B),
                        onTap: () {
                          toggle(() => _showRadarLayer = !_showRadarLayer);
                          _syncRadarGeoJson();
                          _updateRadarPulseTimer();
                        },
                      ),
                      _LayerChip(
                        icon: Icons.location_on_rounded,
                        label: widget.isAdmin ? 'Petugas' : 'Rekan',
                        active: _showOfficersLayer,
                        activeColor: const Color(0xFF10B981),
                        onTap: () {
                          toggle(() => _showOfficersLayer = !_showOfficersLayer);
                          unawaited(_syncOfficerMarkers());
                        },
                      ),
                      _LayerChip(
                        icon: Icons.flag_rounded,
                        label: 'Ploting',
                        active: _showPlotingLayer,
                        activeColor: const Color(0xFF38BDF8),
                        onTap: () {
                          toggle(() => _showPlotingLayer = !_showPlotingLayer);
                          _syncPlotingGeoJson();
                        },
                      ),
                      _LayerChip(
                        icon: Icons.route_rounded,
                        label: 'Evakuasi',
                        active: _showEvacuationLayer,
                        activeColor: const Color(0xFFF43F5E),
                        onTap: () {
                          toggle(() =>
                              _showEvacuationLayer = !_showEvacuationLayer);
                          _syncEvacuationGeoJson();
                        },
                      ),
                      _LayerChip(
                        icon: Icons.local_hospital_rounded,
                        label: 'RS',
                        active: _showHospitalLayer,
                        activeColor: const Color(0xFF0EA5E9),
                        onTap: () {
                          toggle(() => _showHospitalLayer = !_showHospitalLayer);
                          _syncRujukanGeoJson();
                        },
                      ),
                      _LayerChip(
                        icon: Icons.medical_services_rounded,
                        label: 'Puskesmas',
                        active: _showPuskesmasLayer,
                        activeColor: const Color(0xFF10B981),
                        onTap: () {
                          toggle(() =>
                              _showPuskesmasLayer = !_showPuskesmasLayer);
                          _syncRujukanGeoJson();
                        },
                      ),
                      _LayerChip(
                        icon: Icons.traffic_rounded,
                        label: 'Lalu Lintas',
                        active: _showTrafficLayer,
                        activeColor: const Color(0xFF22C55E),
                        onTap: () {
                          toggle(() => _showTrafficLayer = !_showTrafficLayer);
                          unawaited(_syncTrafficLayer());
                        },
                      ),
                      _LayerChip(
                        icon: Icons.local_fire_department_rounded,
                        label: 'Pipa Gas',
                        active: _showGasPipelineLayer,
                        activeColor: const Color(0xFFFACC15),
                        onTap: () {
                          toggle(() =>
                              _showGasPipelineLayer = !_showGasPipelineLayer);
                          _syncGasPipelineGeoJson();
                        },
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _openAdminPublishSheet() {
    final namaCtrl = TextEditingController();
    final ketCtrl = TextEditingController();
    var kategori = 'kegiatan';
    var saving = false;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final uniqueRadars = <String, ZonaRisiko>{};
          for (final z in widget.radarZones) {
            final key = z.groupId ?? z.id;
            uniqueRadars.putIfAbsent(key, () => z);
          }
          final radarItems = uniqueRadars.values.toList();

          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.72,
            minChildSize: 0.45,
            maxChildSize: 0.92,
            builder: (_, scrollCtrl) => SafeArea(
              child: ListView(
                controller: scrollCtrl,
                padding: EdgeInsets.fromLTRB(
                  16,
                  12,
                  16,
                  MediaQuery.of(ctx).viewInsets.bottom + 20,
                ),
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: const Color(0xFF334155),
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Publikasi ke Akun Petugas',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 15.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Item baru otomatis Draft Admin. Aktifkan sakelar agar tampil di Web & APK Petugas.',
                    style: TextStyle(color: Color(0xFF94A3B8), fontSize: 11.5),
                  ),
                  if (widget.onCreateKegiatanPloting != null) ...[
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF111822),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFF1E293B)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Buat Plotingan Baru (Default Draft)',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: GestureDetector(
                                  onTap: () =>
                                      setSheetState(() => kategori = 'kegiatan'),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 8,
                                      horizontal: 10,
                                    ),
                                    decoration: BoxDecoration(
                                      color: kategori == 'kegiatan'
                                          ? const Color(0x2614B8A6)
                                          : const Color(0xFF0D1118),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: kategori == 'kegiatan'
                                            ? const Color(0xFF2DD4BF)
                                            : const Color(0xFF1E293B),
                                      ),
                                    ),
                                    child: const Text(
                                      'Ploting Kegiatan',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: GestureDetector(
                                  onTap: () => setSheetState(
                                      () => kategori = 'krisis_kesehatan'),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 8,
                                      horizontal: 10,
                                    ),
                                    decoration: BoxDecoration(
                                      color: kategori == 'krisis_kesehatan'
                                          ? const Color(0x26F43F5E)
                                          : const Color(0xFF0D1118),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: kategori == 'krisis_kesehatan'
                                            ? const Color(0xFFFB7185)
                                            : const Color(0xFF1E293B),
                                      ),
                                    ),
                                    child: const Text(
                                      'Krisis Kesehatan',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: namaCtrl,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12.5,
                            ),
                            decoration: const InputDecoration(
                              isDense: true,
                              hintText: 'Nama (mis. KRISIS BANJIR JAKTIM)',
                              hintStyle: TextStyle(color: Color(0xFF64748B)),
                            ),
                          ),
                          const SizedBox(height: 8),
                          ElevatedButton(
                            onPressed: saving
                                ? null
                                : () async {
                                    if (namaCtrl.text.trim().isEmpty) return;
                                    setSheetState(() => saving = true);
                                    try {
                                      await widget.onCreateKegiatanPloting!(
                                        nama: namaCtrl.text,
                                        kategori: kategori,
                                        keterangan: ketCtrl.text,
                                      );
                                      namaCtrl.clear();
                                      ketCtrl.clear();
                                    } finally {
                                      if (ctx.mounted) {
                                        setSheetState(() => saving = false);
                                      }
                                    }
                                  },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF0EA5E9),
                              foregroundColor: Colors.white,
                            ),
                            child: Text(
                              saving ? 'Menyimpan...' : 'Simpan Draft Plotingan',
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 14),
                  const Text(
                    'PLOTING KEGIATAN & KRISIS KESEHATAN',
                    style: TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  if (widget.kegiatanList.isEmpty)
                    const Text(
                      'Belum ada plotingan.',
                      style: TextStyle(color: Color(0xFF64748B), fontSize: 12),
                    )
                  else
                    ...widget.kegiatanList.map((k) {
                      final live = k.isPublishedToPetugas;
                      return ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          k.namaKegiatan,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          '${k.isKrisisKesehatan ? "Krisis Kesehatan" : "Ploting Kegiatan"} • ${live ? "Live di Petugas" : "Draft Admin"}',
                          style: TextStyle(
                            color: live
                                ? const Color(0xFF34D399)
                                : const Color(0xFFFBBF24),
                            fontSize: 11,
                          ),
                        ),
                        trailing: Switch(
                          value: live,
                          activeThumbColor: const Color(0xFF10B981),
                          onChanged: widget.onToggleKegiatanPublish == null
                              ? null
                              : (val) async {
                                  await widget.onToggleKegiatanPublish!(
                                      k.id, val);
                                  if (ctx.mounted) setSheetState(() {});
                                },
                        ),
                      );
                    }),
                  const SizedBox(height: 12),
                  const Text(
                    'ZONA RADAR RISIKO',
                    style: TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  if (radarItems.isEmpty)
                    const Text(
                      'Belum ada zona radar.',
                      style: TextStyle(color: Color(0xFF64748B), fontSize: 12),
                    )
                  else
                    ...radarItems.map((z) {
                      final live = z.isPublishedToPetugas;
                      return ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          z.namaZona,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          live ? 'Live di Petugas' : 'Draft Admin',
                          style: TextStyle(
                            color: live
                                ? const Color(0xFF34D399)
                                : const Color(0xFFFBBF24),
                            fontSize: 11,
                          ),
                        ),
                        trailing: Switch(
                          value: live,
                          activeThumbColor: const Color(0xFF10B981),
                          onChanged: widget.onToggleRadarPublish == null
                              ? null
                              : (val) async {
                                  await widget.onToggleRadarPublish!(z, val);
                                  if (ctx.mounted) setSheetState(() {});
                                },
                        ),
                      );
                    }),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        MapLibreMap(
          styleString: _basemap.styleString,
          initialCameraPosition: CameraPosition(
            target: widget.initialCenter,
            zoom: widget.initialZoom,
            tilt: 45,
          ),
          onMapCreated: (controller) {
            _mapController = controller;
          },
          onStyleLoadedCallback: () => unawaited(_onStyleLoaded()),
          featureTapsTriggersMapClick: true,
          onMapClick: (point, latLng) =>
              unawaited(_handleMapClick(point, latLng)),
          compassEnabled: true,
          myLocationEnabled: false,
          rotateGesturesEnabled: true,
          tiltGesturesEnabled: true,
        ),

        // Overlays wrapped in SafeArea to prevent clash with status bar, punch-holes, or gesture bar
        Positioned.fill(
          child: SafeArea(
            child: Stack(
              children: [
                // Compact Top-Right Floating Pill (Clean White Glass)
                Positioned(
                  top: 10,
                  right: 10,
                  child: Material(
                    color: Colors.white.withValues(alpha: 0.94),
                    borderRadius: BorderRadius.circular(14),
                    elevation: 4,
                    shadowColor: const Color(0x260F172A),
                    child: InkWell(
                      onTap: _openLayerStyleSheet,
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 40),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.layers_rounded,
                              size: 16,
                              color: Color(0xFF0284C7),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              '${_basemap.label} • $_activeLayerCount Layer',
                              style: const TextStyle(
                                color: Color(0xFF0F172A),
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(width: 4),
                            const Icon(
                              Icons.keyboard_arrow_down_rounded,
                              size: 16,
                              color: Color(0xFF64748B),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),

                // Mini Traffic Legend (Clean White Glass, only when Traffic layer is ON)
                if (_showTrafficLayer)
                  Positioned(
                    top: 58,
                    right: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.94),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x180F172A),
                            blurRadius: 8,
                            offset: Offset(0, 2),
                          ),
                        ],
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          _LegendDot(color: Color(0xFF16A34A), label: 'Lancar'),
                          SizedBox(width: 8),
                          _LegendDot(color: Color(0xFFD97706), label: 'Padat'),
                          SizedBox(width: 8),
                          _LegendDot(color: Color(0xFFDC2626), label: 'Macet'),
                        ],
                      ),
                    ),
                  ),

                // Mini Gas Pipeline Legend (Clean White Glass, only when Pipa Gas layer is ON)
                if (_showGasPipelineLayer)
                  Positioned(
                    top: _showTrafficLayer ? 92 : 58,
                    right: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.94),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFFDE047)),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x180F172A),
                            blurRadius: 8,
                            offset: Offset(0, 2),
                          ),
                        ],
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          _LegendDot(
                            color: Color(0xFFEAB308),
                            label: 'Pipa Tinggi',
                          ),
                          SizedBox(width: 8),
                          _LegendDot(
                            color: Color(0xFFD97706),
                            label: 'Menengah',
                          ),
                          SizedBox(width: 8),
                          _LegendDot(
                            color: Color(0xFFFACC15),
                            label: 'Rendah',
                          ),
                        ],
                      ),
                    ),
                  ),

                // Bottom-Left Controls (Petugas quick pills or Admin "+ Radar" & "Publikasi")
                if (widget.extraBottomLeftControls != null)
                  Positioned(
                    bottom: 24,
                    left: 12,
                    right: 12,
                    child: Align(
                      alignment: Alignment.bottomLeft,
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: widget.extraBottomLeftControls!,
                      ),
                    ),
                  )
                else if (widget.isAdmin &&
                    widget.onSaveRadarGroup != null &&
                    !_isAddingRadar)
                  Positioned(
                    bottom: 24,
                    left: 12,
                    right: 12,
                    child: Align(
                      alignment: Alignment.bottomLeft,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          ElevatedButton.icon(
                            onPressed: () {
                              setState(() {
                                _isAddingRadar = true;
                                _draftLat = null;
                                _draftLng = null;
                              });
                              _syncDraftRadarGeoJson();
                            },
                            icon: const Icon(
                              Icons.add_location_alt_rounded,
                              size: 16,
                            ),
                            label: const Text('Radar'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFFF59E0B),
                              foregroundColor: const Color(0xFF090B0F),
                              minimumSize: const Size(0, 42),
                              elevation: 3,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(13),
                              ),
                              textStyle: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          ElevatedButton.icon(
                            onPressed: _openAdminPublishSheet,
                            icon: const Icon(
                              Icons.visibility_rounded,
                              size: 16,
                            ),
                            label: const Text('Publikasi'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor:
                                  Colors.white.withValues(alpha: 0.94),
                              foregroundColor: const Color(0xFF0F172A),
                              minimumSize: const Size(0, 42),
                              elevation: 3,
                              side: const BorderSide(color: Color(0xFFE2E8F0)),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(13),
                              ),
                              textStyle: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                // Admin Concentric 3-Ring Radar Builder Panel (Scrollable & Keyboard-Safe)
                if (widget.isAdmin && _isAddingRadar)
                  Positioned(
                    left: 10,
                    right: 10,
                    bottom: 10,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        maxHeight: MediaQuery.of(context).size.height * 0.48,
                      ),
                      child: SingleChildScrollView(
                        padding: EdgeInsets.only(
                          bottom: MediaQuery.of(context).viewInsets.bottom,
                        ),
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.97),
                            borderRadius: BorderRadius.circular(18),
                            border:
                                Border.all(color: const Color(0xFFE2E8F0)),
                            boxShadow: const [
                              BoxShadow(
                                color: Color(0x220F172A),
                                blurRadius: 18,
                                offset: Offset(0, 6),
                              ),
                            ],
                          ),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                children: [
                                  const Icon(
                                    Icons.radar_rounded,
                                    size: 18,
                                    color: Color(0xFFD97706),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      _draftLat == null
                                          ? 'Ketuk peta untuk menentukan titik pusat'
                                          : 'Pusat: ${_draftLat!.toStringAsFixed(4)}, ${_draftLng!.toStringAsFixed(4)}',
                                      style: const TextStyle(
                                        color: Color(0xFF0F172A),
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                  IconButton(
                                    onPressed: () {
                                      setState(() {
                                        _isAddingRadar = false;
                                        _draftLat = null;
                                        _draftLng = null;
                                      });
                                      _syncDraftRadarGeoJson();
                                    },
                                    icon: const Icon(
                                      Icons.close_rounded,
                                      color: Color(0xFF64748B),
                                      size: 20,
                                    ),
                                    visualDensity: VisualDensity.compact,
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              TextField(
                                controller: _radarNameController,
                                style: const TextStyle(
                                  color: Color(0xFF0F172A),
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                ),
                                decoration: InputDecoration(
                                  isDense: true,
                                  labelText: 'Nama Zona Radar',
                                  labelStyle: const TextStyle(
                                    color: Color(0xFF64748B),
                                    fontSize: 12,
                                  ),
                                  filled: true,
                                  fillColor: const Color(0xFFF8FAFC),
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(10),
                                    borderSide: const BorderSide(
                                      color: Color(0xFFCBD5E1),
                                    ),
                                  ),
                                  enabledBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(10),
                                    borderSide: const BorderSide(
                                      color: Color(0xFFCBD5E1),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 8),
                              _RadiusSliderRow(
                                label: 'Merah',
                                color: const Color(0xFFDC2626),
                                value: _merahRadius,
                                min: 50,
                                max: 2500,
                                onChanged: (v) {
                                  setState(() {
                                    _merahRadius = v;
                                    if (_kuningRadius <= _merahRadius) {
                                      _kuningRadius = _merahRadius + 150;
                                    }
                                    if (_hijauRadius <= _kuningRadius) {
                                      _hijauRadius = _kuningRadius + 200;
                                    }
                                  });
                                  _syncDraftRadarGeoJson();
                                },
                              ),
                              _RadiusSliderRow(
                                label: 'Kuning',
                                color: const Color(0xFFD97706),
                                value: _kuningRadius,
                                min: 100,
                                max: 4000,
                                onChanged: (v) {
                                  setState(() {
                                    _kuningRadius = v < _merahRadius + 50
                                        ? _merahRadius + 50
                                        : v;
                                    if (_hijauRadius <= _kuningRadius) {
                                      _hijauRadius = _kuningRadius + 200;
                                    }
                                  });
                                  _syncDraftRadarGeoJson();
                                },
                              ),
                              _RadiusSliderRow(
                                label: 'Hijau',
                                color: const Color(0xFF059669),
                                value: _hijauRadius,
                                min: 200,
                                max: 6000,
                                onChanged: (v) {
                                  setState(() {
                                    _hijauRadius = v < _kuningRadius + 50
                                        ? _kuningRadius + 50
                                        : v;
                                  });
                                  _syncDraftRadarGeoJson();
                                },
                              ),
                              const SizedBox(height: 8),
                              SizedBox(
                                height: 42,
                                child: ElevatedButton(
                                  onPressed: _savingRadar || _draftLat == null
                                      ? null
                                      : () => unawaited(_saveConcentricRadar()),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: const Color(0xFF0284C7),
                                    foregroundColor: Colors.white,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(11),
                                    ),
                                    textStyle: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  child: Text(
                                    _savingRadar
                                        ? 'Menyimpan...'
                                        : 'Simpan 3 Cincin Radar',
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _LayerChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final Color activeColor;
  final VoidCallback onTap;

  const _LayerChip({
    required this.icon,
    required this.label,
    required this.active,
    required this.activeColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
        decoration: BoxDecoration(
          color: active ? activeColor.withValues(alpha: 0.18) : Colors.transparent,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 13,
              color: active ? activeColor : const Color(0xFF94A3B8),
            ),
            const SizedBox(width: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: active ? activeColor : const Color(0xFF94A3B8),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LegendDot extends StatelessWidget {
  final Color color;
  final String label;

  const _LegendDot({required this.color, required this.label});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(shape: BoxShape.circle, color: color),
        ),
        const SizedBox(width: 4),
        Text(
          label,
          style: const TextStyle(
            color: Color(0xFF1E293B),
            fontSize: 10.5,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}

class _RadiusSliderRow extends StatelessWidget {
  final String label;
  final Color color;
  final double value;
  final double min;
  final double max;
  final ValueChanged<double> onChanged;

  const _RadiusSliderRow({
    required this.label,
    required this.color,
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(
          width: 48,
          child: Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        Expanded(
          child: SliderTheme(
            data: SliderTheme.of(context).copyWith(
              trackHeight: 2.5,
              thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
              overlayShape: const RoundSliderOverlayShape(overlayRadius: 12),
            ),
            child: Slider(
              value: value.clamp(min, max),
              min: min,
              max: max,
              activeColor: color,
              inactiveColor: const Color(0xFFE2E8F0),
              onChanged: onChanged,
            ),
          ),
        ),
        SizedBox(
          width: 54,
          child: Text(
            '${value.round()} m',
            textAlign: TextAlign.right,
            style: const TextStyle(
              color: Color(0xFF0F172A),
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    );
  }
}
