import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user organization role
    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id) {
      return NextResponse.json({ error: "No organization associated with this user" }, { status: 400 });
    }

    // Check permissions (strictly aligned with branding settings access)
    const allowedRoles = ["super_admin", "club_admin"];
    if (!allowedRoles.includes(orgRole.role)) {
      return NextResponse.json({ error: "Forbidden: Insufficient permissions" }, { status: 403 });
    }

    const orgId = orgRole.organization_id;

    // Parse formData
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    // Strict MIME whitelist (blocks SVG XSS) and size cap
    const cleanExtension = ALLOWED_IMAGE_TYPES[file.type];
    if (!cleanExtension) {
      return NextResponse.json(
        { error: "Formato no permitido. Usa PNG, JPG o WEBP." },
        { status: 400 }
      );
    }

    if (file.size > MAX_LOGO_BYTES) {
      return NextResponse.json(
        { error: "La imagen supera el límite de 2 MB." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Upload to Supabase Storage public bucket (works reliably on Vercel serverless)
    const adminSupabase = createAdminClient();
    const filePath = `${orgId}.${cleanExtension}`;

    const { error: uploadErr } = await adminSupabase.storage
      .from("club-logos")
      .upload(filePath, buffer, {
        contentType: file.type,
        upsert: true,
        cacheControl: "3600",
      });

    if (uploadErr) {
      console.error("Supabase Storage upload error:", uploadErr);
      return NextResponse.json({ error: uploadErr.message }, { status: 500 });
    }

    const { data: publicUrlData } = adminSupabase.storage
      .from("club-logos")
      .getPublicUrl(filePath);

    const logoUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

    return NextResponse.json({ logoUrl });
  } catch (err: any) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: err.message || "Internal Server Error" }, { status: 500 });
  }
}
