import 'package:flutter/material.dart';
import '../models/tracking_models.dart';

class AdminOfficerItem {
  final OfficerProfile profile;
  final OfficerLivePosition? location;

  const AdminOfficerItem({required this.profile, this.location});
}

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

  @override
  Widget build(BuildContext context) {
    final liveGpsCount = widget.onlineOfficers
        .where((o) => isOfficerGpsLive(o.location?.updatedAt))
        .length;

    TmaBanjir? highestTma;
    if (widget.tmaList.isNotEmpty) {
      final sorted = [...widget.tmaList]..sort((a, b) {
          final pA = getSiagaPriority(a.statusSiaga);
          final pB = getSiagaPriority(b.statusSiaga);
          if (pB != pA) return pB.compareTo(pA);
          return b.tinggiCm.compareTo(a.tinggiCm);
        });
      highestTma = sorted.first;
    }

    final filteredTma = _regionFilter == TmaRegionFilter.all
        ? widget.tmaList
        : widget.tmaList
            .where((t) => getTmaRegionCategory(t) == _regionFilter)
            .toList();

    return RefreshIndicator(
      color: const Color(0xFF38BDF8),
      backgroundColor: const Color(0xFF0D1118),
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 24),
        children: [
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: const Color(0xFF0D1118),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFF1E293B)),
            ),
            child: const Row(
              children: [
                Icon(Icons.shield_outlined, color: Color(0xFF38BDF8), size: 20),
                SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'SiagaGIS',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        'Sistem Informasi Geografis Siaga Risiko',
                        style: TextStyle(
                          color: Color(0xFF94A3B8),
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          // 4 KPI Cards (2x2 Grid)
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.5,
            children: [
              _KpiCard(
                title: 'Petugas Online',
                value: widget.onlineOfficers.length,
                subtitle: '$liveGpsCount GPS aktif',
                icon: Icons.groups_rounded,
                accentColor: const Color(0xFF10B981),
              ),
              _KpiCard(
                title: 'Total Zona Radar',
                value: widget.radarZones.length,
                subtitle: 'Cincin & area pantau',
                icon: Icons.radar_rounded,
                accentColor: const Color(0xFFF59E0B),
              ),
              _KpiCard(
                title: 'TMA Tertinggi',
                value: highestTma?.tinggiCm ?? 0,
                suffix: ' cm',
                badgeText: highestTma?.statusSiaga ?? 'Normal',
                subtitle: highestTma?.pintuAir ?? 'Belum ada data',
                icon: Icons.warning_amber_rounded,
                accentColor: getSiagaColor(highestTma?.statusSiaga ?? 'Normal'),
              ),
              _KpiCard(
                title: 'Pos Pantau Aktif',
                value: widget.tmaList.length,
                subtitle: 'DKI • Katulampa • TNG',
                icon: Icons.water_rounded,
                accentColor: const Color(0xFF38BDF8),
              ),
            ],
          ),

          const SizedBox(height: 18),

          // Daftar Unit Petugas Aktif
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: const Color(0xFF0D1118),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFF1E293B)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.local_hospital_rounded,
                      size: 16,
                      color: Color(0xFF10B981),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      'Unit Petugas Aktif (${widget.onlineOfficers.length})',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (widget.onlineOfficers.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: Text(
                      'Belum ada petugas yang sedang online saat ini.',
                      style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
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
                      final gpsLive = isOfficerGpsLive(item.location?.updatedAt);
                      return Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF111822),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF1E293B)),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 9,
                              height: 9,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: gpsLive
                                    ? const Color(0xFF34D399)
                                    : const Color(0xFF64748B),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    item.profile.namaLengkap,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${item.profile.unitTim} • ${gpsLive ? "GPS Live" : "Standby"} • ${item.location != null ? "${item.location!.kecepatanKmh.toStringAsFixed(1)} km/j" : "—"}',
                                    style: const TextStyle(
                                      color: Color(0xFF94A3B8),
                                      fontSize: 11.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            TextButton.icon(
                              onPressed: () => widget.onViewOfficerOnMap(item),
                              icon: const Icon(
                                Icons.map_rounded,
                                size: 15,
                                color: Color(0xFF38BDF8),
                              ),
                              label: const Text(
                                'Lihat di Peta',
                                style: TextStyle(
                                  color: Color(0xFF38BDF8),
                                  fontSize: 11.5,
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

          const SizedBox(height: 18),

          // Panel TMA Banjir Realtime
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: const Color(0xFF0D1118),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFF1E293B)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.waves_rounded,
                      size: 16,
                      color: Color(0xFF38BDF8),
                    ),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Pemantauan TMA Banjir Realtime',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    Text(
                      formatWibTime(widget.lastRefreshedAt),
                      style: const TextStyle(
                        color: Color(0xFF94A3B8),
                        fontSize: 10.5,
                        fontFamily: 'monospace',
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                const Text(
                  'Auto-refresh 30 detik + Supabase Realtime',
                  style: TextStyle(color: Color(0xFF64748B), fontSize: 11),
                ),
                const SizedBox(height: 10),

                // Region Filter Chips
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
                      style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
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
                        'naik' => const Color(0xFFF87171),
                        'turun' => const Color(0xFF34D399),
                        _ => const Color(0xFF94A3B8),
                      };

                      return Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFF111822),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: siagaColor.withValues(alpha: 0.3),
                          ),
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
                                      color: Colors.white,
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${tma.wilayah} • ${tma.sungai}',
                                    style: const TextStyle(
                                      color: Color(0xFF94A3B8),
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
                                          color:
                                              siagaColor.withValues(alpha: 0.16),
                                          borderRadius:
                                              BorderRadius.circular(6),
                                          border: Border.all(
                                            color: siagaColor.withValues(
                                                alpha: 0.45),
                                          ),
                                        ),
                                        child: Text(
                                          tma.statusSiaga,
                                          style: TextStyle(
                                            color: siagaColor,
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w700,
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
                                    color: Colors.white,
                                    fontSize: 18,
                                    fontWeight: FontWeight.w800,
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
  final String suffix;
  final String? badgeText;
  final String subtitle;
  final IconData icon;
  final Color accentColor;

  const _KpiCard({
    required this.title,
    required this.value,
    this.suffix = '',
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
        color: const Color(0xFF0D1118),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFF1E293B)),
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
                    color: Color(0xFF94A3B8),
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Icon(icon, size: 16, color: accentColor),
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
                  '${val.round()}$suffix',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    fontFamily: 'monospace',
                  ),
                ),
              ),
              if (badgeText != null) ...[
                const SizedBox(width: 6),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: accentColor.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(5),
                  ),
                  child: Text(
                    badgeText!,
                    style: TextStyle(
                      color: accentColor,
                      fontSize: 9.5,
                      fontWeight: FontWeight.w700,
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
            style: const TextStyle(color: Color(0xFF64748B), fontSize: 10.5),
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
          color: selected ? const Color(0xFF38BDF8) : const Color(0xFF111822),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: selected ? const Color(0xFF38BDF8) : const Color(0xFF1E293B),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
            color: selected ? const Color(0xFF090B0F) : const Color(0xFFCBD5E1),
          ),
        ),
      ),
    );
  }
}
