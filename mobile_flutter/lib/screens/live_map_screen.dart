import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../data/jakarta_risk_zones.dart';
import '../models/tracking_models.dart';
import '../services/gps_tracking_service.dart';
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
  final Map<String, OfficerProfile> _peerProfiles = {};
  final Map<String, OfficerLivePosition> _peerPositions = {};
  final Map<String, Symbol> _symbolsById = {};

  MapBasemap _basemap = MapBasemap.dark;
  bool _showRiskLayer = true;
  bool _showRadarLayer = true;
  bool _showPeersLayer = true;
  bool _isOnDuty = true;
  bool _loggingOut = false;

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
      final zonesRaw = await _supabase
          .from('zona_risiko')
          .select()
          .order('created_at', ascending: false);
      final peersRaw = await _supabase
          .from('profiles')
          .select()
          .eq('role', 'petugas')
          .neq('id', myId);
      final locsRaw = await _supabase.rpc('get_latest_officer_locations');

      _radarZones = (zonesRaw as List<dynamic>)
          .map((e) => ZonaRisiko.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      for (final p in (peersRaw as List<dynamic>)) {
        final prof = OfficerProfile.fromJson(Map<String, dynamic>.from(p as Map));
        _peerProfiles[prof.id] = prof;
      }

      for (final l in (locsRaw as List<dynamic>)) {
        final pos = OfficerLivePosition.fromJson(Map<String, dynamic>.from(l as Map));
        if (pos.petugasId != myId && !_peerPositions.containsKey(pos.petugasId)) {
          _peerPositions[pos.petugasId] = pos;
        }
      }

      _syncRadarGeoJson();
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

    _styleReady = true;
    try {
      await controller.setSymbolIconAllowOverlap(true);
      await controller.setSymbolIconIgnorePlacement(true);
      await controller.setSymbolTextAllowOverlap(true);
    } catch (_) {}
    _syncRiskGeoJson();
    _syncRadarGeoJson();
    await _syncMarkers();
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

  void _handleMapClick(LatLng coords) {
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
