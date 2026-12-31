import 'package:flutter/material.dart';
import '../models/tracking_models.dart';

class AdminOfficerItem {
  final OfficerProfile profile;
  final OfficerLivePosition? location;

  const AdminOfficerItem({
    required this.profile,
    this.location,
  });
}

enum TmaRegionFilter { all, jakarta, katulampa, tangerang }

class AdminDashboardScreen extends StatefulWidget {
  final List<AdminOfficerItem> onlineOfficers;
  final List<ZonaRisiko> radarZones;
  final List<TmaBanjir> tmaList;
  final DateTime lastRefreshedAt;
  final bool refreshing;
  final Future<void> Function() onRefresh;
  final void Function(AdminOfficerItem officer) onViewOfficerOnMap;

  const AdminDashboardScreen({
    super.key,
    required this.onlineOfficers,
    required this.radarZones,
    required this.tmaList,
    required this.lastRefreshedAt,
    required this.refreshing,
    required this.onRefresh,
    required this.onViewOfficerOnMap,
  });

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  TmaRegionFilter _regionFilter = TmaRegionFilter.all;

  bool _matchesRegion(TmaBanjir tma, TmaRegionFilter filter) {
    if (filter == TmaRegionFilter.all) return true;
    final wilayah = tma.wilayah.toLowerCase();
    final pintu = tma.pintuAir.toLowerCase();
    switch (filter) {
      case TmaRegionFilter.jakarta:
        return wilayah.contains('jakarta') ||
            wilayah.contains('dki') ||
            (!wilayah.contains('katulampa') &&
                !pintu.contains('katulampa') &&
                !wilayah.contains('tangerang') &&
                !pintu.contains('cisadane'));
      case TmaRegionFilter.katulampa:
        return wilayah.contains('katulampa') ||
            pintu.contains('katulampa') ||
            wilayah.contains('bogor');
      case TmaRegionFilter.tangerang:
        return wilayah.contains('tangerang') ||
            pintu.contains('tangerang') ||
            pintu.contains('cisadane');
      case TmaRegionFilter.all:
        return true;
    }
  }

  String _highestSiagaLabel() {
    var highest = 4;
    var label = 'Normal';
    for (final tma in widget.tmaList) {
      final s = tma.statusSiaga.toLowerCase();
      if (s.contains('siaga 1') || s.contains('awas')) return 'Siaga 1';
      if ((s.contains('siaga 2') || s.contains('siaga ii')) && highest > 2) {
        highest = 2;
        label = 'Siaga 2';
      } else if ((s.contains('siaga 3') || s.contains('waspada')) &&
          highest > 3) {
        highest = 3;
        label = 'Siaga 3';
      }
    }
    return label;
  }

  @override
  Widget build(BuildContext context) {
    final gpsLiveCount = widget.onlineOfficers
        .where((o) => isOfficerGpsLive(o.location?.updatedAt))
        .length;
    final publishedRadarCount =
        widget.radarZones.where((z) => z.isPublishedToPetugas).length;
    final filteredTma =
        widget.tmaList.where((t) => _matchesRegion(t, _regionFilter)).toList();

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      color: const Color(0xFF0284C7),
      backgroundColor: Colors.white,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 24),
        children: [
          // Command Banner (Clean White V18)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Colors.white, Color(0xFFF0F9FF)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x0A0F172A),
                  blurRadius: 14,
                  offset: Offset(0, 4),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFE0F2FE),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: const Text(
                        'COMMAND CENTER PK3D',
                        style: TextStyle(
                          color: Color(0xFF0369A1),
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.6,
                        ),
                      ),
                    ),
                    const Spacer(),
                    Text(
                      'Sync ${formatWibTime(widget.lastRefreshedAt)}',
                      style: const TextStyle(
                        color: Color(0xFF64748B),
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                const Text(
                  'Kesiapsiagaan SiagaGIS DKI Jakarta',
                  style: TextStyle(
                    color: Color(0xFF0F172A),
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  'Status TMA tertinggi: ${_highestSiagaLabel()} • $publishedRadarCount Radar aktif ke Petugas',
                  style: const TextStyle(
                    color: Color(0xFF475569),
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          // 4 KPI Cards Grid (Clean White V18)
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.48,
            children: [
              _KpiCard(
                title: 'Petugas Aktif',
                value: widget.onlineOfficers.length,
                badgeText: '$gpsLiveCount GPS Live',
                subtitle: 'Online / Siaga',
                icon: Icons.people_alt_rounded,
                accentColor: const Color(0xFF059669),
              ),
              _KpiCard(
                title: 'Zona Radar',
                value: widget.radarZones.length,
                badgeText: '$publishedRadarCount Live',
                subtitle: 'Cincin risiko & draft',
                icon: Icons.radar_rounded,
                accentColor: const Color(0xFFD97706),
              ),
              _KpiCard(
                title: 'Pos Pantau TMA',
                value: widget.tmaList.length,
                badgeText: _highestSiagaLabel(),
                subtitle: 'Jakarta • Katulampa • TNG',
                icon: Icons.waves_rounded,
                accentColor: const Color(0xFF0284C7),
              ),
              _KpiCard(
                title: 'GPS Terdeteksi',
                value: gpsLiveCount,
                subtitle: 'Pergerakan real-time',
                icon: Icons.my_location_rounded,
                accentColor: const Color(0xFF0D9488),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Active Field Officers Card
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x080F172A),
                  blurRadius: 12,
                  offset: Offset(0, 4),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Unit Petugas Aktif',
                        style: TextStyle(
                          color: Color(0xFF0F172A),
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFECFDF5),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: const Color(0xFFA7F3D0)),
                      ),
                      child: Text(
                        '${widget.onlineOfficers.length} Unit',
                        style: const TextStyle(
                          color: Color(0xFF047857),
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (widget.onlineOfficers.isEmpty)
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: const Text(
                      'Belum ada unit petugas yang online saat ini.',
                      style: TextStyle(color: Color(0xFF64748B), fontSize: 12),
                    ),
                  )
                else
                  ListView.separated(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: widget.onlineOfficers.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (_, idx) {
                      final item = widget.onlineOfficers[idx];
                      final pos = item.location;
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
                            if (item.profile.unitTim.trim().toLowerCase() ==
                                    'trc ranger' ||
                                item.profile.unitTim.trim().toLowerCase() ==
                                    'trc_ranger')
                              Container(
                                width: 34,
                                height: 26,
                                padding: const EdgeInsets.all(2),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFE0F2FE),
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                      color: const Color(0xFF7DD3FC)),
                                ),
                                child: Image.asset(
                                  'assets/images/trc-ranger-motor.png',
                                  fit: BoxFit.contain,
                                ),
                              )
                            else
                              Container(
                                width: 10,
                                height: 10,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: gpsLive
                                      ? const Color(0xFF10B981)
                                      : const Color(0xFFF59E0B),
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
                                    'Unit ${item.profile.unitTim} • ${gpsLive ? "GPS Live" : "Standby"} • ${(pos?.kecepatanKmh ?? 0).round()} km/j',
                                    style: const TextStyle(
                                      color: Color(0xFF64748B),
                                      fontSize: 11,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            TextButton.icon(
                              onPressed: () => widget.onViewOfficerOnMap(item),
                              icon: const Icon(Icons.map_rounded, size: 16),
                              label: const Text('Peta'),
                              style: TextButton.styleFrom(
                                foregroundColor: const Color(0xFF0284C7),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 6,
                                ),
                                textStyle: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // TMA Banjir Realtime Panel (Clean White V18)
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x080F172A),
                  blurRadius: 12,
                  offset: Offset(0, 4),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'TMA Banjir Realtime',
                  style: TextStyle(
                    color: Color(0xFF0F172A),
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 2),
                const Text(
                  'DKI Jakarta, Bendung Katulampa & Tangerang',
                  style: TextStyle(
                    color: Color(0xFF64748B),
                    fontSize: 11.5,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 10),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _RegionChip(
                        label: 'Semua (${widget.tmaList.length})',
                        selected: _regionFilter == TmaRegionFilter.all,
                        onTap: () =>
                            setState(() => _regionFilter = TmaRegionFilter.all),
                      ),
                      const SizedBox(width: 6),
                      _RegionChip(
                        label: 'DKI Jakarta',
                        selected: _regionFilter == TmaRegionFilter.jakarta,
                        onTap: () => setState(
                            () => _regionFilter = TmaRegionFilter.jakarta),
                      ),
                      const SizedBox(width: 6),
                      _RegionChip(
                        label: 'Bendung Katulampa',
                        selected: _regionFilter == TmaRegionFilter.katulampa,
                        onTap: () => setState(
                            () => _regionFilter = TmaRegionFilter.katulampa),
                      ),
                      const SizedBox(width: 6),
                      _RegionChip(
                        label: 'Tangerang',
                        selected: _regionFilter == TmaRegionFilter.tangerang,
                        onTap: () => setState(
                            () => _regionFilter = TmaRegionFilter.tangerang),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                if (filteredTma.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: Text(
                      'Belum ada data TMA untuk wilayah ini.',
                      style: TextStyle(color: Color(0xFF64748B), fontSize: 12),
                    ),
                  )
                else
                  ListView.separated(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: filteredTma.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (_, idx) {
                      final tma = filteredTma[idx];
                      final siagaColor = getSiagaColor(tma.statusSiaga);
                      final trendIcon = switch (tma.tren.toLowerCase()) {
                        'naik' => Icons.trending_up_rounded,
                        'turun' => Icons.trending_down_rounded,
                        _ => Icons.trending_flat_rounded,
                      };
                      final trendColor = switch (tma.tren.toLowerCase()) {
                        'naik' => const Color(0xFFE11D48),
                        'turun' => const Color(0xFF059669),
                        _ => const Color(0xFF64748B),
                      };

                      return Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    tma.pintuAir,
                                    style: const TextStyle(
                                      color: Color(0xFF0F172A),
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${tma.wilayah} • ${tma.sungai}',
                                    style: const TextStyle(
                                      color: Color(0xFF64748B),
                                      fontSize: 11,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  Row(
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 7,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: siagaColor.withValues(alpha: 0.14),
                                          borderRadius:
                                              BorderRadius.circular(6),
                                          border: Border.all(
                                            color: siagaColor.withValues(
                                                alpha: 0.4),
                                          ),
                                        ),
                                        child: Text(
                                          tma.statusSiaga,
                                          style: TextStyle(
                                            color: siagaColor,
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Icon(trendIcon,
                                          size: 14, color: trendColor),
                                      const SizedBox(width: 3),
                                      Text(
                                        tma.tren,
                                        style: TextStyle(
                                          color: trendColor,
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  '${tma.tinggiCm} cm',
                                  style: const TextStyle(
                                    color: Color(0xFF0F172A),
                                    fontSize: 18,
                                    fontWeight: FontWeight.w900,
                                    fontFamily: 'monospace',
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  formatWibTime(tma.updatedAt),
                                  style: const TextStyle(
                                    color: Color(0xFF64748B),
                                    fontSize: 10,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String title;
  final int value;
  final String? badgeText;
  final String subtitle;
  final IconData icon;
  final Color accentColor;

  const _KpiCard({
    required this.title,
    required this.value,
    this.badgeText,
    required this.subtitle,
    required this.icon,
    required this.accentColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: const [
          BoxShadow(
            color: Color(0x060F172A),
            blurRadius: 10,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Color(0xFF475569),
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Icon(icon, size: 17, color: accentColor),
            ],
          ),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: value.toDouble()),
                duration: const Duration(milliseconds: 450),
                curve: Curves.easeOutCubic,
                builder: (_, val, _) => Text(
                  '${val.round()}',
                  style: const TextStyle(
                    color: Color(0xFF0F172A),
                    fontSize: 22,
                    fontWeight: FontWeight.w900,
                    fontFamily: 'monospace',
                  ),
                ),
              ),
              if (badgeText != null) ...[
                const SizedBox(width: 6),
                Flexible(
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: accentColor.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      badgeText!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: accentColor,
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
          Text(
            subtitle,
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
    );
  }
}

class _RegionChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _RegionChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: selected ? const Color(0xFF0F172A) : const Color(0xFFE2E8F0),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w700,
            color: selected ? Colors.white : const Color(0xFF475569),
          ),
        ),
      ),
    );
  }
}
