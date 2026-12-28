import 'package:flutter_test/flutter_test.dart';
import 'package:peta_risiko_pk3d/models/tracking_models.dart';

void main() {
  test('createCircleRingCoords generates closed polygon ring', () {
    final ring = createCircleRingCoords(-6.2088, 106.8456, 300);
    expect(ring.length, 49);
    expect(ring.first[0], closeTo(ring.last[0], 1e-6));
    expect(ring.first[1], closeTo(ring.last[1], 1e-6));
  });
}
