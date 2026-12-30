import 'package:flutter/material.dart';
import '../models/tracking_models.dart';
import '../widgets/siagagis_map_view.dart';
import 'admin_dashboard_screen.dart';

class AdminLiveMapScreen extends StatelessWidget {
  final List<AdminOfficerItem> onlineOfficers;
  final List<ZonaRisiko> radarZones;
  final List<TitikRujukan> titikRujukan;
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

  const AdminLiveMapScreen({
    super.key,
    required this.onlineOfficers,
    required this.radarZones,
    required this.titikRujukan,
    required this.plotingItems,
    required this.jalurEvakuasiList,
    this.jalurPipaGasList = const [],
    required this.focusTarget,
    required this.onSaveRadarGroup,
    required this.onDeleteRadarZone,
  });

  @override
  Widget build(BuildContext context) {
    final officers = <MapOfficerMarker>[
      for (final item in onlineOfficers)
        if (item.location != null)
          MapOfficerMarker(
            id: item.profile.id,
            label: '${item.profile.namaLengkap} (${item.profile.unitTim})',
            lat: item.location!.latitude,
            lng: item.location!.longitude,
          ),
    ];

    return SiagaGisMapView(
      isAdmin: true,
      officers: officers,
      radarZones: radarZones,
      titikRujukan: titikRujukan,
      plotingItems: plotingItems,
      jalurEvakuasiList: jalurEvakuasiList,
      jalurPipaGasList: jalurPipaGasList,
      focusTarget: focusTarget,
      onSaveRadarGroup: onSaveRadarGroup,
      onDeleteRadarZone: onDeleteRadarZone,
    );
  }
}
