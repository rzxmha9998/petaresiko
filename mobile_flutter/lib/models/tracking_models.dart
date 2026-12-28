import 'dart:math' as math;
import 'package:flutter/material.dart';

class OfficerProfile {
  final String id;
  final String namaLengkap;
  final String unitTim;
  final String role;
  final bool isOnline;
  final DateTime? lastSeen;

  const OfficerProfile({
    required this.id,
    required this.namaLengkap,
    required this.unitTim,
    required this.role,
    required this.isOnline,
    this.lastSeen,
  });

  factory OfficerProfile.fromJson(Map<String, dynamic> json) {
    return OfficerProfile(
      id: json['id'] as String,
      namaLengkap: (json['nama_lengkap'] as String?) ?? 'Petugas',
      unitTim: (json['unit_tim'] as String?) ?? 'TRC',
      role: (json['role'] as String?) ?? 'petugas',
      isOnline: (json['is_online'] as bool?) ?? false,
      lastSeen: json['last_seen'] != null
          ? DateTime.tryParse(json['last_seen'] as String)
          : null,
    );
  }
}

class OfficerLivePosition {
  final String petugasId;
  final double latitude;
  final double longitude;
  final double kecepatanKmh;
  final double bearing;
  final double? accuracy;
  final DateTime? updatedAt;

  const OfficerLivePosition({
    required this.petugasId,
    required this.latitude,
    required this.longitude,
    required this.kecepatanKmh,
    required this.bearing,
    this.accuracy,
    this.updatedAt,
  });

  factory OfficerLivePosition.fromJson(Map<String, dynamic> json) {
    return OfficerLivePosition(
      petugasId: json['petugas_id'] as String,
      latitude: (json['latitude'] as num).toDouble(),
      longitude: (json['longitude'] as num).toDouble(),
      kecepatanKmh: ((json['kecepatan_kmh'] as num?) ?? 0).toDouble(),
      bearing: ((json['bearing'] as num?) ?? 0).toDouble(),
      accuracy: (json['accuracy'] as num?)?.toDouble(),
      updatedAt: json['updated_at'] != null
          ? DateTime.tryParse(json['updated_at'] as String)
          : null,
    );
  }
}

class ZonaRisiko {
  final String id;
  final String namaZona;
  final String wilayah;
  final String jenisRisiko;
  final String tingkatRisiko;
  final double latitude;
  final double longitude;
  final double radiusMeter;
  final double? innerRadiusMeter;
  final double? fillOpacity;
  final String? deskripsi;
  final String? groupId;

  const ZonaRisiko({
    required this.id,
    required this.namaZona,
    required this.wilayah,
    required this.jenisRisiko,
    required this.tingkatRisiko,
    required this.latitude,
    required this.longitude,
    required this.radiusMeter,
    this.innerRadiusMeter,
    this.fillOpacity,
    this.deskripsi,
    this.groupId,
  });

  factory ZonaRisiko.fromJson(Map<String, dynamic> json) {
    return ZonaRisiko(
      id: json['id'] as String,
      namaZona: (json['nama_zona'] as String?) ?? 'Zona Radar',
      wilayah: (json['wilayah'] as String?) ?? 'DKI Jakarta',
      jenisRisiko: (json['jenis_risiko'] as String?) ?? 'Banjir',
      tingkatRisiko: (json['tingkat_risiko'] as String?) ?? 'Sedang',
      latitude: (json['latitude'] as num).toDouble(),
      longitude: (json['longitude'] as num).toDouble(),
      radiusMeter: ((json['radius_meter'] as num?) ?? 300).toDouble(),
      innerRadiusMeter: (json['inner_radius_meter'] as num?)?.toDouble(),
      fillOpacity: (json['fill_opacity'] as num?)?.toDouble(),
      deskripsi: json['deskripsi'] as String?,
      groupId: json['group_id'] as String?,
    );
  }
}

class TmaBanjir {
  final String id;
  final String pintuAir;
  final String sungai;
  final String wilayah;
  final int tinggiCm;
  final int batasSiaga3;
  final int batasSiaga2;
  final int batasSiaga1;
  final String statusSiaga;
  final String tren;
  final DateTime? updatedAt;

  const TmaBanjir({
    required this.id,
    required this.pintuAir,
    required this.sungai,
    required this.wilayah,
    required this.tinggiCm,
    required this.batasSiaga3,
    required this.batasSiaga2,
    required this.batasSiaga1,
    required this.statusSiaga,
    required this.tren,
    this.updatedAt,
  });

  factory TmaBanjir.fromJson(Map<String, dynamic> json) {
    return TmaBanjir(
      id: json['id'] as String,
      pintuAir: (json['pintu_air'] as String?) ?? '-',
      sungai: (json['sungai'] as String?) ?? '-',
      wilayah: (json['wilayah'] as String?) ?? 'DKI Jakarta',
      tinggiCm: ((json['tinggi_cm'] as num?) ?? 0).toInt(),
      batasSiaga3: ((json['batas_siaga3'] as num?) ?? 0).toInt(),
      batasSiaga2: ((json['batas_siaga2'] as num?) ?? 0).toInt(),
      batasSiaga1: ((json['batas_siaga1'] as num?) ?? 0).toInt(),
      statusSiaga: (json['status_siaga'] as String?) ?? 'Normal',
      tren: (json['tren'] as String?) ?? 'Stabil',
      updatedAt: json['updated_at'] != null
          ? DateTime.tryParse(json['updated_at'] as String)
          : null,
    );
  }
}

enum TmaRegionFilter { all, jakarta, katulampa, tangerang }

TmaRegionFilter getTmaRegionCategory(TmaBanjir item) {
  final text = '${item.id} ${item.pintuAir} ${item.wilayah}'.toLowerCase();
  if (text.contains('katulampa')) return TmaRegionFilter.katulampa;
  if (text.contains('tangerang') || text.contains('pasar baru') || text.contains('serpong')) {
    return TmaRegionFilter.tangerang;
  }
  return TmaRegionFilter.jakarta;
}

int getSiagaPriority(String status) {
  return switch (status) {
    'Siaga 1' => 4,
    'Siaga 2' => 3,
    'Siaga 3' => 2,
    _ => 1,
  };
}

Color getSiagaColor(String status) {
  return switch (status) {
    'Siaga 1' => const Color(0xFFEF4444),
    'Siaga 2' => const Color(0xFFF97316),
    'Siaga 3' => const Color(0xFFF59E0B),
    _ => const Color(0xFF10B981),
  };
}

bool isOfficerSessionActive(
  bool isOnline,
  DateTime? lastSeen,
  DateTime? gpsUpdatedAt,
) {
  if (!isOnline) return false;
  final now = DateTime.now().toUtc();
  final latest = [lastSeen?.toUtc(), gpsUpdatedAt?.toUtc()]
      .whereType<DateTime>()
      .fold<DateTime?>(null, (a, b) => a == null || b.isAfter(a) ? b : a);
  if (latest == null) return false;
  return now.difference(latest).inHours < 2;
}

bool isOfficerGpsLive(DateTime? updatedAt) {
  if (updatedAt == null) return false;
  return DateTime.now().toUtc().difference(updatedAt.toUtc()).inMinutes < 3;
}

double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
  const r = 6371000.0;
  final dLat = (lat2 - lat1) * math.pi / 180.0;
  final dLon = (lon2 - lon1) * math.pi / 180.0;
  final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
      math.cos(lat1 * math.pi / 180.0) *
          math.cos(lat2 * math.pi / 180.0) *
          math.sin(dLon / 2) *
          math.sin(dLon / 2);
  return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
}

bool pointInPolygon(double lat, double lng, List<List<double>> ring) {
  var inside = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    final xi = ring[i][0];
    final yi = ring[i][1];
    final xj = ring[j][0];
    final yj = ring[j][1];
    final intersect = ((yi > lat) != (yj > lat)) &&
        (lng < (xj - xi) * (lat - yi) / ((yj - yi) == 0 ? 1e-12 : (yj - yi)) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

List<List<double>> createCircleRingCoords(
  double centerLat,
  double centerLng,
  double radiusMeters, {
  int steps = 48,
}) {
  const earthRadius = 6378137.0;
  final latRad = centerLat * math.pi / 180.0;
  final lngRad = centerLng * math.pi / 180.0;
  final angularDist = radiusMeters / earthRadius;

  final coords = <List<double>>[];
  for (var i = 0; i <= steps; i++) {
    final bearing = (i % steps) * 2.0 * math.pi / steps;
    final sinLat = math.sin(latRad) * math.cos(angularDist) +
        math.cos(latRad) * math.sin(angularDist) * math.cos(bearing);
    final lat = math.asin(sinLat);
    final lng = lngRad +
        math.atan2(
          math.sin(bearing) * math.sin(angularDist) * math.cos(latRad),
          math.cos(angularDist) - math.sin(latRad) * sinLat,
        );
    coords.add([lng * 180.0 / math.pi, lat * 180.0 / math.pi]);
  }
  return coords;
}

String formatWibTime(DateTime? dt) {
  if (dt == null) return '—';
  final wib = dt.toUtc().add(const Duration(hours: 7));
  final hh = wib.hour.toString().padLeft(2, '0');
  final mm = wib.minute.toString().padLeft(2, '0');
  final ss = wib.second.toString().padLeft(2, '0');
  return '$hh:$mm:$ss WIB';
}
