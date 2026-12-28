import 'dart:math' as math;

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
  final String tingkatRisiko;
  final double latitude;
  final double longitude;
  final double radiusMeter;
  final double? innerRadiusMeter;
  final double? fillOpacity;

  const ZonaRisiko({
    required this.id,
    required this.namaZona,
    required this.tingkatRisiko,
    required this.latitude,
    required this.longitude,
    required this.radiusMeter,
    this.innerRadiusMeter,
    this.fillOpacity,
  });

  factory ZonaRisiko.fromJson(Map<String, dynamic> json) {
    return ZonaRisiko(
      id: json['id'] as String,
      namaZona: (json['nama_zona'] as String?) ?? 'Zona Radar',
      tingkatRisiko: (json['tingkat_risiko'] as String?) ?? 'Sedang',
      latitude: (json['latitude'] as num).toDouble(),
      longitude: (json['longitude'] as num).toDouble(),
      radiusMeter: ((json['radius_meter'] as num?) ?? 300).toDouble(),
      innerRadiusMeter: (json['inner_radius_meter'] as num?)?.toDouble(),
      fillOpacity: (json['fill_opacity'] as num?)?.toDouble(),
    );
  }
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
