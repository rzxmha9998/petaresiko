import 'dart:async';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../models/tracking_models.dart';
import '../services/gps_tracking_service.dart';
import '../widgets/siagagis_map_view.dart';
import 'login_screen.dart';

class LiveMapScreen extends StatefulWidget {
  const LiveMapScreen({super.key});

  @override
  State<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends State<LiveMapScreen> {
  final _supabase = Supabase.instance.client;
  final _mapKey = GlobalKey<SiagaGisMapViewState>();

  OfficerProfile? _myProfile;
  GpsTrackingService? _gpsService;
  RealtimeChannel? _realtimeChannel;

  List<ZonaRisiko> _radarZones = [];
  List<TitikRujukan> _titikRujukan = [];
  List<KegiatanPloting> _kegiatanList = [];
  List<PlotingItem> _plotingItems = [];
  List<JalurEvakuasi> _jalurEvakuasi = [];
  List<JalurPipaGas> _jalurPipaGas = [];
  final Map<String, OfficerProfile> _peerProfiles = {};
  final Map<String, OfficerLivePosition> _peerPositions = {};

  bool _isOnDuty = true;
  bool _loggingOut = false;

  Set<String> get _publishedKegiatanIds => _kegiatanList
      .where((k) => k.isPublishedToPetugas)
      .map((k) => k.id)
      .toSet();

  List<PlotingItem> get _activePlotingItems {
    final ids = _publishedKegiatanIds;
    if (ids.isEmpty) return [];
    return _plotingItems.where((item) => ids.contains(item.kegiatanId)).toList();
  }

  List<JalurEvakuasi> get _activeJalurEvakuasi {
    final ids = _publishedKegiatanIds;
    return _jalurEvakuasi
        .where((j) => j.kegiatanId == null || ids.contains(j.kegiatanId))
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
            .eq('is_published_to_petugas', true)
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
            .inFilter('kategori', [
              'rs_pemerintah',
              'rs_swasta',
              'puskesmas',
              'pustu',
            ])
            .order('nama', ascending: true),
        _supabase
            .from('kegiatan_ploting')
            .select()
            .eq('is_published_to_petugas', true)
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

      final pipaGasRaw = <dynamic>[];
      for (var from = 0; from < 10000; from += 1000) {
        final chunk = await _supabase
            .from('jalur_pipa_gas')
            .select()
            .order('created_at', ascending: false)
            .range(from, from + 999);
        final rows = chunk as List<dynamic>;
        if (rows.isEmpty) break;
        pipaGasRaw.addAll(rows);
        if (rows.length < 1000) break;
      }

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
          .map((e) =>
              KegiatanPloting.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _plotingItems = plotingRaw
          .map((e) => PlotingItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _jalurEvakuasi = evacRaw
          .map((e) => JalurEvakuasi.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _jalurPipaGas = pipaGasRaw
          .map((e) => JalurPipaGas.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _peerProfiles.clear();
      for (final p in peersRaw) {
        final prof =
            OfficerProfile.fromJson(Map<String, dynamic>.from(p as Map));
        _peerProfiles[prof.id] = prof;
      }

      _peerPositions.clear();
      for (final l in locsRaw) {
        final pos =
            OfficerLivePosition.fromJson(Map<String, dynamic>.from(l as Map));
        if (pos.petugasId != myId && !_peerPositions.containsKey(pos.petugasId)) {
          _peerPositions[pos.petugasId] = pos;
        }
      }

      if (mounted) setState(() {});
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
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'zona_risiko',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _radarZones.removeWhere((x) => x.id == oldId);
            } else {
              final z = ZonaRisiko.fromJson(payload.newRecord);
              _radarZones.removeWhere((x) => x.id == z.id);
              if (z.isPublishedToPetugas) {
                _radarZones.insert(0, z);
              }
            }
            if (mounted) setState(() {});
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'titik_rujukan',
          callback: (payload) {
            const allowedCats = {
              'rs_pemerintah',
              'rs_swasta',
              'puskesmas',
              'pustu',
            };
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _titikRujukan.removeWhere((x) => x.id == oldId);
            } else {
              final row = TitikRujukan.fromJson(payload.newRecord);
              _titikRujukan.removeWhere((x) => x.id == row.id);
              if (row.isValidCoord && allowedCats.contains(row.kategori)) {
                _titikRujukan.add(row);
                _titikRujukan.sort((a, b) => a.nama.compareTo(b.nama));
              }
            }
            if (mounted) setState(() {});
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'kegiatan_ploting',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _kegiatanList.removeWhere((x) => x.id == oldId);
            } else {
              final row = KegiatanPloting.fromJson(payload.newRecord);
              _kegiatanList.removeWhere((x) => x.id == row.id);
              if (row.isPublishedToPetugas) {
                _kegiatanList.insert(0, row);
                unawaited(
                  Future.wait<dynamic>([
                    _supabase
                        .from('ploting_items')
                        .select()
                        .eq('kegiatan_id', row.id),
                    _supabase
                        .from('jalur_evakuasi')
                        .select()
                        .eq('kegiatan_id', row.id),
                  ]).then((res) {
                    if (!mounted) return;
                    final pRaw = res[0] as List<dynamic>;
                    final jRaw = res[1] as List<dynamic>;
                    _plotingItems.removeWhere((i) => i.kegiatanId == row.id);
                    _plotingItems.addAll(
                      pRaw.map((e) => PlotingItem.fromJson(
                          Map<String, dynamic>.from(e as Map))),
                    );
                    _jalurEvakuasi.removeWhere((j) => j.kegiatanId == row.id);
                    _jalurEvakuasi.addAll(
                      jRaw.map((e) => JalurEvakuasi.fromJson(
                          Map<String, dynamic>.from(e as Map))),
                    );
                    _jalurEvakuasi.sort((a, b) => a.urutan.compareTo(b.urutan));
                    setState(() {});
                  }),
                );
              }
            }
            if (mounted) setState(() {});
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
            if (mounted) setState(() {});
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
            if (mounted) setState(() {});
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'jalur_pipa_gas',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _jalurPipaGas.removeWhere((x) => x.id == oldId);
            } else {
              final row = JalurPipaGas.fromJson(payload.newRecord);
              final idx = _jalurPipaGas.indexWhere((x) => x.id == row.id);
              if (idx != -1) {
                _jalurPipaGas[idx] = row;
              } else {
                _jalurPipaGas.insert(0, row);
              }
            }
            if (mounted) setState(() {});
          },
        )
        .subscribe();
  }

  void _onTelemetryChanged() {
    if (!mounted) return;
    setState(() {});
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

  List<MapOfficerMarker> _buildMapOfficers(GpsTelemetry tel) {
    final list = <MapOfficerMarker>[];
    for (final item in _getActivePeers()) {
      final pos = item.position;
      if (pos == null) continue;
      list.add(
        MapOfficerMarker(
          id: item.profile.id,
          label: item.profile.namaLengkap,
          unitTim: item.profile.unitTim,
          speedKmh: pos.kecepatanKmh,
          isGpsLive: isOfficerGpsLive(pos.updatedAt),
          lat: pos.latitude,
          lng: pos.longitude,
        ),
      );
    }

    if (_isOnDuty && tel.latitude != null && tel.longitude != null) {
      list.add(
        MapOfficerMarker(
          id: '__self__',
          label: '${_myProfile?.namaLengkap ?? "Anda"} (Anda)',
          unitTim: _myProfile?.unitTim ?? 'TRC',
          speedKmh: tel.speedKmh,
          isGpsLive: tel.status == TrackingStateStatus.active,
          lat: tel.latitude!,
          lng: tel.longitude!,
        ),
      );
    }
    return list;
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
    if (mounted) setState(() {});
  }

  Future<void> _focusMyLocation() async {
    final tel = _gpsService?.telemetry.value;
    if (tel?.latitude == null || tel?.longitude == null) return;
    await _mapKey.currentState?.animateTo(
      tel!.latitude!,
      tel.longitude!,
      zoom: 15.8,
    );
  }

  void _openPeersSheet() {
    final activePeers = _getActivePeers();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
        side: BorderSide(color: Color(0xFFE2E8F0)),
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
                      color: const Color(0xFFCBD5E1),
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  'Rekan Petugas Aktif (${activePeers.length})',
                  style: const TextStyle(
                    color: Color(0xFF0F172A),
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                if (activePeers.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: const Text(
                      'Belum ada rekan petugas lain yang sedang bertugas saat ini.',
                      style: TextStyle(color: Color(0xFF64748B), fontSize: 12.5),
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
                            color: const Color(0xFFF8FAFC),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 9,
                                height: 9,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: gpsLive
                                      ? const Color(0xFF10B981)
                                      : const Color(0xFF94A3B8),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            item.profile.namaLengkap,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              color: Color(0xFF0F172A),
                                              fontSize: 13,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                        if (item.profile.unitTim
                                                .trim()
                                                .toLowerCase() ==
                                            'trc ranger')
                                          Container(
                                            margin:
                                                const EdgeInsets.only(left: 6),
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 6,
                                              vertical: 2,
                                            ),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFFE0F2FE),
                                              borderRadius:
                                                  BorderRadius.circular(6),
                                              border: Border.all(
                                                  color:
                                                      const Color(0xFF7DD3FC)),
                                            ),
                                            child: const Text(
                                              'TRC Ranger',
                                              style: TextStyle(
                                                color: Color(0xFF0369A1),
                                                fontSize: 10,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${item.profile.unitTim} • ${pos != null ? "${pos.kecepatanKmh.toStringAsFixed(1)} km/j" : "Menunggu GPS"}',
                                      style: const TextStyle(
                                        color: Color(0xFF64748B),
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
                                      _mapKey.currentState?.animateTo(
                                        pos.latitude,
                                        pos.longitude,
                                        zoom: 15.8,
                                      ),
                                    );
                                  },
                                  icon: const Icon(
                                    Icons.navigation_rounded,
                                    color: Color(0xFF0284C7),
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
        ? const Color(0xFF64748B)
        : switch (tel.status) {
            TrackingStateStatus.active => const Color(0xFF059669),
            TrackingStateStatus.denied ||
            TrackingStateStatus.error =>
              const Color(0xFFDC2626),
            _ => const Color(0xFFD97706),
          };

    final statusBg = !_isOnDuty
        ? const Color(0xFFF1F5F9)
        : switch (tel.status) {
            TrackingStateStatus.active => const Color(0xFFECFDF5),
            TrackingStateStatus.denied ||
            TrackingStateStatus.error =>
              const Color(0xFFFEF2F2),
            _ => const Color(0xFFFFFBEB),
          };

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: SafeArea(
        child: Column(
          children: [
            // Clean White Top Header
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(
                  bottom: BorderSide(color: Color(0xFFE2E8F0)),
                ),
                boxShadow: [
                  BoxShadow(
                    color: Color(0x0A0F172A),
                    blurRadius: 10,
                    offset: Offset(0, 2),
                  ),
                ],
              ),
              child: Row(
                children: [
                  Image.asset('assets/logo-pk3d.png', height: 26),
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
                                color: Color(0xFF0284C7),
                                fontSize: 13,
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
                                  color: Color(0xFF0F172A),
                                  fontSize: 13.5,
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
                            color: Color(0xFF64748B),
                            fontSize: 10.5,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: statusBg,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: statusColor.withValues(alpha: 0.35),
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
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Shared Modular MapLibre Viewport (Read-Only Operational Layers + Tap Popups)
            Expanded(
              child: SiagaGisMapView(
                key: _mapKey,
                isAdmin: false,
                officers: _buildMapOfficers(tel),
                radarZones: _radarZones,
                titikRujukan: _titikRujukan,
                kegiatanList: _kegiatanList
                    .where((k) => k.isPublishedToPetugas)
                    .toList(),
                plotingItems: _activePlotingItems,
                jalurEvakuasiList: _activeJalurEvakuasi,
                jalurPipaGasList: _jalurPipaGas,
                extraBottomLeftControls: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _FloatingActionPill(
                      icon: Icons.my_location_rounded,
                      iconColor: const Color(0xFF0284C7),
                      label: 'Lokasi Saya',
                      enabled: tel.latitude != null,
                      onTap: () => unawaited(_focusMyLocation()),
                    ),
                    const SizedBox(width: 8),
                    _FloatingActionPill(
                      icon: Icons.center_focus_strong_rounded,
                      iconColor: const Color(0xFF0D9488),
                      label: 'Jakarta',
                      enabled: true,
                      onTap: () => unawaited(
                        _mapKey.currentState?.animateTo(
                          -6.2088,
                          106.8456,
                          zoom: 12.6,
                        ) ??
                            Future.value(),
                      ),
                    ),
                    const SizedBox(width: 8),
                    _FloatingActionPill(
                      icon: Icons.group_rounded,
                      iconColor: const Color(0xFF059669),
                      label: 'Rekan ($activePeersCount)',
                      enabled: true,
                      onTap: _openPeersSheet,
                    ),
                  ],
                ),
              ),
            ),

            // Clean White Bottom Telemetry & Field Action Card
            Container(
              padding: const EdgeInsets.fromLTRB(14, 11, 14, 12),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(
                  top: BorderSide(color: Color(0xFFE2E8F0)),
                ),
                boxShadow: [
                  BoxShadow(
                    color: Color(0x0E0F172A),
                    blurRadius: 14,
                    offset: Offset(0, -4),
                  ),
                ],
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
                        color: const Color(0xFFFEF2F2),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFFECACA)),
                      ),
                      child: Text(
                        tel.errorMessage!,
                        style: const TextStyle(
                          color: Color(0xFFB91C1C),
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Row(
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
                            label: 'KIRIM',
                            value: formatWibTime(tel.lastSentAt)
                                .replaceAll(' WIB', ''),
                          ),
                        ),
                      ],
                    ),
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
                                  ? const Color(0xFFFFFBEB)
                                  : const Color(0xFF059669),
                              foregroundColor: _isOnDuty
                                  ? const Color(0xFFB45309)
                                  : Colors.white,
                              elevation: 0,
                              side: _isOnDuty
                                  ? const BorderSide(color: Color(0xFFFCD34D))
                                  : BorderSide.none,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                              textStyle: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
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
                              foregroundColor: const Color(0xFFB91C1C),
                              side: const BorderSide(color: Color(0xFFFECACA)),
                              backgroundColor: const Color(0xFFFEF2F2),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                              textStyle: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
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
      opacity: enabled ? 1.0 : 0.48,
      child: Material(
        color: Colors.white.withValues(alpha: 0.94),
        borderRadius: BorderRadius.circular(13),
        elevation: 3,
        shadowColor: const Color(0x220F172A),
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(13),
          child: Container(
            constraints: const BoxConstraints(minHeight: 42),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(13),
              border: Border.all(color: const Color(0xFFE2E8F0)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 16, color: iconColor),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: const TextStyle(
                    color: Color(0xFF0F172A),
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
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
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            fontSize: 9.5,
            letterSpacing: 0.5,
            color: Color(0xFF64748B),
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w800,
            color: valueColor ?? const Color(0xFF0F172A),
          ),
        ),
      ],
    );
  }
}
