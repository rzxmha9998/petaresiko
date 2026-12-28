import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import '../data/jakarta_risk_zones.dart';
import '../models/tracking_models.dart';
import 'admin_dashboard_screen.dart';

class AdminLiveMapScreen extends StatefulWidget {
  final List<AdminOfficerItem> onlineOfficers;
  final List<ZonaRisiko> radarZones;
  final ({double lat, double lng, int seq})? focusTarget;
  final Future<void> Function({
    required String namaZona,
    required double latitude,
    required double longitude,
    required double merahRadius,
    required double kuningRadius,
    required double hijauRadius,
  }) onSaveRadarGroup;
  final Future<void> Function(ZonaRisiko zone) onDeleteRadarZone;

  const AdminLiveMapScreen({
    super.key,
    required this.onlineOfficers,
    required this.radarZones,
    required this.focusTarget,
    required this.onSaveRadarGroup,
    required this.onDeleteRadarZone,
  });

  @override
  State<AdminLiveMapScreen> createState() => _AdminLiveMapScreenState();
}

class _AdminLiveMapScreenState extends State<AdminLiveMapScreen> {
  MapLibreMapController? _mapController;
  bool _styleReady = false;
  final Map<String, Symbol> _symbolsById = {};

  MapBasemap _basemap = MapBasemap.dark;
  bool _showRiskLayer = true;
  bool _showRadarLayer = true;
  bool _showOfficersLayer = true;

  // Concentric 3-ring radar builder state
  bool _isAddingRadar = false;
  bool _savingRadar = false;
  double? _draftLat;
  double? _draftLng;
  double _merahRadius = 300;
  double _kuningRadius = 600;
  double _hijauRadius = 1000;
  final _radarNameController = TextEditingController(text: 'Titik Rawan Banjir');

  @override
  void didUpdateWidget(covariant AdminLiveMapScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.onlineOfficers != oldWidget.onlineOfficers) {
      unawaited(_syncOfficerMarkers());
    }
    if (widget.radarZones != oldWidget.radarZones) {
      _syncRadarGeoJson();
    }
    if (widget.focusTarget != null &&
        widget.focusTarget?.seq != oldWidget.focusTarget?.seq) {
      unawaited(
        _mapController?.animateCamera(
          CameraUpdate.newLatLngZoom(
            LatLng(widget.focusTarget!.lat, widget.focusTarget!.lng),
            16.0,
          ),
        ),
      );
    }
  }

  @override
  void dispose() {
    _radarNameController.dispose();
    super.dispose();
  }

  Future<void> _onStyleLoaded() async {
    final controller = _mapController;
    if (controller == null) return;

    _symbolsById.clear();

    try {
      final ByteData data =
          await rootBundle.load('assets/ambulance-marker.png');
      await controller.addImage('ambulance', data.buffer.asUint8List());
    } catch (_) {}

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

    _styleReady = true;
    try {
      await controller.setSymbolIconAllowOverlap(true);
      await controller.setSymbolIconIgnorePlacement(true);
      await controller.setSymbolTextAllowOverlap(true);
    } catch (_) {}
    _syncRiskGeoJson();
    _syncRadarGeoJson();
    _syncDraftRadarGeoJson();
    await _syncOfficerMarkers();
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

  void _syncDraftRadarGeoJson() {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final features = <Map<String, dynamic>>[];
    if (_isAddingRadar && _draftLat != null && _draftLng != null) {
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

  Future<void> _syncOfficerMarkers() async {
    final controller = _mapController;
    if (controller == null || !_styleReady) return;

    final desired = <String, ({double lat, double lng, String label})>{};
    if (_showOfficersLayer) {
      for (final item in widget.onlineOfficers) {
        final pos = item.location;
        if (pos == null) continue;
        final gpsLive = isOfficerGpsLive(pos.updatedAt);
        final speedSuffix =
            gpsLive && pos.kecepatanKmh >= 2 ? ' • ${pos.kecepatanKmh.round()} km/j' : '';
        desired[item.profile.id] = (
          lat: pos.latitude,
          lng: pos.longitude,
          label: '${item.profile.namaLengkap}$speedSuffix',
        );
      }
    }

    final toRemove =
        _symbolsById.keys.where((k) => !desired.containsKey(k)).toList();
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
              iconSize: 1.65, // Diperbesar agar jelas di layar HP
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
    if (_isAddingRadar) {
      setState(() {
        _draftLat = coords.latitude;
        _draftLng = coords.longitude;
      });
      _syncDraftRadarGeoJson();
      return;
    }

    // 1. Hit-test Radar Zones (smallest ring first)
    if (_showRadarLayer) {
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
          _showRadarZoneSheet(z);
          return;
        }
      }
    }

    // 2. Hit-test Jakarta Risk Zones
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
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: () async {
                  Navigator.of(ctx).pop();
                  await widget.onDeleteRadarZone(z);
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

  Future<void> _saveConcentricRadar() async {
    if (_draftLat == null || _draftLng == null) return;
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
      await widget.onSaveRadarGroup(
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

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        MapLibreMap(
          styleString: _basemap.styleString,
          initialCameraPosition: const CameraPosition(
            target: LatLng(-6.2088, 106.8456),
            zoom: 12.2,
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

        // Top 1-Row Scrollable Layer & Style Toolbar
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
                    _LayerChip(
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
                    _LayerChip(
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
                    _LayerChip(
                      icon: Icons.local_hospital_rounded,
                      label: 'Petugas',
                      active: _showOfficersLayer,
                      activeColor: const Color(0xFF10B981),
                      onTap: () {
                        setState(
                            () => _showOfficersLayer = !_showOfficersLayer);
                        unawaited(_syncOfficerMarkers());
                      },
                    ),
                    Container(
                      width: 1,
                      height: 18,
                      margin: const EdgeInsets.symmetric(horizontal: 6),
                      color: const Color(0xFF1E293B),
                    ),
                    for (final style in MapBasemap.values) ...[
                      GestureDetector(
                        onTap: () {
                          if (_basemap == style) return;
                          setState(() {
                            _styleReady = false;
                            _basemap = style;
                          });
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: _basemap == style
                                ? const Color(0xFF38BDF8)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(7),
                          ),
                          child: Text(
                            style.label,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: _basemap == style
                                  ? FontWeight.w700
                                  : FontWeight.w500,
                              color: _basemap == style
                                  ? const Color(0xFF090B0F)
                                  : const Color(0xFF94A3B8),
                            ),
                          ),
                        ),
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

        // Floating Action: + Tambah Zona Radar
        if (!_isAddingRadar)
          Positioned(
            bottom: 36,
            left: 12,
            child: ElevatedButton.icon(
              onPressed: () {
                setState(() {
                  _isAddingRadar = true;
                  _draftLat = null;
                  _draftLng = null;
                });
                _syncDraftRadarGeoJson();
              },
              icon: const Icon(Icons.add_location_alt_rounded, size: 17),
              label: const Text('Tambah Zona Radar'),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFF59E0B),
                foregroundColor: const Color(0xFF090B0F),
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                textStyle: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),

        // Concentric 3-Ring Radar Builder Bottom Panel
        if (_isAddingRadar)
          Positioned(
            left: 10,
            right: 10,
            bottom: 10,
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xF20D1118),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFF334155)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.radar_rounded,
                          size: 16, color: Color(0xFFF59E0B)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _draftLat == null
                              ? 'Ketuk peta untuk menentukan titik pusat'
                              : 'Pusat: ${_draftLat!.toStringAsFixed(4)}, ${_draftLng!.toStringAsFixed(4)}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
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
                        icon: const Icon(Icons.close_rounded,
                            color: Color(0xFF94A3B8), size: 18),
                        visualDensity: VisualDensity.compact,
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _radarNameController,
                    style: const TextStyle(color: Colors.white, fontSize: 12.5),
                    decoration: InputDecoration(
                      isDense: true,
                      labelText: 'Nama Zona Radar',
                      labelStyle: const TextStyle(
                        color: Color(0xFF94A3B8),
                        fontSize: 12,
                      ),
                      filled: true,
                      fillColor: const Color(0xFF090B0F),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: const BorderSide(color: Color(0xFF1E293B)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  _RadiusSliderRow(
                    label: 'Merah',
                    color: const Color(0xFFEF4444),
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
                    color: const Color(0xFFF59E0B),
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
                    color: const Color(0xFF10B981),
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
                  ElevatedButton(
                    onPressed: (_draftLat == null || _savingRadar)
                        ? null
                        : () => unawaited(_saveConcentricRadar()),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF10B981),
                      foregroundColor: const Color(0xFF090B0F),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                      textStyle: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    child: Text(
                      _savingRadar
                          ? 'Menyimpan...'
                          : 'Simpan 3 Cincin Zona Radar',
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
              divisions: ((max - min) / 50).round(),
              activeColor: color,
              inactiveColor: const Color(0xFF1E293B),
              onChanged: onChanged,
            ),
          ),
        ),
        SizedBox(
          width: 56,
          child: Text(
            '${value.round()} m',
            textAlign: TextAlign.right,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 11.5,
              fontFamily: 'monospace',
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    );
  }
}
