import 'package:flutter/material.dart';
import '../models/tracking_models.dart';
import '../widgets/siagagis_map_view.dart';
import 'admin_dashboard_screen.dart';

class AdminLiveMapScreen extends StatelessWidget {
  final List<AdminOfficerItem> onlineOfficers;
  final List<ZonaRisiko> radarZones;
  final List<TitikRujukan> titikRujukan;
  final List<KegiatanPloting> kegiatanList;
  final List<PlotingItem> plotingItems;
  final List<JalurEvakuasi> jalurEvakuasiList;
  final List<JalurPipaGas> jalurPipaGasList;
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
  final Future<void> Function(ZonaRisiko zone, bool published)
      onToggleRadarPublish;
  final Future<void> Function(String id, bool published)
      onToggleKegiatanPublish;
  final Future<void> Function({
    required String nama,
    required String kategori,
    String? keterangan,
  }) onCreateKegiatanPloting;

  const AdminLiveMapScreen({
    super.key,
    required this.onlineOfficers,
    required this.radarZones,
    required this.titikRujukan,
    this.kegiatanList = const [],
    required this.plotingItems,
    required this.jalurEvakuasiList,
    this.jalurPipaGasList = const [],
    this.focusTarget,
    required this.onSaveRadarGroup,
    required this.onDeleteRadarZone,
    required this.onToggleRadarPublish,
    required this.onToggleKegiatanPublish,
    required this.onCreateKegiatanPloting,
  });

  @override
  Widget build(BuildContext context) {
    final mapOfficers = onlineOfficers
        .where((o) => o.location != null)
        .map(
          (o) => MapOfficerMarker(
            id: o.profile.id,
            label: o.profile.namaLengkap,
            lat: o.location!.latitude,
            lng: o.location!.longitude,
          ),
        )
        .toList();

    return SiagaGisMapView(
      isAdmin: true,
      officers: mapOfficers,
      radarZones: radarZones,
      titikRujukan: titikRujukan,
      kegiatanList: kegiatanList,
      plotingItems: plotingItems,
      jalurEvakuasiList: jalurEvakuasiList,
      jalurPipaGasList: jalurPipaGasList,
      focusTarget: focusTarget,
      onSaveRadarGroup: onSaveRadarGroup,
      onDeleteRadarZone: onDeleteRadarZone,
      onToggleRadarPublish: onToggleRadarPublish,
      onToggleKegiatanPublish: onToggleKegiatanPublish,
      onCreateKegiatanPloting: onCreateKegiatanPloting,
    );
  }
}
