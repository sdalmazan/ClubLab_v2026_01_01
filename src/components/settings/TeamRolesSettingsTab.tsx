"use client";

import { useState, useEffect } from "react";
import { Users, UserPlus, ShieldCheck, Mail, CheckCircle2, AlertCircle, RefreshCw, UserCheck, Trash2, Clock, Send, KeyRound } from "lucide-react";

interface StaffMember {
  id: string;
  user_id: string;
  organization_id: string;
  role: string;
  is_admin?: boolean;
  created_at: string;
  email: string;
  full_name: string;
  is_pending?: boolean;
}

interface TeamRolesSettingsTabProps {
  organizationId: string;
}

const ROLE_OPTIONS = [
  { value: "super_admin", label: "Super Administrador" },
  { value: "club_admin", label: "Administrador del Club / Director" },
  { value: "head_coach", label: "Primer Entrenador (Head Coach)" },
  { value: "coach", label: "Entrenador / Ayudante" },
  { value: "physical_coach", label: "Preparador Físico" },
  { value: "medical_director", label: "Director Médico" },
  { value: "physio", label: "Fisioterapeuta / Servicios Médicos" },
  { value: "sporting_director", label: "Director Deportivo / Scouting" },
  { value: "academy_director", label: "Director de Cantera / Academia" },
  { value: "academy_coordinator", label: "Coordinador de Cantera" },
  { value: "player", label: "Jugador" },
];

export function TeamRolesSettingsTab({ organizationId }: TeamRolesSettingsTabProps) {
  const [members, setMembers] = useState<StaffMember[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Invite Form Modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("coach");
  const [inviteIsAdmin, setInviteIsAdmin] = useState(false);
  const [submittingInvite, setSubmittingInvite] = useState(false);

  const availableRoleOptions = isSuperAdmin
    ? ROLE_OPTIONS
    : ROLE_OPTIONS.filter((opt) => opt.value !== "super_admin");

  useEffect(() => {
    loadData();
  }, [organizationId]);

  async function loadData() {
    try {
      setLoading(true);
      const res = await fetch("/api/organization/roles");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al cargar equipo");
      if (Array.isArray(data)) {
        setMembers(data);
        setIsSuperAdmin(data.some((m: any) => m.role === "super_admin"));
      } else {
        setMembers(data.members || []);
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
      }
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "Error al cargar la lista de personal." });
    } finally {
      setLoading(false);
    }
  }

  async function handleRoleChange(userId: string, newRole: string) {
    try {
      setUpdatingUserId(userId);
      setFeedback(null);

      const res = await fetch("/api/organization/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          role: newRole,
          organizationId,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al actualizar rol");

      setMembers((prev) =>
        prev.map((m) => (m.user_id === userId ? { ...m, role: newRole } : m))
      );
      setFeedback({ type: "success", message: "Rol actualizado correctamente." });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "No se pudo cambiar el rol." });
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleToggleAdminPermission(userId: string, targetMemberName: string, nextIsAdmin: boolean) {
    try {
      setUpdatingUserId(userId);
      setFeedback(null);

      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_user_admin_permission",
          userId: userId,
          isAdmin: nextIsAdmin,
        }),
      });

      if (!res.ok) throw new Error("Error al actualizar permisos de administrador");

      setMembers((prev) =>
        prev.map((m) => (m.user_id === userId ? { ...m, is_admin: nextIsAdmin } : m))
      );
      setFeedback({
        type: "success",
        message: nextIsAdmin
          ? `Permisos de Administrador concedidos a ${targetMemberName}.`
          : `Permisos de Administrador revocados para ${targetMemberName}.`,
      });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "No se pudo cambiar el permiso de admin." });
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleSendPasswordReset(email: string) {
    if (!email || email === "Sin correo") return;
    try {
      setFeedback(null);
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_password_reset",
          email,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al enviar recuperación de contraseña");

      setFeedback({ type: "success", message: `Correo de restablecimiento de contraseña enviado a ${email}.` });
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "Error al enviar el restablecimiento." });
    }
  }

  async function handleSendInvitationReminder(userId: string, email: string) {
    try {
      setFeedback(null);
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remind_invitation",
          invitationId: userId,
          email,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al enviar el recordatorio");

      setFeedback({ type: "success", message: `Recordatorio de invitación reenviado a ${email}.` });
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "Error al reenviar la invitación." });
    }
  }

  async function handleDeleteMember(userId: string, email: string) {
    if (!confirm(`¿Estás seguro de eliminar a "${email}" del equipo y la organización?`)) return;

    try {
      setFeedback(null);
      const res = await fetch(`/api/organization/roles?userId=${userId}&organizationId=${organizationId}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al eliminar miembro del equipo");

      setMembers((prev) => prev.filter((m) => m.user_id !== userId));
      setFeedback({ type: "success", message: `Usuario ${email} eliminado del equipo correctamente.` });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "Error al eliminar el usuario." });
    }
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;

    try {
      setSubmittingInvite(true);
      setFeedback(null);

      const res = await fetch("/api/organization/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
          organizationId,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al enviar invitación");

      if (inviteIsAdmin && data?.user_id) {
        await fetch("/api/admin/manage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "toggle_user_admin_permission",
            userId: data.user_id,
            isAdmin: true,
          }),
        });
      }

      setFeedback({ type: "success", message: `Invitación enviada correctamente a ${inviteEmail}.` });
      setShowInviteModal(false);
      setInviteEmail("");
      setInviteIsAdmin(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      setFeedback({ type: "error", message: err.message || "Error al enviar invitación." });
    } finally {
      setSubmittingInvite(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/10 pb-4">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Usuarios y Roles del Club
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Administra los accesos del cuerpo técnico, invita nuevos miembros y asigna permisos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-2 rounded-xl border border-white/10 hover:border-white/20 bg-slate-900 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title="Recargar personal"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => setShowInviteModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Invitar miembro
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 animate-fade-in ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : "bg-rose-500/10 border-rose-500/20 text-rose-400"
          }`}
        >
          {feedback.type === "success" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {feedback.message}
        </div>
      )}

      {/* Members List Table */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-12">
          <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-emerald-500" />
          <p className="text-xs text-slate-500 mt-2">Cargando cuentas y roles del club...</p>
        </div>
      ) : (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-white/10 bg-slate-950 text-xxs text-slate-400 font-mono uppercase tracking-wider">
                <th className="p-3.5">Usuario</th>
                <th className="p-3.5">Correo electrónico</th>
                <th className="p-3.5">Rol</th>
                <th className="p-3.5 text-center">Admin</th>
                <th className="p-3.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500 italic">
                    No se encontraron miembros registrados en esta organización.
                  </td>
                </tr>
              ) : (
                members.map((member) => {
                  const isPrimaryAdminRole = member.role === "super_admin" || member.role === "club_admin";
                  const hasAdminAccess = isPrimaryAdminRole || member.is_admin === true;

                  return (
                    <tr key={member.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center font-bold text-emerald-400 text-xs shrink-0">
                            {member.full_name ? member.full_name.charAt(0).toUpperCase() : "M"}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white block">{member.full_name}</span>
                              {member.is_pending && (
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider text-slate-400 bg-white/5 border border-white/10 uppercase">
                                  Pendiente
                                </span>
                              )}
                            </div>
                            <span className="text-[9px] font-mono text-slate-500">ID: #{member.user_id.slice(0, 8)}</span>
                          </div>
                        </div>
                      </td>

                      <td className="p-4 text-slate-300 font-medium">{member.email}</td>

                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <select
                            value={member.role}
                            disabled={updatingUserId === member.user_id}
                            onChange={(e) => handleRoleChange(member.user_id, e.target.value)}
                            className="rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-semibold px-3 py-1.5 focus:border-emerald-500 focus:outline-none cursor-pointer disabled:opacity-50"
                          >
                            {availableRoleOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          {updatingUserId === member.user_id && (
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-emerald-400" />
                          )}
                        </div>
                      </td>

                      <td className="p-4 text-center">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer bg-white/5 border border-white/10 px-2.5 py-1 rounded-xl hover:bg-white/10 transition-all select-none">
                          <input
                            type="checkbox"
                            checked={hasAdminAccess}
                            disabled={isPrimaryAdminRole || updatingUserId === member.user_id}
                            onChange={(e) => handleToggleAdminPermission(member.user_id, member.full_name || member.email, e.target.checked)}
                            className="rounded border-white/20 text-emerald-500 focus:ring-emerald-500/30 cursor-pointer"
                          />
                          <span className={`text-[10px] font-bold ${hasAdminAccess ? "text-emerald-400" : "text-slate-400"}`}>
                            {hasAdminAccess ? "✓ Admin" : "No Admin"}
                          </span>
                        </label>
                      </td>

                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {member.is_pending && (
                            <button
                              type="button"
                              onClick={() => handleSendInvitationReminder(member.user_id, member.email)}
                              className="p-1.5 rounded-lg border border-sky-500/20 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 transition-all cursor-pointer"
                              title="Reenviar recordatorio de invitación"
                            >
                              <Send className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleSendPasswordReset(member.email)}
                            className="p-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-all cursor-pointer"
                            title="Mandar recuperación de contraseña"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteMember(member.user_id, member.email)}
                            className="p-1.5 rounded-lg border border-white/5 bg-white/5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/20 transition-all cursor-pointer"
                            title="Eliminar usuario del equipo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: INVITE MEMBER */}
      {showInviteModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleInviteSubmit}
            className="bg-slate-900 border border-white/10 w-full max-w-md rounded-xl p-5 space-y-4 animate-fade-in"
          >
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Mail className="h-4 w-4 text-emerald-400" />
                Invitar miembro al club
              </h3>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="text-slate-400 hover:text-white text-xs font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Correo Electrónico del Miembro *
                </label>
                <input
                  type="email"
                  required
                  placeholder="usuario@tuclub.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 text-white text-xs px-3 py-2 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Rol Principal Asignado *
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 text-white text-xs px-3 py-2 focus:border-emerald-500 focus:outline-none"
                >
                  {availableRoleOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={inviteIsAdmin}
                    onChange={(e) => setInviteIsAdmin(e.target.checked)}
                    className="rounded border-white/20 text-emerald-500 focus:ring-emerald-500/30"
                  />
                  <span className="text-xs text-slate-300 font-medium">
                    Conceder permisos de Administrador del Club
                  </span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingInvite}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 disabled:opacity-50 flex items-center gap-1.5"
              >
                {submittingInvite && <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-slate-950" />}
                Enviar Invitación / Asignar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
