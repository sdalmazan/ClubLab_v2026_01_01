import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";
import { deletePlayerTask } from "@/services/tasks";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { taskId } = await params;

  try {
    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.isStaff || !ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden: solo el cuerpo técnico puede eliminar tareas" }, { status: 403 });
    }

    const { data: task } = await supabase
      .from("player_tasks")
      .select("id, organization_id")
      .eq("id", taskId)
      .maybeSingle();

    if (!task || task.organization_id !== ctx.organizationId) {
      return NextResponse.json({ error: "Forbidden: tarea no encontrada en tu organización" }, { status: 403 });
    }

    await deletePlayerTask(taskId);
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
