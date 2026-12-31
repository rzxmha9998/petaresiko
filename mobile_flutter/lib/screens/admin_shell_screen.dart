import 'dart:async';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../models/tracking_models.dart';
import 'admin_dashboard_screen.dart';
import 'admin_live_map_screen.dart';
import 'login_screen.dart';

class AdminShellScreen extends StatefulWidget {
  const AdminShellScreen({super.key});

  @override
  State<AdminShellScreen> createState() => _AdminShellScreenState();
}

class _AdminShellScreenState extends State<AdminShellScreen> {
  final _supabase = Supabase.instance.client;

  int _tabIndex = 0;
  bool _refreshing = false;
  DateTime _lastRefreshedAt = DateTime.now();

  final Map<String, OfficerProfile> _officerProfiles = {};
  final Map<String, OfficerLivePosition> _officerPositions = {};
  List<ZonaRisiko> _radarZones = [];
  List<TmaBanjir> _tmaList = [];
  List<TitikRujukan> _titikRujukan = [];
  List<KegiatanPloting> _kegiatanList = [];
  List<PlotingItem> _plotingItems = [];
  List<JalurEvakuasi> _jalurEvakuasi = [];
  List<JalurPipaGas> _jalurPipaGas = [];
  ({double lat, double lng, int seq})? _focusTarget;

  String? _selectedKegiatanId;
  bool _showAllPloting = false;

  String? get _activeKegiatanId {
    if (_selectedKegiatanId != null &&
        _kegiatanList.any((k) => k.id == _selectedKegiatanId)) {
      return _selectedKegiatanId;
    }
    return _kegiatanList.isNotEmpty ? _kegiatanList.first.id : null;
  }

  List<PlotingItem> get _activePlotingItems {
    if (_showAllPloting) return _plotingItems;
    final activeId = _activeKegiatanId;
    if (activeId == null) return _plotingItems;
    return _plotingItems.where((item) => item.kegiatanId == activeId).toList();
  }

  List<JalurEvakuasi> get _activeJalurEvakuasi {
    if (_showAllPloting) return _jalurEvakuasi;
    final activeId = _activeKegiatanId;
    if (activeId == null) return _jalurEvakuasi;
    return _jalurEvakuasi
        .where((j) => j.kegiatanId == activeId || j.kegiatanId == null)
        .toList();
  }

  RealtimeChannel? _realtimeChannel;
  Timer? _autoRefreshTimer;

  @override
  void initState() {
    super.initState();
    unawaited(_refreshAll());
    _subscribeRealtime();
    _autoRefreshTimer = Timer.periodic(
      const Duration(seconds: 30),
      (_) => unawaited(_refreshAll()),
    );
  }

  Future<void> _refreshAll() async {
    if (_refreshing) return;
    if (mounted) setState(() => _refreshing = true);

    try {
      final profsRaw = await _supabase
          .from('profiles')
          .select()
          .eq('role', 'petugas')
          .order('is_online', ascending: false);
      final locsRaw = await _supabase.rpc('get_latest_officer_locations');
      final zonesRaw = await _supabase
          .from('zona_risiko')
          .select()
          .order('created_at', ascending: false);
      final tmaRaw = await _supabase
          .from('tma_banjir')
          .select()
          .order('pintu_air', ascending: true);
      final rujukanRaw = await _supabase
          .from('titik_rujukan')
          .select()
          .eq('is_valid_coord', true)
          .inFilter('kategori', [
            'rs_pemerintah',
            'rs_swasta',
            'puskesmas',
            'pustu',
          ])
          .order('nama', ascending: true);
      final kegiatanRaw = await _supabase
          .from('kegiatan_ploting')
          .select()
          .order('created_at', ascending: false);
      final plotingRaw = await _supabase
          .from('ploting_items')
          .select()
          .order('created_at', ascending: true);
      final jalurRaw = await _supabase
          .from('jalur_evakuasi')
          .select()
          .order('urutan', ascending: true);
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

      _officerProfiles.clear();
      for (final p in (profsRaw as List<dynamic>)) {
        final prof = OfficerProfile.fromJson(Map<String, dynamic>.from(p as Map));
        _officerProfiles[prof.id] = prof;
      }

      _officerPositions.clear();
      for (final l in (locsRaw as List<dynamic>)) {
        final pos =
            OfficerLivePosition.fromJson(Map<String, dynamic>.from(l as Map));
        if (!_officerPositions.containsKey(pos.petugasId)) {
          _officerPositions[pos.petugasId] = pos;
        }
      }

      _radarZones = (zonesRaw as List<dynamic>)
          .map((e) => ZonaRisiko.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _tmaList = (tmaRaw as List<dynamic>)
          .map((e) => TmaBanjir.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _titikRujukan = (rujukanRaw as List<dynamic>)
          .map((e) => TitikRujukan.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _kegiatanList = (kegiatanRaw as List<dynamic>)
          .map((e) => KegiatanPloting.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _plotingItems = (plotingRaw as List<dynamic>)
          .map((e) => PlotingItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _jalurEvakuasi = (jalurRaw as List<dynamic>)
          .map((e) => JalurEvakuasi.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _jalurPipaGas = pipaGasRaw
          .map((e) => JalurPipaGas.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      _lastRefreshedAt = DateTime.now();
    } catch (_) {
    } finally {
      if (mounted) setState(() => _refreshing = false);
    }
  }

  void _subscribeRealtime() {
    _realtimeChannel = _supabase
        .channel('flutter-admin-realtime')
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'profiles',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) return;
            final prof = OfficerProfile.fromJson(payload.newRecord);
            if (prof.role != 'petugas') return;
            _officerProfiles[prof.id] = prof;
            if (mounted) setState(() {});
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'officer_live_positions',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) return;
            final pos = OfficerLivePosition.fromJson(payload.newRecord);
            _officerPositions[pos.petugasId] = pos;
            if (mounted) setState(() {});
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
            if (mounted) setState(() {});
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'tma_banjir',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.insert) {
              _tmaList.add(TmaBanjir.fromJson(payload.newRecord));
            } else if (payload.eventType == PostgresChangeEvent.update) {
              final t = TmaBanjir.fromJson(payload.newRecord);
              final idx = _tmaList.indexWhere((x) => x.id == t.id);
              if (idx != -1) _tmaList[idx] = t;
            } else if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _tmaList.removeWhere((x) => x.id == oldId);
            }
            _lastRefreshedAt = DateTime.now();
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
              final item = TitikRujukan.fromJson(payload.newRecord);
              if (!item.isValidCoord || !allowedCats.contains(item.kategori)) {
                _titikRujukan.removeWhere((x) => x.id == item.id);
              } else {
                final idx = _titikRujukan.indexWhere((x) => x.id == item.id);
                if (idx != -1) {
                  _titikRujukan[idx] = item;
                } else {
                  _titikRujukan.add(item);
                  _titikRujukan.sort((a, b) => a.nama.compareTo(b.nama));
                }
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
              final item = KegiatanPloting.fromJson(payload.newRecord);
              final idx = _kegiatanList.indexWhere((x) => x.id == item.id);
              if (idx != -1) {
                _kegiatanList[idx] = item;
              } else {
                _kegiatanList.insert(0, item);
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
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _plotingItems.removeWhere((x) => x.id == oldId);
            } else {
              final item = PlotingItem.fromJson(payload.newRecord);
              final idx = _plotingItems.indexWhere((x) => x.id == item.id);
              if (idx != -1) {
                _plotingItems[idx] = item;
              } else {
                _plotingItems.add(item);
              }
            }
            if (mounted) setState(() {});
          },
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'jalur_evakuasi',
          callback: (payload) {
            if (payload.eventType == PostgresChangeEvent.delete) {
              final oldId = payload.oldRecord['id'];
              _jalurEvakuasi.removeWhere((x) => x.id == oldId);
            } else {
              final item = JalurEvakuasi.fromJson(payload.newRecord);
              final idx = _jalurEvakuasi.indexWhere((x) => x.id == item.id);
              if (idx != -1) {
                _jalurEvakuasi[idx] = item;
              } else {
                _jalurEvakuasi.add(item);
                _jalurEvakuasi.sort((a, b) => a.urutan.compareTo(b.urutan));
              }
            }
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
              final item = JalurPipaGas.fromJson(payload.newRecord);
              final idx = _jalurPipaGas.indexWhere((x) => x.id == item.id);
              if (idx != -1) {
                _jalurPipaGas[idx] = item;
              } else {
                _jalurPipaGas.insert(0, item);
              }
            }
            if (mounted) setState(() {});
          },
        )
        .subscribe();
  }

  List<AdminOfficerItem> _getOnlineOfficers() {
    final list = <AdminOfficerItem>[];
    for (final prof in _officerProfiles.values) {
      final pos = _officerPositions[prof.id];
      if (isOfficerSessionActive(prof.isOnline, prof.lastSeen, pos?.updatedAt)) {
        list.add(AdminOfficerItem(profile: prof, location: pos));
      }
    }
    return list;
  }

  Future<void> _saveRadarGroup({
    required String namaZona,
    required double latitude,
    required double longitude,
    required double merahRadius,
    required double kuningRadius,
    required double hijauRadius,
  }) async {
    final adminId = _supabase.auth.currentUser?.id;
    final groupId = '${DateTime.now().millisecondsSinceEpoch}-$adminId';

    final rows = [
      {
        'nama_zona': '$namaZona — Zona Merah',
        'wilayah': 'DKI Jakarta',
        'jenis_risiko': 'Banjir',
        'tingkat_risiko': 'Tinggi',
        'latitude': latitude,
        'longitude': longitude,
        'radius_meter': merahRadius.round(),
        'inner_radius_meter': 0,
        'fill_opacity': 0.28,
        'deskripsi': 'Cincin dalam (Bahaya)',
        'group_id': groupId,
        'is_published_to_petugas': false,
        'created_by': adminId,
      },
      {
        'nama_zona': '$namaZona — Zona Kuning',
        'wilayah': 'DKI Jakarta',
        'jenis_risiko': 'Banjir',
        'tingkat_risiko': 'Sedang',
        'latitude': latitude,
        'longitude': longitude,
        'radius_meter': kuningRadius.round(),
        'inner_radius_meter': merahRadius.round(),
        'fill_opacity': 0.22,
        'deskripsi': 'Cincin tengah (Waspada)',
        'group_id': groupId,
        'is_published_to_petugas': false,
        'created_by': adminId,
      },
      {
        'nama_zona': '$namaZona — Zona Hijau',
        'wilayah': 'DKI Jakarta',
        'jenis_risiko': 'Banjir',
        'tingkat_risiko': 'Rendah',
        'latitude': latitude,
        'longitude': longitude,
        'radius_meter': hijauRadius.round(),
        'inner_radius_meter': kuningRadius.round(),
        'fill_opacity': 0.16,
        'deskripsi': 'Cincin luar (Pantau)',
        'group_id': groupId,
        'is_published_to_petugas': false,
        'created_by': adminId,
      },
    ];

    await _supabase.from('zona_risiko').insert(rows);
    await _refreshAll();
  }

  Future<void> _toggleRadarPublish(ZonaRisiko zone, bool published) async {
    if (zone.groupId != null) {
      await _supabase
          .from('zona_risiko')
          .update({'is_published_to_petugas': published})
          .eq('group_id', zone.groupId!);
    } else {
      await _supabase
          .from('zona_risiko')
          .update({'is_published_to_petugas': published})
          .eq('id', zone.id);
    }
    setState(() {
      _radarZones = _radarZones.map((z) {
        final match = zone.groupId != null
            ? z.groupId == zone.groupId
            : z.id == zone.id;
        return match
            ? ZonaRisiko(
                id: z.id,
                namaZona: z.namaZona,
                wilayah: z.wilayah,
                jenisRisiko: z.jenisRisiko,
                tingkatRisiko: z.tingkatRisiko,
                latitude: z.latitude,
                longitude: z.longitude,
                radiusMeter: z.radiusMeter,
                innerRadiusMeter: z.innerRadiusMeter,
                fillOpacity: z.fillOpacity,
                deskripsi: z.deskripsi,
                groupId: z.groupId,
                isPublishedToPetugas: published,
                createdAt: z.createdAt,
              )
            : z;
      }).toList();
    });
  }

  Future<void> _toggleKegiatanPublish(String id, bool published) async {
    await _supabase
        .from('kegiatan_ploting')
        .update({'is_published_to_petugas': published})
        .eq('id', id);
    setState(() {
      _kegiatanList = _kegiatanList.map((k) {
        if (k.id != id) return k;
        return KegiatanPloting(
          id: k.id,
          namaKegiatan: k.namaKegiatan,
          kategori: k.kategori,
          isPublishedToPetugas: published,
          createdAt: k.createdAt,
        );
      }).toList();
    });
  }

  Future<void> _createKegiatanPloting({
    required String nama,
    required String kategori,
    String? keterangan,
  }) async {
    final adminId = _supabase.auth.currentUser?.id;
    await _supabase.from('kegiatan_ploting').insert({
      'nama_kegiatan': nama.trim().toUpperCase(),
      'kategori': kategori,
      'keterangan': keterangan?.trim().isEmpty ?? true
          ? null
          : keterangan!.trim(),
      'is_published_to_petugas': false,
      'created_by': adminId,
    });
    await _refreshAll();
  }

  Future<void> _deleteRadarZone(ZonaRisiko zone) async {
    if (zone.groupId != null) {
      await _supabase.from('zona_risiko').delete().eq('group_id', zone.groupId!);
    } else {
      await _supabase.from('zona_risiko').delete().eq('id', zone.id);
    }
    await _refreshAll();
  }

  void _selectKegiatan(String? id) {
    setState(() {
      _showAllPloting = false;
      _selectedKegiatanId = id;
    });
  }

  void _toggleShowAllPloting(bool next) {
    setState(() {
      _showAllPloting = next;
    });
  }

  Future<void> _toggleKegiatanKategori(KegiatanPloting k) async {
    final nextKategori =
        k.isKrisisKesehatan ? 'kegiatan' : 'krisis_kesehatan';
    await _supabase
        .from('kegiatan_ploting')
        .update({'kategori': nextKategori})
        .eq('id', k.id);
    setState(() {
      _kegiatanList = _kegiatanList.map((item) {
        if (item.id != k.id) return item;
        return KegiatanPloting(
          id: item.id,
          namaKegiatan: item.namaKegiatan,
          kategori: nextKategori,
          isPublishedToPetugas: item.isPublishedToPetugas,
          createdAt: item.createdAt,
        );
      }).toList();
    });
  }

  Future<void> _deleteKegiatan(String id) async {
    await _supabase.from('kegiatan_ploting').delete().eq('id', id);
    await _refreshAll();
  }

  Future<void> _createPlotingItem({
    required String kegiatanId,
    required String tipe,
    required String nama,
    String? keterangan,
    required double lat,
    required double lng,
  }) async {
    final badgeColor = switch (tipe) {
      'ambulans_pk3d' => '#EC4899',
      'ambulans_dinkes' => '#16A34A',
      'mobil_pmi' => '#DC2626',
      'label_lokasi' => '#DC2626',
      'stage' => '#E11D48',
      'vip' => '#CA8A04',
      _ => '#0284C7',
    };
    await _supabase.from('ploting_items').insert({
      'kegiatan_id': kegiatanId,
      'tipe': tipe,
      'nama': nama.trim(),
      'badge_color': badgeColor,
      'keterangan': (keterangan?.trim().isEmpty ?? true) ? null : keterangan!.trim(),
      'lat': lat,
      'lng': lng,
      'rotation': 0,
      'scale': 1.0,
    });
    await _refreshAll();
  }

  Future<void> _deletePlotingItem(String id) async {
    await _supabase.from('ploting_items').delete().eq('id', id);
    setState(() {
      _plotingItems.removeWhere((item) => item.id == id);
    });
  }

  Future<void> _requestOfficerLocation(String officerId) async {
    await _supabase.from('profiles').update({
      'location_requested_at': DateTime.now().toUtc().toIso8601String(),
    }).eq('id', officerId);
  }

  void _openCreateOfficerDialog() {
    final namaCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    var unit = 'Ambulans';
    var saving = false;
    String? errMsg;

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          title: const Text(
            'Tambah Akun Petugas',
            style: TextStyle(
              color: Color(0xFF0F172A),
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (errMsg != null)
                  Container(
                    width: double.infinity,
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFFFECACA)),
                    ),
                    child: Text(
                      errMsg!,
                      style: const TextStyle(
                        color: Color(0xFFB91C1C),
                        fontSize: 12,
                      ),
                    ),
                  ),
                TextField(
                  controller: namaCtrl,
                  style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13),
                  decoration: InputDecoration(
                    labelText: 'Nama Lengkap / Call Sign',
                    labelStyle: const TextStyle(color: Color(0xFF64748B)),
                    filled: true,
                    fillColor: const Color(0xFFF8FAFC),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: unit,
                  dropdownColor: Colors.white,
                  style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13),
                  decoration: InputDecoration(
                    labelText: 'Unit Tim',
                    labelStyle: const TextStyle(color: Color(0xFF64748B)),
                    filled: true,
                    fillColor: const Color(0xFFF8FAFC),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                    ),
                  ),
                  items: const [
                    DropdownMenuItem(value: 'Ambulans', child: Text('Ambulans')),
                    DropdownMenuItem(value: 'TRC', child: Text('TRC')),
                    DropdownMenuItem(
                      value: 'TRC Ranger',
                      child: Text('TRC Ranger (Motor Reaksi Cepat)'),
                    ),
                  ],
                  onChanged: (v) {
                    if (v != null) setDialogState(() => unit = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13),
                  decoration: InputDecoration(
                    labelText: 'Email',
                    labelStyle: const TextStyle(color: Color(0xFF64748B)),
                    filled: true,
                    fillColor: const Color(0xFFF8FAFC),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: passCtrl,
                  obscureText: true,
                  style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13),
                  decoration: InputDecoration(
                    labelText: 'Password (min. 6 karakter)',
                    labelStyle: const TextStyle(color: Color(0xFF64748B)),
                    filled: true,
                    fillColor: const Color(0xFFF8FAFC),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                    ),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: saving
                  ? null
                  : () async {
                      setDialogState(() {
                        saving = true;
                        errMsg = null;
                      });
                      try {
                        await _supabase.rpc('register_petugas', params: {
                          'p_email': emailCtrl.text.trim(),
                          'p_password': passCtrl.text,
                          'p_nama': namaCtrl.text.trim(),
                          'p_unit': unit,
                        });
                        if (ctx.mounted) Navigator.of(ctx).pop();
                        await _refreshAll();
                      } catch (e) {
                        setDialogState(() {
                          errMsg = '$e';
                          saving = false;
                        });
                      }
                    },
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF059669),
                foregroundColor: Colors.white,
              ),
              child: Text(saving ? 'Menyimpan...' : 'Buat Akun'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _logout() async {
    await _supabase.auth.signOut();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
    );
  }

  @override
  void dispose() {
    _autoRefreshTimer?.cancel();
    if (_realtimeChannel != null) {
      unawaited(_supabase.removeChannel(_realtimeChannel!));
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final onlineOfficers = _getOnlineOfficers();

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0,
        titleSpacing: 12,
        shape: const Border(
          bottom: BorderSide(color: Color(0xFFE2E8F0)),
        ),
        title: Row(
          children: [
            Image.asset('assets/logo-pk3d.png', height: 26),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    _tabIndex == 0
                        ? 'SiagaGIS — Dashboard'
                        : 'SiagaGIS — Peta Live',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                  const Text(
                    'PK3D DKI Jakarta',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF64748B),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: _refreshing ? null : () => unawaited(_refreshAll()),
            icon: _refreshing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Color(0xFF0284C7),
                    ),
                  )
                : const Icon(Icons.refresh_rounded, color: Color(0xFF0284C7)),
            tooltip: 'Refresh Data',
          ),
          IconButton(
            onPressed: _openCreateOfficerDialog,
            icon: const Icon(Icons.person_add_alt_1_rounded,
                color: Color(0xFF059669)),
            tooltip: 'Tambah Petugas',
          ),
          IconButton(
            onPressed: () => unawaited(_logout()),
            icon: const Icon(Icons.logout_rounded, color: Color(0xFFE11D48)),
            tooltip: 'Logout',
          ),
        ],
      ),
      body: IndexedStack(
        index: _tabIndex,
        children: [
          AdminDashboardScreen(
            onlineOfficers: onlineOfficers,
            radarZones: _radarZones,
            tmaList: _tmaList,
            lastRefreshedAt: _lastRefreshedAt,
            refreshing: _refreshing,
            onRefresh: _refreshAll,
            onViewOfficerOnMap: (officer) {
              setState(() {
                _tabIndex = 1;
                if (officer.location != null) {
                  _focusTarget = (
                    lat: officer.location!.latitude,
                    lng: officer.location!.longitude,
                    seq: DateTime.now().millisecondsSinceEpoch,
                  );
                }
              });
            },
          ),
          AdminLiveMapScreen(
            onlineOfficers: onlineOfficers,
            radarZones: _radarZones,
            titikRujukan: _titikRujukan,
            kegiatanList: _kegiatanList,
            plotingItems: _activePlotingItems,
            jalurEvakuasiList: _activeJalurEvakuasi,
            jalurPipaGasList: _jalurPipaGas,
            activeKegiatanId: _activeKegiatanId,
            showAllPloting: _showAllPloting,
            allPlotingItemsCount: _plotingItems.length,
            focusTarget: _focusTarget,
            onSelectKegiatan: _selectKegiatan,
            onToggleShowAllPloting: _toggleShowAllPloting,
            onSaveRadarGroup: _saveRadarGroup,
            onDeleteRadarZone: _deleteRadarZone,
            onToggleRadarPublish: _toggleRadarPublish,
            onToggleKegiatanPublish: _toggleKegiatanPublish,
            onToggleKegiatanKategori: _toggleKegiatanKategori,
            onDeleteKegiatan: _deleteKegiatan,
            onCreateKegiatanPloting: _createKegiatanPloting,
            onCreatePlotingItem: _createPlotingItem,
            onDeletePlotingItem: _deletePlotingItem,
            onRequestOfficerLocation: _requestOfficerLocation,
          ),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
        ),
        child: NavigationBar(
          height: 62,
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.white,
          indicatorColor: const Color(0xFFE0F2FE),
          selectedIndex: _tabIndex,
          onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
          destinations: [
            const NavigationDestination(
              icon: Icon(Icons.dashboard_outlined, color: Color(0xFF64748B)),
              selectedIcon:
                  Icon(Icons.dashboard_rounded, color: Color(0xFF0284C7)),
              label: 'Dashboard',
            ),
            NavigationDestination(
              icon: const Icon(Icons.map_outlined, color: Color(0xFF64748B)),
              selectedIcon:
                  const Icon(Icons.map_rounded, color: Color(0xFF059669)),
              label: 'Peta Live (${onlineOfficers.length})',
            ),
          ],
        ),
      ),
    );
  }
}
