-- Allow 'TRC Ranger' in officer registration & admin creation RPCs

CREATE OR REPLACE FUNCTION public.register_petugas(
  p_email text,
  p_password text,
  p_nama text,
  p_unit text DEFAULT 'TRC'::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_user_id UUID := gen_random_uuid();
  v_clean_email TEXT := LOWER(TRIM(p_email));
  v_clean_nama TEXT := NULLIF(TRIM(p_nama), '');
  v_clean_unit TEXT := TRIM(COALESCE(p_unit, ''));
BEGIN
  IF v_clean_email IS NULL OR v_clean_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Format email tidak valid.';
  END IF;

  IF p_password IS NULL OR LENGTH(p_password) < 6 OR LENGTH(p_password) > 128 THEN
    RAISE EXCEPTION 'Password harus antara 6 hingga 128 karakter.';
  END IF;

  IF v_clean_unit NOT IN ('TRC', 'Ambulans', 'TRC Ranger') THEN
    RAISE EXCEPTION 'Unit tim harus TRC, Ambulans, atau TRC Ranger.';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email) THEN
    RAISE EXCEPTION 'Email % sudah terdaftar. Silakan langsung masuk.', v_clean_email;
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    is_sso_user, is_anonymous, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_clean_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    NOW(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'nama_lengkap', COALESCE(v_clean_nama, SPLIT_PART(v_clean_email, '@', 1)),
      'unit_tim', v_clean_unit
    ),
    false,
    false,
    NOW(),
    NOW(),
    '', '', '', ''
  );

  INSERT INTO auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_clean_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    NOW(),
    NOW(),
    NOW()
  );

  RETURN v_user_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_create_officer(
  p_email text,
  p_password text,
  p_nama text,
  p_unit text DEFAULT 'TRC'::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_user_id UUID := gen_random_uuid();
  v_clean_email TEXT := LOWER(TRIM(p_email));
  v_clean_nama TEXT := NULLIF(TRIM(p_nama), '');
  v_clean_unit TEXT := COALESCE(NULLIF(TRIM(p_unit), ''), 'TRC');
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang diizinkan membuat akun petugas.';
  END IF;

  IF v_clean_email IS NULL OR v_clean_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Format email tidak valid.';
  END IF;

  IF p_password IS NULL OR LENGTH(p_password) < 6 OR LENGTH(p_password) > 128 THEN
    RAISE EXCEPTION 'Password minimal 6 karakter.';
  END IF;

  IF v_clean_unit NOT IN ('TRC', 'Ambulans', 'TRC Ranger') THEN
    RAISE EXCEPTION 'Unit tim harus TRC, Ambulans, atau TRC Ranger.';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email) THEN
    RAISE EXCEPTION 'Email % sudah terdaftar.', v_clean_email;
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    is_sso_user, is_anonymous, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_clean_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    NOW(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'nama_lengkap', COALESCE(v_clean_nama, SPLIT_PART(v_clean_email, '@', 1)),
      'unit_tim', v_clean_unit
    ),
    false,
    false,
    NOW(),
    NOW(),
    '', '', '', ''
  );

  INSERT INTO auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_clean_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    NOW(),
    NOW(),
    NOW()
  );

  RETURN v_user_id;
END;
$function$;
