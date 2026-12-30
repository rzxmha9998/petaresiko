import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import '../data/jakarta_risk_zones.dart';
import '../models/tracking_models.dart';
import '../services/gps_tracking_service.dart';
import '../utils/map_icon_generator.dart';
import 'login_screen.dart';

class LiveMapScreen extends StatefulWidget {
  const LiveMapScreen({super.key});

  @override
  State<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends State<LiveMapScreen> {
  final _supabase = Supabase.instance.client;

  MapLibreMapController? _mapController;
  bool _styleReady = false;

  OfficerProfile? _myProfile;
  GpsTrackingService? _gpsService;
  RealtimeChannel? _realtimeChannel;

  List<ZonaRisiko> _radarZones = [];
  List<TitikRujukan> _titikRujukan = [];
  List<KegiatanPloting> _kegiatanList = [];
  List<PlotingItem> _plotingItems = [];
  List<JalurEvakuasi> _jalurEvakuasi = [];
  final Map<String, OfficerProfile> _peerProfiles = {};
  final Map<String, OfficerLivePosition> _peerPositions = {};
  final Map<String, Symbol> _symbolsById = {};

  MapBasemap _basemap = MapBasemap.dark;
  bool _showRiskLayer = true;
  bool _showRadarLayer = true;
  bool _showPeersLayer = true;
  bool _showPlotingLayer = true;
  bool _showEvacuationLayer = true;
  bool _showRujukanLayer = false;
  bool _isOnDuty = true;
  bool _loggingOut = false;

  String? get _activeKegiatanId =>
      _kegiatanList.isNotEmpty ? _kegiatanList.first.id : null;

  List<PlotingItem> get _activePlotingItems {
    final activeId = _activeKegiatanId;
    if (activeId == null) return _plotingItems;
    return _plotingItems.where((item) => item.kegiatanId == activeId).toList();
  }

  List<JalurEvakuasi> get _activeJalurEvakuasi {
    final activeId = _activeKegiatanId;
    if (activeId == null) return _jalurEvakuasi;
    return _jalurEvakuasi
        .where((j) => j.kegiatanId == activeId || j.kegiatanId == null)
        .toList();
  }

  @override
  void initState() {
    super.initState();
    unawaited(_bootstrap());
  }

  Future<void> _bootstrap() async {
    final user = _supabase.auth.currentUser;
    if (user == null) {
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
      );
      return;
    }

    final profileData = await _supabase
        .from('profiles')
        .select()
        .eq('id', user.id)
        .maybeSingle();

    if (profileData != null) {
      _myProfile = OfficerProfile.fromJson(profileData);
    } else {
      _myProfile = OfficerProfile(
        id: user.id,
        namaLengkap: user.email ?? 'Petugas',
        unitTim: 'TRC',
        role: 'petugas',
        isOnline: true,
      );
    }

    _gpsService = GpsTrackingService(_supabase, user.id);
    _gpsService!.telemetry.addListener(_onTelemetryChanged);

    await _loadInitialMapData(user.id);
    _subscribeRealtime(user.id);

    if (mounted) setState(() {});
    await _gpsService!.start();
  }

  Future<void> _loadInitialMapData(String myId) async {
    try {
      final results = await Future.wait<dynamic>([
        _supabase
            .from('zona_risiko')
            .select()
            .order('created_at', ascending: false),
        _supabase
            .from('profiles')
            .select()
            .eq('role', 'petugas')
            .neq('id', myId),
        _supabase.rpc('get_latest_officer_locations'),
        _supabase
            .from('titik_rujukan')
            .select()
            .eq('is_valid_coord', true)
            .inFilter('kategori', ['rs_pemerintah', 'rs_swasta'])
            .order('nama', ascending: true),
        _supabase
            .from('kegiatan_ploting')
            .select()
            .order('created_at', ascending: false),
        _supabase
            .from('ploting_items')
            .select()
            .order('created_at', ascending: true),
        _supabase
            .from('jalur_evakuasi')
            .select()
            .order('urutan', ascending: true),
      ]);

      final zonesRaw = results[0] as List<dynamic>;
      final peersRaw = results[1] as List<dynamic>;
      final locsRaw = results[2] as List<dynamic>;
      final rujukanRaw = results[3] as List<dynamic>;
      final kegiatanRaw = results[4] as List<dynamic>;
      final plotingRaw = results[5] as List<dynamic>;
      final evacRaw = results[6] as List<dynamic>;

      _radarZones = zonesRaw
          .map((e) => ZonaRisiko.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _titikRujukan = rujukanRaw
          .map((e) => TitikRujukan.fromJson(Map<String, dynamic>.from(e as Map)))
          .where((r) => r.isValidCoord)
          .toList();

      _kegiatanList = kegiatanRaw
          .map((e) => KegiatanPloting.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _plotingItems = plotingRaw
          .map((e) => PlotingItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _jalurEvakuasi = evacRaw
          .map((e) => JalurEvakuasi.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      for (final p in peersRaw) {
        final prof = OfficerProfile.fromJson(Map<String, dynamic>.from(p as Map));
        _peerProfiles[prof.id] = prof;
      }

      for (final l in locsRaw) {
        final pos = OfficerLivePosition.fromJson(Map<String, dynamic>.from(l as Map));
        if (pos.petugasId != myId && !_peerPositions.containsKey(pos.petugasId)) {
          _peerPositions[pos.petugasId] = pos;
        }
      }

      _syncRadarGeoJson();
      _syncEvacuationGeoJson();
      _syncPlotingGeoJson();
      _syncRujukanGeoJson();
      await _syncMarkers();
    } catch (_) {}
  }

  void _subscribeRealtime(String myId) {
    _realtimeChannel = _supabase
        .channel('flutter-petugas-$myId')
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'profiles',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) return;
            final updated = OfficerProfile.fromJson(payload.newRecord);
            if (updated.id == myId || updated.role != 'petugas') return;
            _peerProfiles[updated.id] = updated;
            if (mounted) setState(() {});
            unawaited(_syncMarkers());
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'officer_live_positions',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) return;
            final loc = OfficerLivePosition.fromJson(payload.newRecord);
            if (loc.petugasId == myId) return;
            _peerPositions[loc.petugasId] = loc;
            if (mounted) setState(() {});
            unawaited(_syncMarkers());
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'zona_risiko',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.insert) {
              _radarZones.insert(0, ZonaRisiko.fromJson(payload.newRecord));
            } else if (payload.eventType == PostgresChangeEvent.update) {
              final z = ZonaRisiko.fromJson(payload.newRecord);
              final idx = _radarZones.indexWhere((x) => x.id == z.id);
              if (idx != -1) _radarZones[idx] = z;
            } else if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _radarZones.removeWhere((x) => x.id == oldId);
            }
            _syncRadarGeoJson();
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'titik_rujukan',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _titikRujukan.removeWhere((x) => x.id == oldId);
            } else {
              final row = TitikRujukan.fromJson(payload.newRecord);
              _titikRujukan.removeWhere((x) => x.id == row.id);
              if (row.isValidCoord &&
                  (row.kategori == 'rs_pemerintah' || row.kategori == 'rs_swasta')) {
                _titikRujukan.add(row);
              }
            }
            _syncRujukanGeoJson();
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'kegiatan_ploting',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.insert) {
              final row = KegiatanPloting.fromJson(payload.newRecord);
              _kegiatanList.removeWhere((x) => x.id == row.id);
              _kegiatanList.insert(0, row);
            } else if (payload.eventType == PostgresChangeEvent.update) {
              final row = KegiatanPloting.fromJson(payload.newRecord);
              final idx = _kegiatanList.indexWhere((x) => x.id == row.id);
              if (idx != -1) _kegiatanList[idx] = row;
            } else if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _kegiatanList.removeWhere((x) => x.id == oldId);
            }
            _syncPlotingGeoJson();
            _syncEvacuationGeoJson();
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'ploting_items',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.insert) {
              final row = PlotingItem.fromJson(payload.newRecord);
              _plotingItems.removeWhere((x) => x.id == row.id);
              _plotingItems.add(row);
            } else if (payload.eventType == PostgresChangeEvent.update) {
              final row = PlotingItem.fromJson(payload.newRecord);
              final idx = _plotingItems.indexWhere((x) => x.id == row.id);
              if (idx != -1) {
                _plotingItems[idx] = row;
              } else {
                _plotingItems.add(row);
              }
            } else if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _plotingItems.removeWhere((x) => x.id == oldId);
            }
            _syncPlotingGeoJson();
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'jalur_evakuasi',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.insert) {
              final row = JalurEvakuasi.fromJson(payload.newRecord);
              _jalurEvakuasi.removeWhere((x) => x.id == row.id);
              _jalurEvakuasi.add(row);
            } else if (payload.eventType == PostgresChangeEvent.update) {
              final row = JalurEvakuasi.fromJson(payload.newRecord);
              final idx = _jalurEvakuasi.indexWhere((x) => x.id == row.id);
              if (idx != -1) {
                _jalurEvakuasi[idx] = row;
              } else {
                _jalurEvakuasi.add(row);
              }
            } else if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _jalurEvakuasi.removeWhere((x) => x.id == oldId);
            }
            _jalurEvakuasi.sort((a, b) => a.urutan.compareTo(b.urutan));
            _syncEvacuationGeoJson();
          },
        )
        .subscribe();
  }

  void _onTelemetryChanged() {
    if (!mounted) return;
    setState(() {});
    unawaited(_syncMarkers());
  }

  Future<void> _onStyleLoaded() async {
    final controller = _mapController;
    if (controller == null) return;

    _symbolsById.clear();

    try {
      final ByteData data = await rootBundle.load('assets/ambulance-marker.png');
      await controller.addImage('ambulance', data.buffer.asUint8List());
    } catch (_) {}

    // Load Ploting & RS Rujukan custom icons cleanly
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
    } catch (_) {}

    // 1. Jakarta Flood Risk Zones Layer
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

    // 2. Concentric 3-Ring Radar Zones Layer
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
    } catch (_) {}

    // 3. Jalur Evakuasi Corridor Arrows + Auto-Fit Street Labels (Read-Only)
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

    // 4. Titik Rujukan RS Pemerintah & RS Swasta (Read-Only Toggle)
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
            0.34,
            14,
            0.46,
            17,
            0.58,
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

    // 5. Ploting Kegiatan (Tenda, Ambulans PK3D/Dinkes, Label Lokasi, Stage, VIP)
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
    _syncEvacuationGeoJson();
    _syncRujukanGeoJson();
    _syncPlotingGeoJson();
    await _syncMarkers();
  }

  void _syncEvacuationGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final polyFeatures = <Map<String, dynamic>>[];
    final labelFeatures = <Map<String, dynamic>>[];

    if (_showEvacuationLayer) {
      for (final j in _activeJalurEvakuasi) {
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
      for (final item in _activePlotingItems) {
        final (iconName, baseScale) = switch (item.tipe) {
          'tenda' => ('ploting-tenda', 0.56),
          'ambulans_pk3d' => ('ploting-ambulans-pk3d', 0.48),
          'ambulans_dinkes' => ('ploting-ambulans-dinkes', 0.54),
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

  void _syncRujukanGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final features = <Map<String, dynamic>>[];
    if (_showRujukanLayer) {
      for (final r in _titikRujukan) {
        if (!r.isValidCoord) continue;
        final iconName =
            r.kategori == 'rs_pemerintah' ? 'rs-pemerintah' : 'rs-swasta';
        features.add({
          'type': 'Feature',
          'properties': {
            'id': r.id,
            'nama': r.nama,
            '_icon': iconName,
          },
          'geometry': {
            'type': 'Point',
            'coordinates': [r.lng, r.lat],
          },
        });
      }
    }

    unawaited(
      controller.setGeoJsonSource('titik-rujukan-source', {
        'type': 'FeatureCollection',
        'features': features,
      }),
    );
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
      for (final z in _radarZones) {
        final color = switch (z.tingkatRisiko) {
          'Tinggi' => '#ef4444',
          'Sedang' => '#f59e0b',
          _ => '#10b981',
        };
        final outer = createCircleRingCoords(z.latitude, z.longitude, z.radiusMeter);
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
            '_fillColor': color,
            '_strokeColor': color,
            '_opacity': z.fillOpacity ?? 0.22,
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

  List<({OfficerProfile profile, OfficerLivePosition? position})>
      _getActivePeers() {
    final list = <({OfficerProfile profile, OfficerLivePosition? position})>[];
    for (final prof in _peerProfiles.values) {
      final pos = _peerPositions[prof.id];
      if (isOfficerSessionActive(prof.isOnline, prof.lastSeen, pos?.updatedAt)) {
        list.add((profile: prof, position: pos));
      }
    }
    return list;
  }

  Future<void> _syncMarkers() async {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final desired = <String, ({double lat, double lng, String label})>{};

    if (_showPeersLayer) {
      for (final item in _getActivePeers()) {
        final pos = item.position;
        if (pos == null) continue;
        desired[item.profile.id] = (
          lat: pos.latitude,
          lng: pos.longitude,
          label: item.profile.namaLengkap,
        );
      }
    }

    final myTel = _gpsService?.telemetry.value;
    if (_isOnDuty &&
        myTel != null &&
        myTel.latitude != null &&
        myTel.longitude != null) {
      desired['__self__'] = (
        lat: myTel.latitude!,
        lng: myTel.longitude!,
        label: '${_myProfile?.namaLengkap ?? "Anda"} (Anda)',
      );
    }

    final toRemove = _symbolsById.keys.where((k) => !desired.containsKey(k)).toList();
    for (final id in toRemove) {
      final sym = _symbolsById.remove(id);
      if (sym != null) {
        try {
          await controller.removeSymbol(sym);
        } catch (_) {}
      }
    }

    for (final entry in desired.entries) {
      final id = entry.key;
      final info = entry.value;
      final existing = _symbolsById[id];
      if (existing == null) {
        try {
          final sym = await controller.addSymbol(
            SymbolOptions(
              geometry: LatLng(info.lat, info.lng),
              iconImage: 'ambulance',
              iconSize: 1.65,
              iconRotate: 0.0, // Selalu tegak 0 derajat
              textField: info.label,
              textOffset: const Offset(0, 1.9),
              textSize: 10.5,
              textColor: '#f4f4f5',
              textHaloColor: '#090b0f',
              textHaloWidth: 1.6,
            ),
          );
          _symbolsById[id] = sym;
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
    for (final r in _titikRujukan) {
      final rName = r.nama.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
      if (rName == q || rName.contains(q) || q.contains(rName)) {
        return _googleMapsPinRouteUrl(r.lat, r.lng);
      }
    }
    return 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent('$name DKI Jakarta')}';
  }

  void _handleMapClick(LatLng coords) {
    if (_showRujukanLayer) {
      TitikRujukan? nearestRs;
      var bestDist = 75.0;
      for (final r in _titikRujukan) {
        if (!r.isValidCoord) continue;
        final d = haversineMeters(coords.latitude, coords.longitude, r.lat, r.lng);
        if (d <= bestDist) {
          bestDist = d;
          nearestRs = r;
        }
      }
      if (nearestRs != null) {
        _showRujukanSheet(nearestRs);
        return;
      }
    }

    if (_showPlotingLayer) {
      PlotingItem? nearestPloting;
      var bestDist = 45.0;
      for (final item in _activePlotingItems) {
        final d = haversineMeters(
          coords.latitude,
          coords.longitude,
          item.lat,
          item.lng,
        );
        if (d <= bestDist) {
          bestDist = d;
          nearestPloting = item;
        }
      }
      if (nearestPloting != null) {
        _showPlotingItemSheet(nearestPloting);
        return;
      }
    }

    if (_showEvacuationLayer) {
      JalurEvakuasi? nearestEvac;
      var bestDist = 60.0;
      for (final j in _activeJalurEvakuasi) {
        final d = distancePointToSegmentMeters(
          coords.latitude,
          coords.longitude,
          j.startLat,
          j.startLng,
          j.endLat,
          j.endLng,
        );
        if (d <= bestDist) {
          bestDist = d;
          nearestEvac = j;
        }
      }
      if (nearestEvac != null) {
        _showEvacuationSheet(nearestEvac);
        return;
      }
    }

    if (_showRadarLayer) {
      final sortedZones = [..._radarZones]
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
          _showRadarZoneSheet(z);
          return;
        }
      }
    }

    if (_showRiskLayer) {
      for (final rz in jakartaRiskZoneItems) {
        if (pointInPolygon(coords.latitude, coords.longitude, rz.polygonRing)) {
          _showRiskZoneSheet(rz);
          return;
        }
      }
    }
  }

  void _showRujukanSheet(TitikRujukan item) {
    final isGov = item.kategori == 'rs_pemerintah';
    final badgeColor =
        isGov ? const Color(0xFF0284C7) : const Color(0xFFD97706);
    final label = isGov ? 'RS Pemerintah' : 'RS Swasta';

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
                      'Zona Radar • ${z.tingkatRisiko}',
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
                z.namaZona,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Radius: ${z.innerRadiusMeter != null && z.innerRadiusMeter! > 0 ? "${z.innerRadiusMeter!.round()} m – " : ""}${z.radiusMeter.round()} m • Kategori: ${z.jenisRisiko}',
                style: const TextStyle(
                  color: Color(0xFF38BDF8),
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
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
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Kerentanan: ${rz.kerentanan}',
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
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _toggleDuty() async {
    if (_gpsService == null) return;
    if (_isOnDuty) {
      setState(() => _isOnDuty = false);
      await _gpsService!.stop(updateOffline: true);
    } else {
      setState(() => _isOnDuty = true);
      await _gpsService!.start();
    }
    await _syncMarkers();
  }

  Future<void> _focusMyLocation() async {
    final tel = _gpsService?.telemetry.value;
    if (_mapController == null || tel?.latitude == null || tel?.longitude == null) {
      return;
    }
    await _mapController!.animateCamera(
      CameraUpdate.newLatLngZoom(
        LatLng(tel!.latitude!, tel.longitude!),
        15.8,
      ),
    );
  }

  void _openPeersSheet() {
    final activePeers = _getActivePeers();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0D1118),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        side: BorderSide(color: Color(0xFF1E293B)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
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
                Text(
                  'Rekan Petugas Aktif (${activePeers.length})',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                if (activePeers.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: const Color(0xFF111822),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFF1E293B)),
                    ),
                    child: const Text(
                      'Belum ada rekan petugas lain yang sedang bertugas saat ini.',
                      style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12.5),
                    ),
                  )
                else
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 280),
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: activePeers.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (_, index) {
                        final item = activePeers[index];
                        final pos = item.position;
                        final gpsLive = isOfficerGpsLive(pos?.updatedAt);
                        return Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 10,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFF111822),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFF1E293B)),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 9,
                                height: 9,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: gpsLive
                                      ? const Color(0xFF34D399)
                                      : const Color(0xFF64748B),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      item.profile.namaLengkap,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${item.profile.unitTim} • ${pos != null ? "${pos.kecepatanKmh.toStringAsFixed(1)} km/j" : "Menunggu GPS"}',
                                      style: const TextStyle(
                                        color: Color(0xFF94A3B8),
                                        fontSize: 11.5,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (pos != null)
                                IconButton(
                                  onPressed: () {
                                    Navigator.of(ctx).pop();
                                    unawaited(
                                      _mapController?.animateCamera(
                                        CameraUpdate.newLatLngZoom(
                                          LatLng(pos.latitude, pos.longitude),
                                          15.8,
                                        ),
                                      ),
                                    );
                                  },
                                  icon: const Icon(
                                    Icons.navigation_rounded,
                                    color: Color(0xFF38BDF8),
                                    size: 20,
                                  ),
                                  tooltip: 'Fokus ke rekan',
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _handleLogout() async {
    setState(() => _loggingOut = true);
    try {
      await _gpsService?.stop(updateOffline: true);
      await _supabase.auth.signOut();
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
      );
    } finally {
      if (mounted) setState(() => _loggingOut = false);
    }
  }

  @override
  void dispose() {
    if (_realtimeChannel != null) {
      unawaited(_supabase.removeChannel(_realtimeChannel!));
    }
    _gpsService?.telemetry.removeListener(_onTelemetryChanged);
    _gpsService?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tel = _gpsService?.telemetry.value ??
        const GpsTelemetry(status: TrackingStateStatus.searching);
    final activePeersCount = _getActivePeers().length;

    final statusText = !_isOnDuty
        ? 'Berhenti'
        : switch (tel.status) {
            TrackingStateStatus.active => 'Aktif',
            TrackingStateStatus.denied => 'Izin Ditolak',
            TrackingStateStatus.error => 'Error GPS',
            TrackingStateStatus.stopped => 'Berhenti',
            TrackingStateStatus.searching => 'Mencari GPS',
          };

    final statusColor = !_isOnDuty
        ? const Color(0xFF94A3B8)
        : switch (tel.status) {
            TrackingStateStatus.active => const Color(0xFF34D399),
            TrackingStateStatus.denied ||
            TrackingStateStatus.error =>
              const Color(0xFFF87171),
            _ => const Color(0xFFFBBF24),
          };

    return Scaffold(
      backgroundColor: const Color(0xFF090B0F),
      body: SafeArea(
        child: Column(
          children: [
            // Compact Top Header
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: const BoxDecoration(
                color: Color(0xFF0D1118),
                border: Border(
                  bottom: BorderSide(color: Color(0xFF1E293B)),
                ),
              ),
              child: Row(
                children: [
                  Image.asset('assets/logo-pk3d.png', height: 24),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Text(
                              'SiagaGIS',
                              style: TextStyle(
                                color: Color(0xFF38BDF8),
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                _myProfile?.namaLengkap ?? 'Petugas PK3D',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                        Text(
                          'Sistem Informasi Geografis Siaga Risiko • Unit ${_myProfile?.unitTim ?? "TRC"}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Color(0xFF94A3B8),
                            fontSize: 10.5,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: statusColor.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: statusColor.withValues(alpha: 0.45),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          _isOnDuty
                              ? Icons.wifi_tethering_rounded
                              : Icons.portable_wifi_off_rounded,
                          size: 13,
                          color: statusColor,
                        ),
                        const SizedBox(width: 5),
                        Text(
                          statusText,
                          style: TextStyle(
                            color: statusColor,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Dominant MapLibre Native Viewport
            Expanded(
              child: Stack(
                children: [
                  MapLibreMap(
                    styleString: _basemap.styleString,
                    initialCameraPosition: const CameraPosition(
                      target: LatLng(-6.2088, 106.8456),
                      zoom: 12.8,
                      tilt: 45,
                    ),
                    onMapCreated: (controller) {
                      _mapController = controller;
                    },
                    onStyleLoadedCallback: () => unawaited(_onStyleLoaded()),
                    onMapClick: (_, latLng) => _handleMapClick(latLng),
                    compassEnabled: true,
                    myLocationEnabled: false,
                    rotateGesturesEnabled: true,
                    tiltGesturesEnabled: true,
                  ),

                  // 1-Row Scrollable Compact Toolbar (Layers + Map Styles)
                  Positioned(
                    top: 10,
                    right: 10,
                    left: 10,
                    child: Align(
                      alignment: Alignment.centerRight,
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0D1118),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFF1E293B)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              _ToolbarChip(
                                icon: Icons.layers_rounded,
                                label: 'Risiko',
                                active: _showRiskLayer,
                                activeColor: const Color(0xFFEF4444),
                                onTap: () {
                                  setState(() => _showRiskLayer = !_showRiskLayer);
                                  _syncRiskGeoJson();
                                },
                              ),
                              const SizedBox(width: 4),
                              _ToolbarChip(
                                icon: Icons.radar_rounded,
                                label: 'Radar',
                                active: _showRadarLayer,
                                activeColor: const Color(0xFFF59E0B),
                                onTap: () {
                                  setState(() => _showRadarLayer = !_showRadarLayer);
                                  _syncRadarGeoJson();
                                },
                              ),
                              const SizedBox(width: 4),
                              _ToolbarChip(
                                icon: Icons.location_on_rounded,
                                label: 'Rekan',
                                active: _showPeersLayer,
                                activeColor: const Color(0xFF10B981),
                                onTap: () {
                                  setState(() => _showPeersLayer = !_showPeersLayer);
                                  unawaited(_syncMarkers());
                                },
                              ),
                              const SizedBox(width: 4),
                              _ToolbarChip(
                                icon: Icons.flag_rounded,
                                label: 'Ploting',
                                active: _showPlotingLayer,
                                activeColor: const Color(0xFF38BDF8),
                                onTap: () {
                                  setState(() => _showPlotingLayer = !_showPlotingLayer);
                                  _syncPlotingGeoJson();
                                },
                              ),
                              const SizedBox(width: 4),
                              _ToolbarChip(
                                icon: Icons.route_rounded,
                                label: 'Evakuasi',
                                active: _showEvacuationLayer,
                                activeColor: const Color(0xFFF43F5E),
                                onTap: () {
                                  setState(() => _showEvacuationLayer = !_showEvacuationLayer);
                                  _syncEvacuationGeoJson();
                                },
                              ),
                              const SizedBox(width: 4),
                              _ToolbarChip(
                                icon: Icons.local_hospital_rounded,
                                label: 'RS',
                                active: _showRujukanLayer,
                                activeColor: const Color(0xFF0EA5E9),
                                onTap: () {
                                  setState(() => _showRujukanLayer = !_showRujukanLayer);
                                  _syncRujukanGeoJson();
                                },
                              ),
                              Container(
                                width: 1,
                                height: 18,
                                margin: const EdgeInsets.symmetric(horizontal: 6),
                                color: const Color(0xFF1E293B),
                              ),
                              for (final style in MapBasemap.values) ...[
                                _StyleChip(
                                  label: style.label,
                                  selected: _basemap == style,
                                  onTap: () {
                                    if (_basemap == style) return;
                                    setState(() {
                                      _styleReady = false;
                                      _basemap = style;
                                    });
                                  },
                                ),
                                if (style != MapBasemap.values.last)
                                  const SizedBox(width: 3),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),

                  // Bottom Floating Action Buttons (clear of MapLibre attribution)
                  Positioned(
                    bottom: 38,
                    left: 12,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _FloatingActionPill(
                          icon: Icons.my_location_rounded,
                          iconColor: const Color(0xFF38BDF8),
                          label: 'Lokasi Saya',
                          enabled: tel.latitude != null,
                          onTap: () => unawaited(_focusMyLocation()),
                        ),
                        const SizedBox(width: 8),
                        _FloatingActionPill(
                          icon: Icons.group_rounded,
                          iconColor: const Color(0xFF34D399),
                          label: 'Rekan ($activePeersCount)',
                          enabled: true,
                          onTap: _openPeersSheet,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Minimalist Bottom Telemetry & Controls
            Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
              decoration: const BoxDecoration(
                color: Color(0xFF0D1118),
                border: Border(
                  top: BorderSide(color: Color(0xFF1E293B)),
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (tel.errorMessage != null) ...[
                    Container(
                      width: double.infinity,
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 7,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0x26EF4444),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0x66EF4444)),
                      ),
                      child: Text(
                        tel.errorMessage!,
                        style: const TextStyle(
                          color: Color(0xFFFCA5A5),
                          fontSize: 11,
                        ),
                      ),
                    ),
                  ],
                  Row(
                    children: [
                      Expanded(
                        child: _TelemetryItem(
                          label: 'STATUS',
                          value: statusText,
                          valueColor: statusColor,
                        ),
                      ),
                      Expanded(
                        child: _TelemetryItem(
                          label: 'KECEPATAN',
                          value: '${tel.speedKmh.toStringAsFixed(1)} km/j',
                        ),
                      ),
                      Expanded(
                        child: _TelemetryItem(
                          label: 'AKURASI',
                          value: tel.accuracyMeters != null
                              ? '± ${tel.accuracyMeters!.round()} m'
                              : '—',
                        ),
                      ),
                      Expanded(
                        child: _TelemetryItem(
                          label: 'TERAKHIR KIRIM',
                          value: formatWibTime(tel.lastSentAt)
                              .replaceAll(' WIB', ''),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        flex: 3,
                        child: SizedBox(
                          height: 44,
                          child: ElevatedButton.icon(
                            onPressed: () => unawaited(_toggleDuty()),
                            icon: Icon(
                              _isOnDuty
                                  ? Icons.stop_rounded
                                  : Icons.play_arrow_rounded,
                              size: 20,
                            ),
                            label: Text(_isOnDuty ? 'Berhenti' : 'Mulai Tugas'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: _isOnDuty
                                  ? const Color(0x26F59E0B)
                                  : const Color(0xFF10B981),
                              foregroundColor: _isOnDuty
                                  ? const Color(0xFFFCD34D)
                                  : const Color(0xFF090B0F),
                              elevation: 0,
                              side: _isOnDuty
                                  ? const BorderSide(color: Color(0x80F59E0B))
                                  : BorderSide.none,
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
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        flex: 2,
                        child: SizedBox(
                          height: 44,
                          child: OutlinedButton.icon(
                            onPressed: _loggingOut ? null : _handleLogout,
                            icon: const Icon(Icons.logout_rounded, size: 18),
                            label: Text(_loggingOut ? 'Keluar...' : 'Logout'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: const Color(0xFFFCA5A5),
                              side: const BorderSide(color: Color(0x66EF4444)),
                              backgroundColor: const Color(0x1AEF4444),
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
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ToolbarChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final Color activeColor;
  final VoidCallback onTap;

  const _ToolbarChip({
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

class _StyleChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _StyleChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFF38BDF8) : Colors.transparent,
          borderRadius: BorderRadius.circular(7),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? const Color(0xFF090B0F) : const Color(0xFF94A3B8),
          ),
        ),
      ),
    );
  }
}

class _FloatingActionPill extends StatelessWidget {
  final IconData icon;
  final Color iconColor;
  final String label;
  final bool enabled;
  final VoidCallback onTap;

  const _FloatingActionPill({
    required this.icon,
    required this.iconColor,
    required this.label,
    required this.enabled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: enabled ? 1.0 : 0.45,
      child: Material(
        color: const Color(0xFF0D1118),
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(12),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFF1E293B)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 15, color: iconColor),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TelemetryItem extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;

  const _TelemetryItem({
    required this.label,
    required this.value,
    this.valueColor,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 10,
            letterSpacing: 0.5,
            color: Color(0xFF64748B),
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: valueColor ?? Colors.white,
          ),
        ),
      ],
    );
  }
}
