import 'dart:async';
import 'dart:io' show Platform;
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

enum TrackingStateStatus { searching, active, stopped, denied, error }

class GpsTelemetry {
  final TrackingStateStatus status;
  final double? latitude;
  final double? longitude;
  final double speedKmh;
  final double? accuracyMeters;
  final DateTime? lastSentAt;
  final String? errorMessage;

  const GpsTelemetry({
    required this.status,
    this.latitude,
    this.longitude,
    this.speedKmh = 0,
    this.accuracyMeters,
    this.lastSentAt,
    this.errorMessage,
  });

  GpsTelemetry copyWith({
    TrackingStateStatus? status,
    double? latitude,
    double? longitude,
    double? speedKmh,
    double? accuracyMeters,
    DateTime? lastSentAt,
    String? errorMessage,
  }) {
    return GpsTelemetry(
      status: status ?? this.status,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      speedKmh: speedKmh ?? this.speedKmh,
      accuracyMeters: accuracyMeters ?? this.accuracyMeters,
      lastSentAt: lastSentAt ?? this.lastSentAt,
      errorMessage: errorMessage,
    );
  }
}

class GpsTrackingService {
  static const int minSendIntervalMs = 2500;
  static const double minMoveMeters = 5.0;
  static const double historyInsertMoveMeters = 25.0;
  static const double maxAccuracyMeters = 50.0;
  static const int heartbeatRefreshMs = 30000;

  final SupabaseClient _supabase;
  final String _officerId;

  StreamSubscription<Position>? _positionSub;
  DateTime? _lastSendTime;
  DateTime? _lastHeartbeatTime;
  double? _lastLat;
  double? _lastLng;
  double? _lastHistLat;
  double? _lastHistLng;
  double _lastBearing = 0;

  final ValueNotifier<GpsTelemetry> telemetry = ValueNotifier(
    const GpsTelemetry(status: TrackingStateStatus.searching),
  );

  GpsTrackingService(this._supabase, this._officerId);

  double _distanceMeters(double lat1, double lon1, double lat2, double lon2) {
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

  double _calculateBearing(double lat1, double lon1, double lat2, double lon2) {
    final phi1 = lat1 * math.pi / 180.0;
    final phi2 = lat2 * math.pi / 180.0;
    final dLon = (lon2 - lon1) * math.pi / 180.0;
    final y = math.sin(dLon) * math.cos(phi2);
    final x = math.cos(phi1) * math.sin(phi2) -
        math.sin(phi1) * math.cos(phi2) * math.cos(dLon);
    return ((math.atan2(y, x) * 180.0 / math.pi) + 360.0) % 360.0;
  }

  Future<bool> _ensurePermissions() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      telemetry.value = telemetry.value.copyWith(
        status: TrackingStateStatus.error,
        errorMessage: 'GPS perangkat nonaktif. Aktifkan layanan lokasi.',
      );
      return false;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      telemetry.value = telemetry.value.copyWith(
        status: TrackingStateStatus.denied,
        errorMessage:
            'Izin lokasi ditolak. Aktifkan "Selalu Izinkan" di pengaturan aplikasi.',
      );
      return false;
    }

    if (!kIsWeb && Platform.isAndroid) {
      await Permission.notification.request();
      if (permission == LocationPermission.whileInUse) {
        await Permission.locationAlways.request();
      }
    }

    return true;
  }

  Future<void> start() async {
    await stop(updateOffline: false);
    telemetry.value = const GpsTelemetry(status: TrackingStateStatus.searching);

    final ok = await _ensurePermissions();
    if (!ok) return;

    late final LocationSettings locationSettings;
    if (!kIsWeb && Platform.isAndroid) {
      locationSettings = AndroidSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        distanceFilter: 0,
        intervalDuration: const Duration(seconds: 3),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'Peta Risiko PK3D — Pelacakan Aktif',
          notificationText: 'Mengirim lokasi petugas ke pusat komando',
          enableWakeLock: true,
          setOngoing: true,
        ),
      );
    } else if (!kIsWeb && Platform.isIOS) {
      locationSettings = AppleSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        activityType: ActivityType.automotiveNavigation,
        distanceFilter: 0,
        pauseLocationUpdatesAutomatically: false,
        showBackgroundLocationIndicator: true,
      );
    } else {
      locationSettings = const LocationSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        distanceFilter: 0,
      );
    }

    try {
      final initial = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 10),
        ),
      );
      await _handlePosition(initial, force: true);
    } catch (_) {
      // Lanjut ke stream listener
    }

    _positionSub = Geolocator.getPositionStream(
      locationSettings: locationSettings,
    ).listen(
      (pos) => unawaited(_handlePosition(pos)),
      onError: (Object err) {
        telemetry.value = telemetry.value.copyWith(
          status: TrackingStateStatus.error,
          errorMessage: 'Gagal membaca GPS: $err',
        );
      },
    );
  }

  Future<void> _handlePosition(Position pos, {bool force = false}) async {
    final acc = pos.accuracy;
    if (acc.isFinite && acc > maxAccuracyMeters) {
      telemetry.value = telemetry.value.copyWith(
        accuracyMeters: acc,
      );
      return;
    }

    final now = DateTime.now();
    final hasPrev = _lastLat != null && _lastLng != null;
    final moved = hasPrev
        ? _distanceMeters(_lastLat!, _lastLng!, pos.latitude, pos.longitude)
        : double.infinity;

    // Jika diam (< 5m), kirim heartbeat ringan setiap 30 detik
    if (!force && moved < minMoveMeters) {
      final sinceHb = _lastHeartbeatTime == null
          ? heartbeatRefreshMs
          : now.difference(_lastHeartbeatTime!).inMilliseconds;
      if (sinceHb >= heartbeatRefreshMs) {
        _lastHeartbeatTime = now;
        final hbIso = now.toUtc().toIso8601String();
        await Future.wait([
          _supabase
              .from('profiles')
              .update({'is_online': true, 'last_seen': hbIso})
              .eq('id', _officerId),
          if (hasPrev)
            _supabase
                .from('officer_live_positions')
                .update({'updated_at': hbIso})
                .eq('petugas_id', _officerId),
        ]);
        telemetry.value = telemetry.value.copyWith(
          status: TrackingStateStatus.active,
          accuracyMeters: acc,
          lastSentAt: now,
          errorMessage: null,
        );
      }
      return;
    }

    if (!force &&
        _lastSendTime != null &&
        now.difference(_lastSendTime!).inMilliseconds < minSendIntervalMs) {
      return;
    }

    var nextBearing = _lastBearing;
    if (pos.heading.isFinite && pos.speed.isFinite && pos.speed > 0.8) {
      nextBearing = ((pos.heading % 360) + 360) % 360;
    } else if (hasPrev && moved >= minMoveMeters) {
      nextBearing = _calculateBearing(
        _lastLat!,
        _lastLng!,
        pos.latitude,
        pos.longitude,
      );
    }

    _lastSendTime = now;
    _lastHeartbeatTime = now;
    _lastLat = pos.latitude;
    _lastLng = pos.longitude;
    _lastBearing = nextBearing;

    final kmh = pos.speed.isFinite && pos.speed >= 0
        ? double.parse((pos.speed * 3.6).toStringAsFixed(1))
        : 0.0;
    final cleanAcc = acc.isFinite ? double.parse(acc.toStringAsFixed(1)) : null;
    final nowIso = now.toUtc().toIso8601String();

    telemetry.value = GpsTelemetry(
      status: TrackingStateStatus.active,
      latitude: pos.latitude,
      longitude: pos.longitude,
      speedKmh: kmh,
      accuracyMeters: cleanAcc,
      lastSentAt: now,
      errorMessage: null,
    );

    final histMoved = (_lastHistLat != null && _lastHistLng != null)
        ? _distanceMeters(
            _lastHistLat!,
            _lastHistLng!,
            pos.latitude,
            pos.longitude,
          )
        : double.infinity;

    final writes = <Future<dynamic>>[
      _supabase.from('officer_live_positions').upsert({
        'petugas_id': _officerId,
        'latitude': pos.latitude,
        'longitude': pos.longitude,
        'kecepatan_kmh': kmh,
        'bearing': double.parse(nextBearing.toStringAsFixed(1)),
        'accuracy': cleanAcc,
        'updated_at': nowIso,
      }, onConflict: 'petugas_id'),
      _supabase
          .from('profiles')
          .update({'is_online': true, 'last_seen': nowIso})
          .eq('id', _officerId),
    ];

    if (histMoved >= historyInsertMoveMeters) {
      _lastHistLat = pos.latitude;
      _lastHistLng = pos.longitude;
      writes.add(
        _supabase.from('lokasi_petugas').insert({
          'petugas_id': _officerId,
          'latitude': pos.latitude,
          'longitude': pos.longitude,
          'kecepatan_kmh': kmh,
          'bearing': double.parse(nextBearing.toStringAsFixed(1)),
          'accuracy': cleanAcc,
          'updated_at': nowIso,
        }),
      );
    }

    try {
      await Future.wait(writes);
    } catch (err) {
      telemetry.value = telemetry.value.copyWith(
        errorMessage: 'Gagal sinkron lokasi: $err',
      );
    }
  }

  Future<void> stop({bool updateOffline = true}) async {
    await _positionSub?.cancel();
    _positionSub = null;
    if (updateOffline) {
      telemetry.value = telemetry.value.copyWith(
        status: TrackingStateStatus.stopped,
        errorMessage: null,
      );
      try {
        await _supabase
            .from('profiles')
            .update({
              'is_online': false,
              'last_seen': DateTime.now().toUtc().toIso8601String(),
            })
            .eq('id', _officerId);
      } catch (_) {}
    }
  }

  void dispose() {
    unawaited(_positionSub?.cancel());
    telemetry.dispose();
  }
}
