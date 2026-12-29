import { NextResponse } from "next/server";
import { fetchAndValidateDinkesRs } from "@/lib/dinkes/syncRsDinkes";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { ok: false, error: "Sesi tidak valid. Silakan login ulang." },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (profileError || profile?.role !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Akses ditolak. Hanya admin yang dapat menyinkronkan data RS." },
        { status: 403 }
      );
    }

    const result = await fetchAndValidateDinkesRs();
    if (result.stats.validCount < 50) {
      return NextResponse.json(
        {
          ok: false,
          error: `Sumber Dinkes hanya mengembalikan ${result.stats.validCount} titik valid (< 50). Data lama dipertahankan demi keamanan.`,
        },
        { status: 502 }
      );
    }

    // Hapus data RS lama hasil impor (created_by IS NULL), pertahankan plotingan manual admin
    const { error: deleteError } = await supabase
      .from("titik_rujukan")
      .delete()
      .in("kategori", ["rs_pemerintah", "rs_swasta"])
      .is("created_by", null);

    if (deleteError) {
      return NextResponse.json(
        { ok: false, error: `Gagal membersihkan data RS lama: ${deleteError.message}` },
        { status: 500 }
      );
    }

    const insertPayload = result.rows.map((r) => ({
      nama: r.nama,
      kategori: r.kategori,
      telepon: r.telepon,
      alamat: r.alamat,
      keterangan: r.keterangan,
      lat: r.lat,
      lng: r.lng,
      is_valid_coord: true,
      created_by: null,
    }));

    const { error: insertError } = await supabase
      .from("titik_rujukan")
      .insert(insertPayload);

    if (insertError) {
      return NextResponse.json(
        { ok: false, error: `Gagal menyimpan data RS baru: ${insertError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      total: result.stats.validCount,
      rsPemerintah: result.stats.rsPemerintah,
      rsSwasta: result.stats.rsSwasta,
      rejected: result.stats.rejectedCount,
      samples: result.stats.samples,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat menyinkronkan data RS Dinkes.",
      },
      { status: 500 }
    );
  }
}
