"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";

const fields = [
  ["age", "Edad", "number"], ["occupation", "Ocupación", "text"], ["studyHoursPerDay", "Horas de estudio al día", "number"],
  ["workHoursPerDay", "Horas de trabajo al día", "number"], ["availableHoursPerDay", "Horas disponibles al día", "number"],
  ["energyMorning", "Energía mañana (1-5)", "number"], ["energyAfternoon", "Energía tarde (1-5)", "number"], ["energyNight", "Energía noche (1-5)", "number"],
  ["workloadTolerance", "Tolerancia a la carga (1-5)", "number"],
];
const initialForm = Object.fromEntries([
  ...fields.map(([name]) => [name, ""]),
  ["role", ""], ["learningStyle", ""], ["workMethod", ""],
  ["preferredActivities", ""], ["distractions", ""], ["personalGoals", ""],
]);

function numberValue(value) { return value === "" ? undefined : Number(value); }
function listValue(value) { const list = value.split(",").map((item) => item.trim()).filter(Boolean); return list.length ? list : undefined; }

export default function ProfileForm({ userId }) {
  const saveProfile = useMutation(anyApi.userProfiles.saveProfile);
  const effectiveUserId = userId || (typeof window !== "undefined" ? JSON.parse(window.localStorage.getItem("task-manager-user") || "null")?.googleId : "");
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  async function submit(event) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      if (!effectiveUserId) throw new Error("Primero inicia sesión para guardar tu perfil.");
      await saveProfile({
        userId: effectiveUserId,
        ...Object.fromEntries(fields.filter(([, , type]) => type === "number").map(([name]) => [name, numberValue(form[name])])),
        role: form.role || undefined, learningStyle: form.learningStyle || undefined, workMethod: form.workMethod || undefined,
        preferredActivities: listValue(form.preferredActivities), distractions: listValue(form.distractions), personalGoals: listValue(form.personalGoals),
      });
      setMessage("Perfil guardado correctamente.");
    } catch (error) { setMessage(error.message || "No se pudo guardar el perfil."); }
    finally { setSaving(false); }
  }

  return <form className="profile-form" onSubmit={submit}>
    <h2>Completa tu perfil</h2><p className="form-help">Estos datos nos ayudan a personalizar tu experiencia.</p>
    <div className="form-grid">
      {fields.map(([name, label, type]) => <label key={name}>{label}<input name={name} type={type} min={type === "number" ? "0" : undefined} max={name.startsWith("energy") || name === "workloadTolerance" ? "5" : undefined} step={type === "number" ? "0.5" : undefined} value={form[name]} onChange={update} /></label>)}
      <label>Rol<select name="role" value={form.role} onChange={update}><option value="">Selecciona</option><option>Estudiante</option><option>Profesional</option><option>Otro</option></select></label>
      <label>Estilo de aprendizaje<select name="learningStyle" value={form.learningStyle} onChange={update}><option value="">Selecciona</option><option>Visual</option><option>Auditivo</option><option>Kinestésico</option><option>Mixto</option></select></label>
      <label>Método de trabajo<input name="workMethod" value={form.workMethod} onChange={update} placeholder="Pomodoro, time blocking..." /></label>
    </div>
    <label>Actividades preferidas <span>(separadas por comas)</span><input name="preferredActivities" value={form.preferredActivities} onChange={update} /></label>
    <label>Distracciones <span>(separadas por comas)</span><input name="distractions" value={form.distractions} onChange={update} /></label>
    <label>Metas personales <span>(separadas por comas)</span><textarea name="personalGoals" value={form.personalGoals} onChange={update} rows="3" /></label>
    <button className="google-button profile-submit" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar perfil"}</button>
    {message && <p className="status">{message}</p>}
  </form>;
}
