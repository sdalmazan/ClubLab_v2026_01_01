import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchClubNotification } from "@/lib/notifications/router";
import { sendEmailAlert } from "@/lib/email/mailer";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

const STAFF_ROLES = new Set([
  "super_admin",
  "club_admin",
  "head_coach",
  "coach",
  "physical_coach",
  "medical_director",
  "physio",
  "sporting_director",
  "academy_director",
  "academy_coordinator",
]);

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date");
    const todayStr = new Date().toISOString().split("T")[0];

    // Read role override cookie
    const cookieHeader = request.headers.get("cookie") || "";
    const matchOverride = cookieHeader.match(/cl_role_override=([^;]+)/);
    const roleOverride = matchOverride ? decodeURIComponent(matchOverride[1]) : null;

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    const isSuperAdmin = ctx.isSuperAdmin;
    const activeRole = isSuperAdmin && roleOverride && roleOverride !== "super_admin" ? roleOverride : ctx.role;
    const player = ctx.player;
    const orgId = ctx.organizationId;

    if (!orgId) {
      return NextResponse.json({ slots: [], appointments: [], myAppointment: null });
    }

    // Read organization settings for consultations & appointments
    const { data: org } = await supabase
      .from("organizations")
      .select("settings")
      .eq("id", orgId)
      .single();

    const settings = org?.settings || {};
    let consList: any[] = Array.isArray(settings.physio_consultations) ? settings.physio_consultations : [];
    if (settings.active_physio_consultation && !consList.some((c: any) => c.date === settings.active_physio_consultation.date)) {
      consList.push(settings.active_physio_consultation);
    }

    // Query squad players to enrich player names & jersey numbers
    const { data: squadPlayers } = await supabase
      .from("players")
      .select(`
        id,
        first_name,
        last_name,
        sporting_name,
        player_team_memberships(jersey_number)
      `)
      .eq("organization_id", orgId);

    const playerMap = new Map<string, { name: string; jersey: number | null }>();
    if (squadPlayers) {
      for (const p of squadPlayers) {
        const name = p.sporting_name || `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Jugador";
        const jersey = (p.player_team_memberships as any)?.[0]?.jersey_number ?? null;
        playerMap.set(p.id, { name, jersey });
      }
    }

    // Filter active open consultations
    let activeOpenCons = consList.filter((c: any) => c && c.isOpen !== false);

    if (dateParam) {
      activeOpenCons = activeOpenCons.filter((c: any) => c.date === dateParam || c.date === todayStr);
    } else {
      activeOpenCons = activeOpenCons.filter((c: any) => !c.date || c.date >= todayStr);
    }

    activeOpenCons.sort((a: any, b: any) => (a.date || "").localeCompare(b.date || ""));

    const formattedSlots = activeOpenCons.map((activeCons: any) => {
      const bookings = activeCons.bookings || [];
      const myBooking = bookings.find((b: any) => (b.playerId || b.player_id) === player?.id);
      const slotDuration = activeCons.slotMin || 10;
      const defaultCapacity = Math.floor(120 / slotDuration); // 12 slots for 10 min
      const maxCap = activeCons.maxCapacity || defaultCapacity;

      return {
        id: activeCons.id || `slot-${activeCons.date || todayStr}`,
        date: activeCons.date || todayStr,
        startTime: activeCons.startTime || "18:00",
        endTime: activeCons.endTime || "20:30",
        physioName: activeCons.physioName || "Fisioterapeuta del Club",
        maxCapacity: maxCap,
        currentBookingsCount: bookings.length,
        availablePlaces: Math.max(0, maxCap - bookings.length),
        isFull: bookings.length >= maxCap,
        isBookedByMe: !!myBooking,
        myBookingNotes: myBooking?.notes || null,
        slotMin: slotDuration,
      };
    });

    // Retrieve saved appointments
    let rawAppList: any[] = Array.isArray(settings.physio_appointments) ? [...settings.physio_appointments] : [];

    // Also synthesize any consultation bookings into appointments list if not present
    for (const cons of activeOpenCons) {
      const bookings = cons.bookings || [];
      for (const b of bookings) {
        const pId = b.playerId || b.player_id;
        if (pId && !rawAppList.some((a: any) => a.player_id === pId && (a.date === cons.date || !a.date))) {
          const pInfo = playerMap.get(pId);
          rawAppList.push({
            id: b.id || `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            consultation_id: cons.id,
            player_id: pId,
            player_name: b.playerName || pInfo?.name || "Jugador",
            jersey_number: b.jerseyNumber ?? pInfo?.jersey ?? null,
            reason: b.notes || b.reason || "Consulta Fisioterapia",
            status: "pending",
            scheduled_time: b.scheduledTime || undefined,
            selected_time_slots: b.selectedTimeSlots || [],
            date: cons.date || todayStr,
            created_at: b.createdAt || new Date().toISOString(),
          });
        }
      }
    }

    // Normalize dates and enrich player info
    const appList = rawAppList.map((a: any) => {
      const normalizedDate = (!a.date || !a.date.includes("-")) ? todayStr : a.date;
      const pInfo = playerMap.get(a.player_id);

      return {
        ...a,
        date: normalizedDate,
        player_name: (a.player_name && a.player_name !== "Jugador") ? a.player_name : (pInfo?.name || a.player_name || "Jugador"),
        jersey_number: a.jersey_number ?? pInfo?.jersey ?? null,
      };
    });

    let filteredAppList = appList;
    if (dateParam) {
      filteredAppList = appList.filter((a: any) => a.date === dateParam || a.date === todayStr);
    }

    // Direct resolution of user's personal appointment for today / active consultation
    const myAppointment = filteredAppList.find((a: any) =>
      (player?.id && a.player_id === player.id) ||
      (player?.sporting_name && a.player_name === player.sporting_name) ||
      (user?.email && a.player_email === user.email)
    ) || null;

    // Players MUST NEVER see other players' medical/physio appointments
    const isStaff = Boolean(activeRole && STAFF_ROLES.has(activeRole));
    const visibleAppointments = isStaff
      ? filteredAppList
      : (myAppointment ? [myAppointment] : []);

    return NextResponse.json({ slots: formattedSlots, appointments: visibleAppointments, myAppointment });
  } catch (err: any) {
    return NextResponse.json({ slots: [], appointments: [], myAppointment: null });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
      slotId,
      action,
      date,
      startTime,
      endTime,
      slotMin,
      appointmentId,
      assignments,
      scheduled_time,
      end_time,
      duration_min,
      notes,
      preferredDay,
      selectedTimeSlots,
      reason,
      status,
      fitness_result,
      playerId,
      playerName,
      jerseyNumber
    } = body;

    // Resolve player & org using canonical context (avoids non-existent players.team_id)
    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    const playerRow = ctx.player
      ? {
          id: ctx.player.id,
          first_name: ctx.player.first_name,
          last_name: ctx.player.last_name,
          sporting_name: ctx.player.sporting_name,
          organization_id: ctx.player.organization_id,
          team_id: ctx.player.team_id,
          player_team_memberships: ctx.player.jersey_number != null ? [{ jersey_number: ctx.player.jersey_number }] : [],
        }
      : null;
    const orgRole = ctx.organizationId
      ? { organization_id: ctx.organizationId, team_id: ctx.player?.team_id ?? null, role: ctx.role }
      : null;
    const orgId = ctx.organizationId;

    if (!orgId) {
      return NextResponse.json({ error: "No organization found" }, { status: 403 });
    }

    const isStaff = Boolean(orgRole?.role && STAFF_ROLES.has(orgRole.role));
    const STAFF_ONLY_ACTIONS = new Set([
      "open_consultation",
      "delete_consultation",
      "bulk_assign",
      "update_appointment",
      "add_appointment",
    ]);

    if (STAFF_ONLY_ACTIONS.has(action) && !isStaff) {
      return NextResponse.json({ error: "Forbidden: se requieren permisos de staff" }, { status: 403 });
    }

    const { data: org } = await supabase
      .from("organizations")
      .select("settings")
      .eq("id", orgId)
      .single();

    const existingSettings = org?.settings || {};
    let appList: any[] = Array.isArray(existingSettings.physio_appointments) ? [...existingSettings.physio_appointments] : [];
    let consList: any[] = Array.isArray(existingSettings.physio_consultations) ? [...existingSettings.physio_consultations] : [];

    // ── 1. OPEN CONSULTATION ──
    if (action === "open_consultation") {
      const consDate = date || new Date().toISOString().split("T")[0];
      const newSlot = {
        id: `slot-${consDate}`,
        date: consDate,
        startTime: startTime || "18:00",
        endTime: endTime || "20:30",
        physioName: "Fisioterapeuta del Club",
        maxCapacity: 12,
        currentBookingsCount: 0,
        availablePlaces: 12,
        isFull: false,
        isBookedByMe: false,
        slotMin: slotMin || 10,
        isOpen: true,
        createdAt: new Date().toISOString(),
        bookings: [],
      };

      const idx = consList.findIndex((c: any) => c.date === consDate);
      if (idx >= 0) {
        consList[idx] = { ...consList[idx], ...newSlot, bookings: consList[idx].bookings || [] };
      } else {
        consList.push(newSlot);
      }

      const updatedSettings = {
        ...existingSettings,
        active_physio_consultation: newSlot,
        physio_consultations: consList,
      };

      const adminSupabaseForWrite = createAdminClient();
      const { error: orgWriteErr } = await adminSupabaseForWrite
        .from("organizations")
        .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
        .eq("id", orgId);
      if (orgWriteErr) {
        return NextResponse.json({ error: orgWriteErr.message }, { status: 500 });
      }

      // Dispatch in-app notifications and email alerts to all squad players
      try {
        const { data: squadPlayers } = await supabase
          .from("players")
          .select("id, user_id, email, first_name, last_name, sporting_name")
          .eq("organization_id", orgId);

        if (squadPlayers && squadPlayers.length > 0) {
          const notifTitle = "🩺 Consulta de Fisioterapia Abierta";
          const notifBody = `El fisioterapeuta ha abierto consulta para hoy ${consDate} (${startTime || "18:00"}h - ${endTime || "20:30"}h). ¡Apúntate en la app para reservar tu franja!`;

          const notifRows = squadPlayers
            .filter((p) => p.user_id)
            .map((p) => ({
              organization_id: orgId,
              user_id: p.user_id,
              title: notifTitle,
              body: notifBody,
              type: "info",
              is_read: false,
              metadata: { slot_date: consDate, start_time: startTime || "18:00", actionUrl: "/player" },
            }));

          if (notifRows.length > 0) {
            await supabase.from("notifications").insert(notifRows);
          }
        }
      } catch (notifErr: any) {
        console.error("Error dispatching consultation notifications to squad players:", notifErr);
      }

      return NextResponse.json({ success: true, slot: newSlot });
    }

    // ── 2. DELETE CONSULTATION ──
    if (action === "delete_consultation") {
      const targetDate = date || new Date().toISOString().split("T")[0];
      consList = consList.filter((c: any) => c.date !== targetDate);

      const activeCons = existingSettings.active_physio_consultation;
      const updatedActive = activeCons && activeCons.date === targetDate ? null : activeCons;

      const updatedSettings = {
        ...existingSettings,
        active_physio_consultation: updatedActive,
        physio_consultations: consList,
      };

      const adminSupabaseForWrite = createAdminClient();
      const { error: orgWriteErr } = await adminSupabaseForWrite
        .from("organizations")
        .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
        .eq("id", orgId);
      if (orgWriteErr) {
        return NextResponse.json({ error: orgWriteErr.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, message: "Consulta eliminada" });
    }

    // ── 3. BULK ASSIGN APPOINTMENTS (AUTO-ASSIGN FROM PHYSIO) ──
    if (action === "bulk_assign" && Array.isArray(assignments)) {
      const updatedAppointments: any[] = [];

      for (const item of assignments) {
        const idx = appList.findIndex((a: any) => a.id === item.appointmentId);
        if (idx >= 0) {
          const prevApp = appList[idx];
          const hasNewTime = item.scheduled_time && item.scheduled_time !== prevApp.scheduled_time;

          appList[idx] = {
            ...prevApp,
            scheduled_time: item.scheduled_time || prevApp.scheduled_time,
            end_time: item.end_time || prevApp.end_time,
            duration_min: item.duration_min || prevApp.duration_min || 10,
            status: item.status || "scheduled",
            updated_at: new Date().toISOString(),
          };

          updatedAppointments.push(appList[idx]);

          // Notify player when time is assigned
          if (hasNewTime || item.scheduled_time) {
            const targetPlayerId = appList[idx].player_id;
            const targetPlayerName = appList[idx].player_name || "Jugador";
            const appDate = appList[idx].date || new Date().toISOString().split("T")[0];
            const assignedTime = appList[idx].scheduled_time;

            try {
              await dispatchClubNotification({
                playerId: targetPlayerId,
                title: "📅 Hora de Cita con Fisioterapeuta Asignada",
                body: `Hola ${targetPlayerName}, el fisioterapeuta ha asignado tu turno para la consulta del ${appDate} a las ${assignedTime}h.`,
                actionUrl: "/player",
                actionText: "Ver Cita en App",
              });
            } catch (e) {
              console.error("Error dispatching app notification:", e);
            }
          }
        }
      }

      const updatedSettings = {
        ...existingSettings,
        physio_appointments: appList,
      };

      const adminSupabaseForWrite = createAdminClient();
      const { error: orgWriteErr } = await adminSupabaseForWrite
        .from("organizations")
        .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
        .eq("id", orgId);
      if (orgWriteErr) {
        return NextResponse.json({ error: orgWriteErr.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, updatedCount: updatedAppointments.length, appointments: appList });
    }

    // ── 4. UPDATE APPOINTMENT (SINGLE BY PHYSIO) ──
    if (action === "update_appointment" && appointmentId) {
      const idx = appList.findIndex((a: any) => a.id === appointmentId);
      if (idx >= 0) {
        const prevApp = appList[idx];
        const hasNewTime = scheduled_time && scheduled_time !== prevApp.scheduled_time;

        appList[idx] = {
          ...prevApp,
          scheduled_time: scheduled_time !== undefined ? scheduled_time : prevApp.scheduled_time,
          end_time: end_time !== undefined ? end_time : prevApp.end_time,
          duration_min: duration_min !== undefined ? duration_min : (prevApp.duration_min || 10),
          status: status !== undefined ? status : prevApp.status,
          fitness_result: fitness_result !== undefined ? fitness_result : prevApp.fitness_result,
          notes: notes !== undefined ? notes : prevApp.notes,
          updated_at: new Date().toISOString(),
        };

        const updatedSettings = {
          ...existingSettings,
          physio_appointments: appList,
        };

        await supabase
          .from("organizations")
          .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
          .eq("id", orgId);

        // Notify player when time is assigned or changed
        if (hasNewTime || (scheduled_time && status === "scheduled")) {
          const targetPlayerId = appList[idx].player_id;
          const targetPlayerName = appList[idx].player_name || "Jugador";
          const appDate = appList[idx].date || new Date().toISOString().split("T")[0];
          const assignedTime = appList[idx].scheduled_time;

          // 1. App/WhatsApp notification
          try {
            await dispatchClubNotification({
              playerId: targetPlayerId,
              title: "📅 Hora de Cita con Fisioterapeuta Asignada",
              body: `Hola ${targetPlayerName}, el fisioterapeuta ha asignado/confirmado tu hora de cita para la consulta del ${appDate} a las ${assignedTime}h.`,
              actionUrl: "/player",
              actionText: "Ver Cita en App",
            });
          } catch (e) {
            console.error("Error dispatching app notification:", e);
          }

          // 2. Direct Email notification
          try {
            const { data: pRow } = await supabase
              .from("players")
              .select("email, first_name, last_name")
              .eq("id", targetPlayerId)
              .maybeSingle();

            if (pRow?.email) {
              await sendEmailAlert({
                to: pRow.email,
                recipientName: targetPlayerName || `${pRow.first_name || ""} ${pRow.last_name || ""}`.trim(),
                title: "📅 Confirmación de Cita de Fisioterapia",
                body: `El fisioterapeuta del club ha asignado la hora definitiva para tu cita de fisioterapia:\n\n• Fecha: ${appDate}\n• Hora asignada: ${assignedTime}h\n• Estado: Cita Confirmada\n\nPor favor, preséntate a la hora indicada en el área médica/fisioterapia del club.`,
                actionUrl: "/player",
                actionText: "Ver Cita en ClubLab",
              });
            }
          } catch (e) {
            console.error("Error sending physio email alert:", e);
          }
        }

        return NextResponse.json({ success: true, appointment: appList[idx] });
      }
    }

    // ── 5. ADD APPOINTMENT (MANUALLY BY PHYSIO OR PLAYER) ──
    if (action === "add_appointment") {
      const targetDate = date || preferredDay || new Date().toISOString().split("T")[0];
      const newApp = {
        id: `app-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        consultation_id: `cons-${targetDate}`,
        player_id: playerId || `p-${Date.now()}`,
        player_name: playerName || "Jugador",
        jersey_number: jerseyNumber != null ? Number(jerseyNumber) : null,
        reason: reason || notes || "Consulta de Fisioterapia",
        status: scheduled_time ? "scheduled" : "pending",
        scheduled_time: scheduled_time || undefined,
        notes: notes || null,
        date: targetDate,
        created_at: new Date().toISOString(),
      };

      appList.push(newApp);

      const updatedSettings = {
        ...existingSettings,
        physio_appointments: appList,
      };

      const adminSupabaseForWrite = createAdminClient();
      const { error: orgWriteErr } = await adminSupabaseForWrite
        .from("organizations")
        .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
        .eq("id", orgId);
      if (orgWriteErr) {
        return NextResponse.json({ error: orgWriteErr.message }, { status: 500 });
      }

      if (scheduled_time && playerId) {
        try {
          await dispatchClubNotification({
            playerId,
            title: "📅 Nueva Cita de Fisioterapia Programada",
            body: `Hola ${playerName}, se ha programado tu cita de fisioterapia para el ${targetDate} a las ${scheduled_time}h.`,
            actionUrl: "/player",
            actionText: "Ver Cita",
          });

          const { data: pRow } = await supabase
            .from("players")
            .select("email")
            .eq("id", playerId)
            .maybeSingle();

          if (pRow?.email) {
            await sendEmailAlert({
              to: pRow.email,
              recipientName: playerName,
              title: "📅 Nueva Cita de Fisioterapia",
              body: `El fisioterapeuta del club ha programado tu cita:\n\n• Fecha: ${targetDate}\n• Hora: ${scheduled_time}h`,
              actionUrl: "/player",
              actionText: "Ver Cita en ClubLab",
            });
          }
        } catch (e) {}
      }

      return NextResponse.json({ success: true, appointment: newApp });
    }

    // ── 6. PLAYER REQUEST AVAILABILITY / BOOK SLOT ──
    if (action === "request_availability" || slotId) {
      const targetDate = date || preferredDay || new Date().toISOString().split("T")[0];
      const timeSlotList: string[] = Array.isArray(selectedTimeSlots) ? selectedTimeSlots : [];
      const appReason = reason || notes || (timeSlotList.length ? `Franjas elegidas: ${timeSlotList.join(", ")}` : "Consulta de Fisioterapia");
      const schedTime = timeSlotList.length === 1 ? timeSlotList[0] : (startTime || undefined);

      let resolvedId = isStaff
        ? (playerId || playerRow?.id || `p-${Date.now()}`)
        : playerRow?.id;
      if (!resolvedId) {
        return NextResponse.json({ error: "No se encontró ficha de jugador para esta cuenta." }, { status: 403 });
      }
      let resolvedName = playerName || (playerRow ? (playerRow.sporting_name || `${playerRow.first_name || ""} ${playerRow.last_name || ""}`.trim()) : "Jugador");
      let resolvedJersey = playerRow?.player_team_memberships?.[0]?.jersey_number ?? (jerseyNumber != null ? Number(jerseyNumber) : null);

      if (resolvedId && (!playerRow || playerRow.id !== resolvedId)) {
        const { data: targetPlayer } = await supabase
          .from("players")
          .select("id, sporting_name, first_name, last_name, player_team_memberships(jersey_number)")
          .eq("id", resolvedId)
          .maybeSingle();

        if (targetPlayer) {
          resolvedName = targetPlayer.sporting_name || `${targetPlayer.first_name || ""} ${targetPlayer.last_name || ""}`.trim();
          resolvedJersey = (targetPlayer.player_team_memberships as any)?.[0]?.jersey_number ?? resolvedJersey;
        }
      }

      const newApp = {
        id: `app-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        consultation_id: slotId || `cons-${targetDate}`,
        player_id: resolvedId,
        player_name: resolvedName,
        jersey_number: resolvedJersey,
        reason: appReason,
        selected_time_slots: timeSlotList,
        status: schedTime ? "scheduled" : "pending",
        scheduled_time: schedTime,
        notes: notes || (timeSlotList.length ? `Franjas elegidas: ${timeSlotList.join(", ")}` : undefined),
        date: targetDate,
        created_at: new Date().toISOString(),
      };

      // Upsert by player_id + date
      const existingIdx = appList.findIndex((a: any) => a.player_id === resolvedId && a.date === targetDate);
      if (existingIdx >= 0) {
        appList[existingIdx] = {
          ...appList[existingIdx],
          ...newApp,
        };
      } else {
        appList.push(newApp);
      }

      // Sync booking directly into physio_consultations so both appointments tab and consultation slots show the booking
      const consIdx = consList.findIndex((c: any) => c.date === targetDate || c.id === slotId);
      const bookingObj = {
        id: `b-${resolvedId}`,
        playerId: resolvedId,
        player_id: resolvedId,
        playerName: resolvedName,
        jerseyNumber: resolvedJersey,
        notes: appReason,
        selectedTimeSlots: timeSlotList,
        createdAt: new Date().toISOString(),
      };

      if (consIdx >= 0) {
        const existingBookings = consList[consIdx].bookings || [];
        const bIdx = existingBookings.findIndex((b: any) => (b.playerId || b.player_id) === resolvedId);
        if (bIdx >= 0) {
          existingBookings[bIdx] = bookingObj;
        } else {
          existingBookings.push(bookingObj);
        }
        consList[consIdx].bookings = existingBookings;
      } else {
        consList.push({
          id: slotId || `slot-${targetDate}`,
          date: targetDate,
          startTime: startTime || "18:00",
          endTime: "20:30",
          physioName: "Fisioterapeuta del Club",
          maxCapacity: 12,
          currentBookingsCount: 1,
          availablePlaces: 11,
          isFull: false,
          isBookedByMe: false,
          slotMin: 10,
          isOpen: true,
          createdAt: new Date().toISOString(),
          bookings: [bookingObj],
        });
      }

      const updatedSettings = {
        ...existingSettings,
        physio_appointments: appList,
        physio_consultations: consList,
      };

      const adminSupabaseForWrite = createAdminClient();
      const { error: orgWriteErr } = await adminSupabaseForWrite
        .from("organizations")
        .update({ settings: updatedSettings, updated_at: new Date().toISOString() })
        .eq("id", orgId);
      if (orgWriteErr) {
        return NextResponse.json({ error: orgWriteErr.message }, { status: 500 });
      }

      // Notify all physio staff in the organization
      try {
        const { data: physioStaff } = await supabase
          .from("user_organization_roles")
          .select("user_id")
          .eq("organization_id", orgId)
          .in("role", ["physio", "medical_director", "doctor", "club_admin", "super_admin"]);

        if (physioStaff && physioStaff.length > 0) {
          const notifTitle = `🩺 Solicitud de cita: ${resolvedName}`;
          const notifBody = `${resolvedName} ha solicitado una cita de fisioterapia para el ${targetDate}. Motivo: ${appReason}. Franjas disponibles: ${timeSlotList.join(", ") || "a confirmar"}.`;

          const notificationsData = physioStaff.map((sm) => ({
            organization_id: orgId,
            user_id: sm.user_id,
            title: notifTitle,
            body: notifBody,
            type: "info",
            is_read: false,
            metadata: { appointment: newApp, actionUrl: "/injuries" },
          }));

          await supabase.from("notifications").insert(notificationsData);

          // Email notifications to physio staff (lookup only target staff IDs)
          try {
            const { createAdminClient } = await import("@/lib/supabase/admin");
            const { getAuthUsersByIds } = await import("@/lib/supabase/authLookup");
            const adminSupabase = createAdminClient();
            const authUsersMap = await getAuthUsersByIds(
              adminSupabase,
              physioStaff.map((sm) => sm.user_id)
            );

            for (const sm of physioStaff) {
              const authUser = authUsersMap.get(sm.user_id);
              if (authUser?.email) {
                const recipientName = authUser.user_metadata?.full_name || authUser.email.split("@")[0];
                sendEmailAlert({
                  to: authUser.email,
                  recipientName,
                  title: notifTitle,
                  body: `${notifBody}\n\nRevisa la agenda de fisioterapia en ClubLab para asignar el horario definitivo.`,
                  actionUrl: "/injuries",
                  actionText: "Ver Solicitud en ClubLab",
                }).catch((e: any) => console.error("[Physio notify email error]", e));
              }
            }
          } catch (emailErr: any) {
            console.error("[Physio email notify error]", emailErr.message);
          }
        }
      } catch (notifErr: any) {
        console.error("[Physio notification error]", notifErr.message);
      }

      return NextResponse.json({
        success: true,
        message: "Solicitud registrada con éxito. El fisioterapeuta revisará tus horarios.",
        appointment: newApp,
      });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
