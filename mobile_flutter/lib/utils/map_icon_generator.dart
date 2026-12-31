import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';

class MapIconGenerator {
  static Future<Uint8List> _render(
    int width,
    int height,
    void Function(Canvas canvas, Size size) drawer,
  ) async {
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(
      recorder,
      Rect.fromLTWH(0, 0, width.toDouble(), height.toDouble()),
    );
    drawer(canvas, Size(width.toDouble(), height.toDouble()));
    final picture = recorder.endRecording();
    final image = await picture.toImage(width, height);
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    return byteData!.buffer.asUint8List();
  }

  static Future<Uint8List> buildHospitalBadge({
    required Color fillColor,
  }) {
    return _render(84, 84, (canvas, size) {
      final center = Offset(size.width / 2, size.height / 2);
      final radius = size.width * 0.42;

      canvas.drawCircle(
        center,
        radius,
        Paint()..color = fillColor,
      );
      canvas.drawCircle(
        center,
        radius,
        Paint()
          ..color = Colors.white
          ..style = PaintingStyle.stroke
          ..strokeWidth = 5.5,
      );

      final crossPaint = Paint()..color = Colors.white;
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(center: center, width: 13, height: 42),
          const Radius.circular(3),
        ),
        crossPaint,
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(center: center, width: 42, height: 13),
          const Radius.circular(3),
        ),
        crossPaint,
      );
    });
  }

  static Future<Uint8List> buildTendaMedisIcon() {
    return _render(88, 88, (canvas, size) {
      final w = size.width;
      final h = size.height;

      // Shadow
      final shadowPath = Path()
        ..moveTo(w * 0.5, h * 0.16)
        ..lineTo(w * 0.88, h * 0.78)
        ..lineTo(w * 0.12, h * 0.78)
        ..close();
      canvas.drawPath(
        shadowPath,
        Paint()..color = Colors.black.withValues(alpha: 0.35),
      );

      // Tent body
      final tentPath = Path()
        ..moveTo(w * 0.5, h * 0.18)
        ..lineTo(w * 0.86, h * 0.82)
        ..lineTo(w * 0.14, h * 0.82)
        ..close();
      canvas.drawPath(
        tentPath,
        Paint()..color = const Color(0xFF38BDF8),
      );
      canvas.drawPath(
        tentPath,
        Paint()
          ..color = Colors.white
          ..style = PaintingStyle.stroke
          ..strokeWidth = 4.0
          ..strokeJoin = StrokeJoin.round,
      );

      // Door flap
      final doorPath = Path()
        ..moveTo(w * 0.5, h * 0.44)
        ..lineTo(w * 0.65, h * 0.82)
        ..lineTo(w * 0.35, h * 0.82)
        ..close();
      canvas.drawPath(
        doorPath,
        Paint()..color = const Color(0xFF0369A1),
      );

      // Red Cross Badge
      final crossCenter = Offset(w * 0.5, h * 0.33);
      canvas.drawCircle(crossCenter, 11, Paint()..color = Colors.white);
      final redPaint = Paint()..color = const Color(0xFFDC2626);
      canvas.drawRect(
        Rect.fromCenter(center: crossCenter, width: 4.5, height: 13),
        redPaint,
      );
      canvas.drawRect(
        Rect.fromCenter(center: crossCenter, width: 13, height: 4.5),
        redPaint,
      );
    });
  }

  static Future<Uint8List> buildAmbulansDinkesIcon() {
    return _render(108, 68, (canvas, size) {
      final w = size.width;
      final h = size.height;

      // Body
      final body = RRect.fromRectAndCorners(
        Rect.fromLTWH(8, 12, w - 24, h - 26),
        topLeft: const Radius.circular(8),
        topRight: const Radius.circular(6),
        bottomLeft: const Radius.circular(4),
        bottomRight: const Radius.circular(4),
      );
      canvas.drawRRect(body, Paint()..color = Colors.white);

      // Hood/Cab nose
      final cab = RRect.fromRectAndCorners(
        Rect.fromLTWH(w - 28, 22, 20, h - 36),
        topRight: const Radius.circular(10),
        bottomRight: const Radius.circular(5),
      );
      canvas.drawRRect(cab, Paint()..color = const Color(0xFFF1F5F9));

      // Green Dinkes Stripe
      canvas.drawRect(
        Rect.fromLTWH(8, h * 0.5, w - 16, 8),
        Paint()..color = const Color(0xFF16A34A),
      );

      // Outline
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(8, 12, w - 16, h - 26),
          const Radius.circular(6),
        ),
        Paint()
          ..color = const Color(0xFF0F172A)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.5,
      );

      // Siren
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.54, 6, 12, 6),
          const Radius.circular(3),
        ),
        Paint()..color = const Color(0xFF0284C7),
      );

      // Green Cross on Body
      final cc = Offset(w * 0.34, h * 0.36);
      final gp = Paint()..color = const Color(0xFF16A34A);
      canvas.drawRect(Rect.fromCenter(center: cc, width: 5, height: 14), gp);
      canvas.drawRect(Rect.fromCenter(center: cc, width: 14, height: 5), gp);

      // Wheels
      final wheelPaint = Paint()..color = const Color(0xFF0F172A);
      final rimPaint = Paint()..color = const Color(0xFFCBD5E1);
      for (final wx in [w * 0.28, w * 0.74]) {
        canvas.drawCircle(Offset(wx, h - 13), 8.5, wheelPaint);
        canvas.drawCircle(Offset(wx, h - 13), 4.0, rimPaint);
      }
    });
  }

  static Future<Uint8List> buildMobilPmiIcon() {
    return _render(108, 68, (canvas, size) {
      final w = size.width;
      final h = size.height;

      // Body
      final body = RRect.fromRectAndCorners(
        Rect.fromLTWH(8, 12, w - 24, h - 26),
        topLeft: const Radius.circular(8),
        topRight: const Radius.circular(6),
        bottomLeft: const Radius.circular(4),
        bottomRight: const Radius.circular(4),
      );
      canvas.drawRRect(body, Paint()..color = Colors.white);

      // Hood/Cab nose
      final cab = RRect.fromRectAndCorners(
        Rect.fromLTWH(w - 28, 22, 20, h - 36),
        topRight: const Radius.circular(10),
        bottomRight: const Radius.circular(5),
      );
      canvas.drawRRect(cab, Paint()..color = const Color(0xFFF1F5F9));

      // Red PMI Stripe
      canvas.drawRect(
        Rect.fromLTWH(8, h * 0.5, w - 16, 8),
        Paint()..color = const Color(0xFFDC2626),
      );

      // Outline
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(8, 12, w - 16, h - 26),
          const Radius.circular(6),
        ),
        Paint()
          ..color = const Color(0xFF0F172A)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.5,
      );

      // Lightbar
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.54, 6, 12, 6),
          const Radius.circular(3),
        ),
        Paint()..color = const Color(0xFFDC2626),
      );

      // Red PMI Cross on Body
      final cc = Offset(w * 0.34, h * 0.36);
      final rp = Paint()..color = const Color(0xFFDC2626);
      canvas.drawRect(Rect.fromCenter(center: cc, width: 5, height: 14), rp);
      canvas.drawRect(Rect.fromCenter(center: cc, width: 14, height: 5), rp);

      // Wheels
      final wheelPaint = Paint()..color = const Color(0xFF0F172A);
      final rimPaint = Paint()..color = const Color(0xFFCBD5E1);
      for (final wx in [w * 0.28, w * 0.74]) {
        canvas.drawCircle(Offset(wx, h - 13), 8.5, wheelPaint);
        canvas.drawCircle(Offset(wx, h - 13), 4.0, rimPaint);
      }
    });
  }

  static Future<Uint8List> buildMarkerPillIcon({
    required Color fillColor,
    required Color borderColor,
    required Color dotColor,
  }) {
    return _render(56, 56, (canvas, size) {
      final center = Offset(size.width / 2, size.height / 2);
      canvas.drawCircle(center, 20, Paint()..color = fillColor);
      canvas.drawCircle(
        center,
        20,
        Paint()
          ..color = borderColor
          ..style = PaintingStyle.stroke
          ..strokeWidth = 4.5,
      );
      canvas.drawCircle(center, 7, Paint()..color = dotColor);
    });
  }
}
