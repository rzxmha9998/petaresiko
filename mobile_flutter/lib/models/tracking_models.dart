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
  final bool isPublishedToPetugas;
  final DateTime? createdAt;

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
    this.isPublishedToPetugas = false,
    this.createdAt,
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
      isPublishedToPetugas: (json['is_published_to_petugas'] as bool?) ?? false,
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'] as String)
          : null,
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

class TitikRujukan {
  final String id;
  final String nama;
  final String kategori;
  final String? telepon;
  final String? alamat;
  final String? keterangan;
  final double lat;
  final double lng;
  final bool isValidCoord;

  const TitikRujukan({
    required this.id,
    required this.nama,
    required this.kategori,
    this.telepon,
    this.alamat,
    this.keterangan,
    required this.lat,
    required this.lng,
    required this.isValidCoord,
  });

  factory TitikRujukan.fromJson(Map<String, dynamic> json) {
    return TitikRujukan(
      id: json['id'] as String,
      nama: (json['nama'] as String?) ?? 'Faskes',
      kategori: (json['kategori'] as String?) ?? 'lainnya',
      telepon: json['telepon'] as String?,
      alamat: json['alamat'] as String?,
      keterangan: json['keterangan'] as String?,
      lat: (json['lat'] as num).toDouble(),
      lng: (json['lng'] as num).toDouble(),
      isValidCoord: (json['is_valid_coord'] as bool?) ?? true,
    );
  }
}

class KegiatanPloting {
  final String id;
  final String namaKegiatan;
  final String kategori;
  final bool isPublishedToPetugas;
  final DateTime? createdAt;

  const KegiatanPloting({
    required this.id,
    required this.namaKegiatan,
    this.kategori = 'kegiatan',
    this.isPublishedToPetugas = false,
    this.createdAt,
  });

  bool get isKrisisKesehatan => kategori == 'krisis_kesehatan';

  factory KegiatanPloting.fromJson(Map<String, dynamic> json) {
    return KegiatanPloting(
      id: json['id'] as String,
      namaKegiatan: (json['nama_kegiatan'] as String?) ?? 'Kegiatan',
      kategori: (json['kategori'] as String?) ?? 'kegiatan',
      isPublishedToPetugas: (json['is_published_to_petugas'] as bool?) ?? false,
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'] as String)
          : null,
    );
  }
}

class PlotingItem {
  final String id;
  final String kegiatanId;
  final String tipe;
  final String nama;
  final String? badgeColor;
  final String? keterangan;
  final double lat;
  final double lng;
  final double rotation;
  final double scale;

  const PlotingItem({
    required this.id,
    required this.kegiatanId,
    required this.tipe,
    required this.nama,
    this.badgeColor,
    this.keterangan,
    required this.lat,
    required this.lng,
    required this.rotation,
    required this.scale,
  });

  factory PlotingItem.fromJson(Map<String, dynamic> json) {
    return PlotingItem(
      id: json['id'] as String,
      kegiatanId: (json['kegiatan_id'] as String?) ?? '',
      tipe: (json['tipe'] as String?) ?? 'tenda',
      nama: (json['nama'] as String?) ?? 'Titik',
      badgeColor: json['badge_color'] as String?,
      keterangan: json['keterangan'] as String?,
      lat: (json['lat'] as num).toDouble(),
      lng: (json['lng'] as num).toDouble(),
      rotation: ((json['rotation'] as num?) ?? 0).toDouble(),
      scale: ((json['scale'] as num?) ?? 1.0).toDouble(),
    );
  }
}

class EvacuationHospitalManualItem {
  final String nama;
  final String jarak;

  const EvacuationHospitalManualItem({
    required this.nama,
    required this.jarak,
  });
}

class JalurEvakuasi {
  final String id;
  final String? kegiatanId;
  final String namaJalur;
  final double startLat;
  final double startLng;
  final double endLat;
  final double endLng;
  final String posisiKartu;
  final int urutan;
  final String warna;
  final String? catatan;
  final double scale;
  final List<EvacuationHospitalManualItem> rsTerdekat;

  const JalurEvakuasi({
    required this.id,
    this.kegiatanId,
    required this.namaJalur,
    required this.startLat,
    required this.startLng,
    required this.endLat,
    required this.endLng,
    required this.posisiKartu,
    required this.urutan,
    required this.warna,
    this.catatan,
    required this.scale,
    required this.rsTerdekat,
  });

  factory JalurEvakuasi.fromJson(Map<String, dynamic> json) {
    final rawRs = json['rs_terdekat'];
    final rsList = <EvacuationHospitalManualItem>[];
    if (rawRs is List) {
      for (final entry in rawRs) {
        if (entry is Map) {
          final nama = (entry['nama'] ?? '').toString().trim();
          final jarak = (entry['jarak'] ?? '').toString().trim();
          if (nama.isNotEmpty) {
            rsList.add(EvacuationHospitalManualItem(nama: nama, jarak: jarak));
          }
        }
      }
    }
    return JalurEvakuasi(
      id: json['id'] as String,
      kegiatanId: json['kegiatan_id'] as String?,
      namaJalur: (json['nama_jalur'] as String?) ?? 'JALUR EVAKUASI',
      startLat: (json['start_lat'] as num).toDouble(),
      startLng: (json['start_lng'] as num).toDouble(),
      endLat: (json['end_lat'] as num).toDouble(),
      endLng: (json['end_lng'] as num).toDouble(),
      posisiKartu: (json['posisi_kartu'] as String?) ?? 'kiri',
      urutan: ((json['urutan'] as num?) ?? 1).toInt(),
      warna: (json['warna'] as String?) ?? '#E11D48',
      catatan: json['catatan'] as String?,
      scale: ((json['scale'] as num?) ?? 1.0).toDouble(),
      rsTerdekat: rsList,
    );
  }
}

const double _metersPerDegLat = 110540.0;

double _metersPerDegLng(double lat) {
  return 111320.0 * math.cos(lat * math.pi / 180.0);
}

List<List<List<double>>> buildBlockArrowPolygonCoords(
  double startLat,
  double startLng,
  double endLat,
  double endLng, {
  double scaleFactor = 1.0,
}) {
  final midLat = (startLat + endLat) / 2.0;
  final kx = _metersPerDegLng(midLat);
  final dx = (endLng - startLng) * kx;
  final dy = (endLat - startLat) * _metersPerDegLat;
  final len = math.sqrt(dx * dx + dy * dy);

  if (!len.isFinite || len < 5.0) {
    const d = 0.0001;
    return [
      [
        [startLng - d, startLat - d],
        [startLng + d, startLat - d],
        [startLng + d, startLat + d],
        [startLng - d, startLat + d],
        [startLng - d, startLat - d],
      ]
    ];
  }

  final ux = dx / len;
  final uy = dy / len;
  final nx = uy;
  final ny = -ux;

  final safeScale = scaleFactor.clamp(0.35, 3.0);
  final shaftHalfW = (len * 0.07).clamp(14.0, 24.0) * safeScale;
  final headHalfW = shaftHalfW * 2.05;
  final headLen = math.min(
    len * 0.55,
    (len * 0.28).clamp(22.0, 56.0) * safeScale.clamp(0.65, 2.2),
  );
  final neckDist = math.max(8.0, len - headLen);

  List<double> toLngLat(double mx, double my) => [
        startLng + mx / kx,
        startLat + my / _metersPerDegLat,
      ];

  final baseLeft = toLngLat(-shaftHalfW * nx, -shaftHalfW * ny);
  final neckLeft = toLngLat(
    ux * neckDist - shaftHalfW * nx,
    uy * neckDist - shaftHalfW * ny,
  );
  final wingLeft = toLngLat(
    ux * neckDist - headHalfW * nx,
    uy * neckDist - headHalfW * ny,
  );
  final tip = toLngLat(ux * len, uy * len);
  final wingRight = toLngLat(
    ux * neckDist + headHalfW * nx,
    uy * neckDist + headHalfW * ny,
  );
  final neckRight = toLngLat(
    ux * neckDist + shaftHalfW * nx,
    uy * neckDist + shaftHalfW * ny,
  );
  final baseRight = toLngLat(shaftHalfW * nx, shaftHalfW * ny);

  return [
    [
      baseLeft,
      neckLeft,
      wingLeft,
      tip,
      wingRight,
      neckRight,
      baseRight,
      baseLeft,
    ]
  ];
}

List<double> getArrowShaftMidpointCoord(
  double startLat,
  double startLng,
  double endLat,
  double endLng, {
  double scaleFactor = 1.0,
}) {
  final midLat = (startLat + endLat) / 2.0;
  final kx = _metersPerDegLng(midLat);
  final dx = (endLng - startLng) * kx;
  final dy = (endLat - startLat) * _metersPerDegLat;
  final len = math.sqrt(dx * dx + dy * dy);
  if (!len.isFinite || len < 5.0) {
    return [
      startLng + (endLng - startLng) * 0.4,
      startLat + (endLat - startLat) * 0.4,
    ];
  }
  final safeScale = scaleFactor.clamp(0.35, 3.0);
  final headLen = math.min(
    len * 0.55,
    (len * 0.28).clamp(22.0, 56.0) * safeScale.clamp(0.65, 2.2),
  );
  final neckDist = math.max(8.0, len - headLen);
  final frac = ((neckDist * 0.5) / len).clamp(0.25, 0.42);
  return [
    startLng + (endLng - startLng) * frac,
    startLat + (endLat - startLat) * frac,
  ];
}

double computeArrowTextRotateDeg(
  double startLat,
  double startLng,
  double endLat,
  double endLng,
) {
  final midLat = (startLat + endLat) / 2.0;
  final dx = (endLng - startLng) * _metersPerDegLng(midLat);
  final dy = (endLat - startLat) * _metersPerDegLat;
  final azimuth = ((math.atan2(dx, dy) * 180.0) / math.pi + 360.0) % 360.0;
  var rot = ((azimuth - 90.0 + 540.0) % 360.0) - 180.0;
  if (rot > 90.0) rot -= 180.0;
  if (rot < -90.0) rot += 180.0;
  return rot;
}

double computeArrowAutoFitTextScale(
  double startLat,
  double startLng,
  double endLat,
  double endLng,
  String text, {
  double scaleFactor = 1.0,
}) {
  final midLat = (startLat + endLat) / 2.0;
  final kx = _metersPerDegLng(midLat);
  final dx = (endLng - startLng) * kx;
  final dy = (endLat - startLat) * _metersPerDegLat;
  final len = math.sqrt(dx * dx + dy * dy);
  if (!len.isFinite || len < 5.0) return 1.0;

  final safeScale = scaleFactor.clamp(0.35, 3.0);
  final shaftHalfW = (len * 0.07).clamp(14.0, 24.0) * safeScale;
  final headLen = math.min(
    len * 0.55,
    (len * 0.28).clamp(22.0, 56.0) * safeScale.clamp(0.65, 2.2),
  );
  final neckDist = math.max(8.0, len - headLen);
  final cosLat = math.max(0.2, math.cos(midLat * math.pi / 180.0));
  final pxPerMeterAtZ17 =
      (512.0 * math.pow(2.0, 17.0)) / (40075016.686 * cosLat);

  final availLengthPx = neckDist * 0.76 * pxPerMeterAtZ17;
  final availHeightPx = 2.0 * shaftHalfW * 0.6 * pxPerMeterAtZ17;
  const baseFontZ17 = 13.0;
  final charCount = math.max(4, text.trim().length);
  final baseTextWidthPx = charCount * baseFontZ17 * 0.66;
  const baseTextHeightPx = baseFontZ17 * 1.15;

  final fitByLength = availLengthPx / baseTextWidthPx;
  final fitByHeight = availHeightPx / baseTextHeightPx;
  final maxDesired = (safeScale * 1.05).clamp(0.4, 2.0);
  return math.min(maxDesired, math.min(fitByLength, fitByHeight)).clamp(0.32, 2.0);
}

double distancePointToSegmentMeters(
  double pLat,
  double pLng,
  double aLat,
  double aLng,
  double bLat,
  double bLng,
) {
  final midLat = (aLat + bLat) / 2.0;
  final kx = _metersPerDegLng(midLat);
  final ax = 0.0;
  final ay = 0.0;
  final bx = (bLng - aLng) * kx;
  final by = (bLat - aLat) * _metersPerDegLat;
  final px = (pLng - aLng) * kx;
  final py = (pLat - aLat) * _metersPerDegLat;

  final abx = bx - ax;
  final aby = by - ay;
  final abLen2 = abx * abx + aby * aby;
  if (abLen2 <= 1e-6) {
    return math.sqrt(px * px + py * py);
  }
  final t = ((px * abx + py * aby) / abLen2).clamp(0.0, 1.0);
  final cx = ax + t * abx;
  final cy = ay + t * aby;
  return math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
}

class JalurPipaGas {
  final String id;
  final String namaJalur;
  final String? operatorName;
  final String tekanan; // 'tinggi' | 'menengah' | 'rendah'
  final String? diameter;
  final String? keterangan;
  final List<List<double>> coordinates; // [lng, lat]
  final String? createdAt;
  final String? updatedAt;

  JalurPipaGas({
    required this.id,
    required this.namaJalur,
    this.operatorName,
    this.tekanan = 'menengah',
    this.diameter,
    this.keterangan,
    this.coordinates = const [],
    this.createdAt,
    this.updatedAt,
  });

  factory JalurPipaGas.fromJson(Map<String, dynamic> json) {
    final parsedCoords = <List<double>>[];
    final rawCoords = json['coordinates'];
    if (rawCoords is List) {
      for (final pt in rawCoords) {
        if (pt is List && pt.length >= 2) {
          final lng = (pt[0] as num?)?.toDouble();
          final lat = (pt[1] as num?)?.toDouble();
          if (lng != null && lat != null && lng.isFinite && lat.isFinite) {
            parsedCoords.add([lng, lat]);
          }
        }
      }
    }

    final rawTekanan = (json['tekanan'] ?? 'menengah').toString().toLowerCase();
    final tekanan = (rawTekanan == 'tinggi' || rawTekanan == 'rendah')
        ? rawTekanan
        : 'menengah';

    return JalurPipaGas(
      id: (json['id'] ?? '').toString(),
      namaJalur: (json['nama_jalur'] ?? 'Jalur Pipa Gas').toString(),
      operatorName: json['operator']?.toString(),
      tekanan: tekanan,
      diameter: json['diameter']?.toString(),
      keterangan: json['keterangan']?.toString(),
      coordinates: parsedCoords,
      createdAt: json['created_at']?.toString(),
      updatedAt: json['updated_at']?.toString(),
    );
  }

  String get tekananLabel {
    switch (tekanan) {
      case 'tinggi':
        return 'Tekanan Tinggi';
      case 'rendah':
        return 'Tekanan Rendah';
      default:
        return 'Tekanan Menengah';
    }
  }

  List<double>? get midpointLngLat {
    if (coordinates.isEmpty) return null;
    if (coordinates.length == 1) return coordinates.first;
    final midIdx = (coordinates.length / 2).floor().clamp(0, coordinates.length - 1);
    return coordinates[midIdx];
  }
}

double distancePointToPolylineMeters(
  double pLat,
  double pLng,
  List<List<double>> coords,
) {
  if (coords.isEmpty) return double.infinity;
  if (coords.length == 1) {
    final c = coords.first;
    return distancePointToSegmentMeters(pLat, pLng, c[1], c[0], c[1], c[0]);
  }
  var minDist = double.infinity;
  for (var i = 0; i < coords.length - 1; i++) {
    final a = coords[i];
    final b = coords[i + 1];
    final d = distancePointToSegmentMeters(pLat, pLng, a[1], a[0], b[1], b[0]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

