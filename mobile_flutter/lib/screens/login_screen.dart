import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'admin_shell_screen.dart';
import 'live_map_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen>
    with SingleTickerProviderStateMixin {
  final _formKey = GlobalKey<FormState>();
  final _namaController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  late final AnimationController _auroraController;
  bool _isRegisterMode = false;
  String _unitTim = 'TRC';
  bool _loading = false;
  bool _btnPressed = false;
  bool _obscurePassword = true;
  String? _errorMsg;

  @override
  void initState() {
    super.initState();
    _auroraController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 9),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _auroraController.dispose();
    _namaController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleSubmit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _errorMsg = null;
    });

    try {
      final supabase = Supabase.instance.client;
      final cleanEmail = _emailController.text.trim();
      final cleanPassword = _passwordController.text;

      if (_isRegisterMode) {
        final cleanNama = _namaController.text.trim();
        await supabase.rpc(
          'register_petugas',
          params: {
            'p_email': cleanEmail,
            'p_password': cleanPassword,
            'p_nama': cleanNama.isNotEmpty
                ? cleanNama
                : cleanEmail.split('@').first,
            'p_unit': _unitTim,
          },
        );
      }

      final res = await supabase.auth.signInWithPassword(
        email: cleanEmail,
        password: cleanPassword,
      );

      final user = res.user;
      if (user == null) {
        setState(() {
          _errorMsg = 'Gagal masuk. Periksa kembali email dan password.';
          _loading = false;
        });
        return;
      }

      final profileRow = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();
      final role = (profileRow?['role'] as String?) ?? 'petugas';
      final isAdmin = role == 'admin';

      if (!isAdmin) {
        await supabase
            .from('profiles')
            .update({
              'is_online': true,
              'last_seen': DateTime.now().toUtc().toIso8601String(),
            })
            .eq('id', user.id);
      }

      if (!mounted) return;
      final targetScreen =
          isAdmin ? const AdminShellScreen() : const LiveMapScreen();
      Navigator.of(context).pushReplacement(
        PageRouteBuilder(
          transitionDuration: const Duration(milliseconds: 320),
          pageBuilder: (context, animation, secondaryAnimation) => targetScreen,
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(opacity: animation, child: child);
          },
        ),
      );
    } on PostgrestException catch (e) {
      setState(() {
        _errorMsg = e.message;
        _loading = false;
      });
    } on AuthException catch (e) {
      setState(() {
        _errorMsg = e.message;
        _loading = false;
      });
    } catch (e) {
      setState(() {
        _errorMsg = 'Terjadi kesalahan: $e';
        _loading = false;
      });
    }
  }

  InputDecoration _inputDecoration({
    required String label,
    required IconData icon,
    String? hint,
    Widget? suffixIcon,
  }) {
    return InputDecoration(
      labelText: label,
      hintText: hint,
      hintStyle: const TextStyle(color: Color(0xFF475569), fontSize: 13),
      labelStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
      prefixIcon: Icon(icon, color: const Color(0xFF64748B), size: 20),
      suffixIcon: suffixIcon,
      filled: true,
      fillColor: const Color(0xAA070A10),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFF1E293B)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFF1E293B)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFF38BDF8)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Scaffold(
      backgroundColor: const Color(0xFF060911),
      resizeToAvoidBottomInset: true,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Animated Aurora Sky Background (GPU-friendly gradients)
          AnimatedBuilder(
            animation: _auroraController,
            builder: (context, _) {
              final t = _auroraController.value;
              return Stack(
                fit: StackFit.expand,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: RadialGradient(
                        center: Alignment(0.0, -0.85 + t * 0.15),
                        radius: 1.25,
                        colors: const [
                          Color(0x3D0E7490),
                          Color(0xEE060911),
                          Color(0xFF05070D),
                        ],
                      ),
                    ),
                  ),
                  Positioned(
                    top: -90 + (t * 40),
                    left: -80 + (t * 50),
                    child: Container(
                      width: 340,
                      height: 340,
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: RadialGradient(
                          colors: [
                            Color(0x4D10B981),
                            Color(0x240EA5E9),
                            Colors.transparent,
                          ],
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    bottom: -100 + ((1 - t) * 40),
                    right: -70 + ((1 - t) * 40),
                    child: Container(
                      width: 320,
                      height: 320,
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: RadialGradient(
                          colors: [
                            Color(0x4038BDF8),
                            Color(0x2214B8A6),
                            Colors.transparent,
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),

          // Login / Register Card
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: EdgeInsets.fromLTRB(
                  20,
                  20,
                  20,
                  bottomInset > 0 ? 28 : 20,
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: const Color(0xD90D121C),
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(
                        color: Colors.white.withValues(alpha: 0.14),
                      ),
                      boxShadow: const [
                        BoxShadow(
                          color: Color(0x55000000),
                          blurRadius: 28,
                          offset: Offset(0, 12),
                        ),
                      ],
                    ),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Center(
                            child: Image.asset(
                              'assets/logo-pk3d.png',
                              width: 165,
                            ),
                          ),
                          const SizedBox(height: 12),
                          const Text(
                            'SiagaGIS',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.4,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Sistem Informasi Geografis Siaga Risiko',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF38BDF8),
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Masuk dengan akun Admin atau Petugas PK3D DKI Jakarta',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 11.5,
                              color: Color(0xFF94A3B8),
                            ),
                          ),
                          const SizedBox(height: 20),

                          // Animated Sliding Pill Tab Switcher (Masuk <-> Daftar Petugas)
                          Container(
                            height: 44,
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              color: const Color(0x8805070D),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.12),
                              ),
                            ),
                            child: Stack(
                              children: [
                                AnimatedAlign(
                                  duration: const Duration(milliseconds: 240),
                                  curve: Curves.easeOutCubic,
                                  alignment: _isRegisterMode
                                      ? Alignment.centerRight
                                      : Alignment.centerLeft,
                                  child: FractionallySizedBox(
                                    widthFactor: 0.5,
                                    heightFactor: 1.0,
                                    child: Container(
                                      decoration: BoxDecoration(
                                        color: Colors.white.withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(9),
                                      ),
                                    ),
                                  ),
                                ),
                                Row(
                                  children: [
                                    Expanded(
                                      child: GestureDetector(
                                        behavior: HitTestBehavior.opaque,
                                        onTap: () {
                                          setState(() {
                                            _isRegisterMode = false;
                                            _errorMsg = null;
                                          });
                                        },
                                        child: Center(
                                          child: Text(
                                            'Masuk',
                                            style: TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w700,
                                              color: !_isRegisterMode
                                                  ? Colors.white
                                                  : const Color(0xFF94A3B8),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                    Expanded(
                                      child: GestureDetector(
                                        behavior: HitTestBehavior.opaque,
                                        onTap: () {
                                          setState(() {
                                            _isRegisterMode = true;
                                            _errorMsg = null;
                                          });
                                        },
                                        child: Center(
                                          child: Text(
                                            'Daftar Petugas',
                                            style: TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w700,
                                              color: _isRegisterMode
                                                  ? Colors.white
                                                  : const Color(0xFF94A3B8),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 18),

                          if (_errorMsg != null) ...[
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0x33EF4444),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: const Color(0x66EF4444),
                                ),
                              ),
                              child: Text(
                                _errorMsg!,
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFFFCA5A5),
                                ),
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],

                          // Extra fields for Daftar Petugas
                          AnimatedSize(
                            duration: const Duration(milliseconds: 220),
                            curve: Curves.easeOutCubic,
                            child: _isRegisterMode
                                ? Column(
                                    children: [
                                      TextFormField(
                                        controller: _namaController,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 14,
                                        ),
                                        decoration: _inputDecoration(
                                          label: 'Nama Lengkap / Call Sign',
                                          hint: 'Contoh: Ambulans 01 - Budi',
                                          icon: Icons.person_outline_rounded,
                                        ),
                                        validator: (val) {
                                          if (_isRegisterMode &&
                                              (val == null ||
                                                  val.trim().isEmpty)) {
                                            return 'Nama lengkap wajib diisi';
                                          }
                                          return null;
                                        },
                                      ),
                                      const SizedBox(height: 12),
                                      DropdownButtonFormField<String>(
                                        initialValue: _unitTim,
                                        dropdownColor: const Color(0xFF0D121C),
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 14,
                                        ),
                                        decoration: _inputDecoration(
                                          label: 'Unit Tim',
                                          icon: Icons.local_hospital_outlined,
                                        ),
                                        items: const [
                                          DropdownMenuItem(
                                            value: 'TRC',
                                            child: Text('TRC (Tim Reaksi Cepat)'),
                                          ),
                                          DropdownMenuItem(
                                            value: 'TRC Ranger',
                                            child: Text(
                                              'TRC Ranger (Motor Reaksi Cepat)',
                                            ),
                                          ),
                                          DropdownMenuItem(
                                            value: 'Ambulans',
                                            child: Text('Ambulans PK3D'),
                                          ),
                                        ],
                                        onChanged: (val) {
                                          if (val != null) {
                                            setState(() => _unitTim = val);
                                          }
                                        },
                                      ),
                                      const SizedBox(height: 12),
                                    ],
                                  )
                                : const SizedBox.shrink(),
                          ),

                          TextFormField(
                            controller: _emailController,
                            keyboardType: TextInputType.emailAddress,
                            autocorrect: false,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 14,
                            ),
                            decoration: _inputDecoration(
                              label: 'Email Operasional',
                              hint: 'nama@pk3d-jakarta.go.id',
                              icon: Icons.mail_outline_rounded,
                            ),
                            validator: (val) {
                              if (val == null || val.trim().isEmpty) {
                                return 'Email wajib diisi';
                              }
                              return null;
                            },
                          ),
                          const SizedBox(height: 12),

                          TextFormField(
                            controller: _passwordController,
                            obscureText: _obscurePassword,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 14,
                            ),
                            decoration: _inputDecoration(
                              label: 'Password',
                              hint: 'Minimal 6 karakter',
                              icon: Icons.lock_outline_rounded,
                              suffixIcon: IconButton(
                                onPressed: () {
                                  setState(() {
                                    _obscurePassword = !_obscurePassword;
                                  });
                                },
                                icon: Icon(
                                  _obscurePassword
                                      ? Icons.visibility_off_outlined
                                      : Icons.visibility_outlined,
                                  color: const Color(0xFF64748B),
                                  size: 20,
                                ),
                              ),
                            ),
                            validator: (val) {
                              if (val == null || val.length < 6) {
                                return 'Password minimal 6 karakter';
                              }
                              return null;
                            },
                          ),
                          const SizedBox(height: 20),

                          // Submit button with subtle scale press feedback
                          GestureDetector(
                            onTapDown: (_) => setState(() => _btnPressed = true),
                            onTapUp: (_) => setState(() => _btnPressed = false),
                            onTapCancel: () =>
                                setState(() => _btnPressed = false),
                            child: AnimatedScale(
                              scale: _btnPressed ? 0.97 : 1.0,
                              duration: const Duration(milliseconds: 110),
                              curve: Curves.easeOutCubic,
                              child: SizedBox(
                                height: 48,
                                child: ElevatedButton(
                                  onPressed: _loading ? null : _handleSubmit,
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: const Color(0xFF10B981),
                                    foregroundColor: const Color(0xFF090B0F),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    textStyle: const TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  child: _loading
                                      ? const SizedBox(
                                          width: 20,
                                          height: 20,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2.4,
                                            color: Color(0xFF090B0F),
                                          ),
                                        )
                                      : Text(
                                          _isRegisterMode
                                              ? 'Daftar & Aktifkan GPS'
                                              : 'Masuk ke Sistem',
                                        ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
