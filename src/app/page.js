"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";

const TOKEN_KEY = "task-manager-access-token";
const USER_KEY = "task-manager-user";
const GOOGLE_USERINFO = "https://www.googleapis.com/oauth2/v3/userinfo";
const EMPTY = { tasks: [], analysis: null, criticalPath: null, plan: null };

const unwrap = (value) => value?.data || value || {};
const idOf = (task) => task?.taskId || task?.id || task?._id;
const titleOf = (task) => task?.title || "Tarea sin título";
const priorityRank = (value) => ({ urgent: 0, high: 1, medium: 2, low: 3 }[String(value || "medium").toLowerCase()] ?? 2);
const importanceOf = (task) => task?.importanceIA ?? task?.importance ?? 0;
const dueTime = (task) => { if (!task?.dueDate) return Number.POSITIVE_INFINITY; const time = new Date(task.dueDate).getTime(); return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time; };
const durationOf = (task) => task?.estimatedMinutes ?? task?.aiEstimatedMinutes ?? 0;
const sortTasks = (tasks) => [...tasks].sort((a, b) => priorityRank(a.priorityIA || a.priority) - priorityRank(b.priorityIA || b.priority) || Number(importanceOf(b)) - Number(importanceOf(a)) || dueTime(a) - dueTime(b) || durationOf(b) - durationOf(a));
const dateLabel = (value, options = { day: "numeric", month: "short", year: "numeric" }) => { if (!value) return "Sin fecha"; const date = new Date(value); return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("es-MX", options).format(date); };
const isCompleted = (task) => task?.completed === true || ["completed", "complete", "done", "finished"].includes(String(task?.status || "").toLowerCase());
const isInProgress = (task) => ["in_progress", "in-progress", "doing"].includes(String(task?.status || "").toLowerCase());

async function api(path, token, options = {}) {
  const response = await fetch(`/api/backend${path}`, { ...options, headers: { accept: "application/json", ...(options.body ? { "content-type": "application/json" } : {}), Authorization: `Bearer ${token}`, ...options.headers } });
  const text = await response.text(); let value = null;
  try { value = text ? JSON.parse(text) : null; } catch { value = { message: text }; }
  if (response.status === 401) { localStorage.removeItem(TOKEN_KEY); window.dispatchEvent(new Event("task-manager-auth-expired")); throw new Error("Tu access token expiró. Vuelve a iniciar sesión."); }
  if (!response.ok) throw new Error(value?.message || `La API respondió con ${response.status}.`);
  return value;
}

function mergeTaskSources(criticalPath, plan, analysis) {
  const byId = new Map();
  [...(criticalPath?.tasks || []), ...(plan?.days || []).flatMap((day) => day.blocks || []), ...(analysis?.tasks || [])].forEach((item) => {
    const task = item.task || item; const id = idOf(task); if (!id) return;
    byId.set(id, { ...(byId.get(id) || {}), ...task, ...(item.task ? { ...item.task, ...item } : {}) });
  });
  return sortTasks([...byId.values()]);
}

export default function Home() {
  const storeUser = useMutation(anyApi.users.storeUser);
  const [token, setToken] = useState("");
  const [user, setUser] = useState(null);
  const [connected, setConnected] = useState(false);
  const [data, setData] = useState(EMPTY);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [showToken, setShowToken] = useState(false);

  const saveUser = useCallback(async (accessToken) => {
    const response = await fetch(GOOGLE_USERINFO, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw new Error(response.status === 401 ? "Tu access token expiró. Vuelve a iniciar sesión." : "Google rechazó el access token.");
    const googleUser = await response.json();
    if (!googleUser.sub || !googleUser.email) throw new Error("El token no contiene un usuario de Google válido.");
    const sessionUser = { googleId: googleUser.sub, name: googleUser.name || googleUser.email.split("@")[0], email: googleUser.email, picture: googleUser.picture || "" };
    await storeUser(sessionUser);
    localStorage.setItem(USER_KEY, JSON.stringify(sessionUser)); setUser(sessionUser);
  }, [storeUser]);

  const loadCriticalPath = useCallback(async (accessToken = token) => {
    const path = unwrap(await api("/v1/planner/critical-path", accessToken));
    setData((old) => ({ ...old, criticalPath: path, tasks: mergeTaskSources(path, old.plan, old.analysis) }));
    return path;
  }, [token]);

  useEffect(() => {
    const expire = () => { setToken(""); setUser(null); setConnected(false); setData(EMPTY); setMessage("Tu access token expiró. Vuelve a iniciar sesión."); };
    window.addEventListener("task-manager-auth-expired", expire);
    const savedToken = localStorage.getItem(TOKEN_KEY); const savedUser = localStorage.getItem(USER_KEY);
    if (savedUser) try { const parsedUser = JSON.parse(savedUser); window.setTimeout(() => setUser(parsedUser), 0); } catch { localStorage.removeItem(USER_KEY); }
    if (savedToken) { window.setTimeout(() => { setToken(savedToken); setConnected(true); loadCriticalPath(savedToken).catch((error) => setMessage(error.message)); }, 0); }
    return () => window.removeEventListener("task-manager-auth-expired", expire);
  }, [loadCriticalPath]);

  const run = async (label, request) => { setBusy(label); setMessage(""); try { await request(); setMessage(`${label} correctamente.`); } catch (error) { setMessage(error.message || `No se pudo ${label.toLowerCase()}.`); } finally { setBusy(""); } };
  const analyze = () => run("Análisis actualizado", async () => {
    const analysis = unwrap(await api("/v1/agent/tasks/analyze-batch?force=true", token, { method: "POST" }));
    setData((old) => ({ ...old, analysis, tasks: mergeTaskSources(old.criticalPath, old.plan, analysis) }));
    const path = await loadCriticalPath();
    setData((old) => ({ ...old, criticalPath: path, tasks: mergeTaskSources(path, old.plan, analysis) }));
  });
  const makePlan = () => run("Plan semanal generado", async () => {
    const plan = unwrap(await api("/v1/planner/weekly-plan", token, { method: "POST" }));
    setData((old) => ({ ...old, plan, tasks: mergeTaskSources(old.criticalPath, plan, old.analysis) }));
  });
  const moveTask = (task, status) => run("Estado actualizado", async () => {
    await api(`/v1/tasks/${idOf(task)}`, token, { method: "PATCH", body: JSON.stringify({ status }) });
    setData((old) => ({ ...old, tasks: old.tasks.map((item) => idOf(item) === idOf(task) ? { ...item, status } : item) }));
  });
  const login = async (event) => { event.preventDefault(); const value = token.trim(); if (!value) return setMessage("Pega tu access token para continuar."); await run("Inicio de sesión", async () => { await saveUser(value); localStorage.setItem(TOKEN_KEY, value); setToken(value); setConnected(true); await loadCriticalPath(value); }); };
  const logout = () => { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); setToken(""); setUser(null); setConnected(false); setData(EMPTY); };

  if (!connected) return <main className="auth-shell"><section className="auth-card"><div className="logo-mark">✓</div><p className="kicker">TASK MANAGER AI</p><h1>Ordena tu semana con claridad.</h1><p className="auth-copy">Conecta tu cuenta con el access token de Google para organizar tus tareas.</p><form className="token-form" onSubmit={login}><label htmlFor="access-token">Access token</label><div className="token-input"><input id="access-token" type={showToken ? "text" : "password"} value={token} onChange={(event) => setToken(event.target.value)} placeholder="ya29..." /><button type="button" onClick={() => setShowToken((value) => !value)}>{showToken ? "Ocultar" : "Mostrar"}</button></div><button className="primary-button" disabled={Boolean(busy)}>{busy ? "Conectando…" : "Entrar al workspace"}</button></form>{message && <p className="alert">{message}</p>}</section></main>;

  return <main className="app-shell"><header className="topbar"><div className="brand"><div className="logo-mark small">✓</div><div><strong>Task Manager AI</strong><span>{user?.name || "Workspace"}</span></div></div><div className="top-actions"><span className="api-status"><i /> API conectada · :3000</span><button className="ghost-button" onClick={logout}>Salir</button></div></header><div className="dashboard"><section className="welcome-row"><div><p className="kicker">GESTIÓN DE TAREAS · {dateLabel(new Date())}</p><h1>Tu semana, bajo control.</h1><p className="subtle">Analiza, planifica y mueve tus tareas desde un solo lugar.</p></div><button className="primary-button compact" onClick={() => loadCriticalPath().catch((error) => setMessage(error.message))} disabled={Boolean(busy)}>↻ Actualizar ruta</button></section>{message && <p className="alert inline">{message}</p>}<section className="action-bar"><button className="primary-button compact" onClick={analyze} disabled={Boolean(busy)}>{busy === "Análisis actualizado" ? "Analizando…" : "Analizar tareas"}</button><button className="outline-button" onClick={makePlan} disabled={Boolean(busy)}>{busy === "Plan semanal generado" ? "Generando…" : "Generar plan semanal"}</button>{data.analysis && <span className="success-note">Respuesta de análisis guardada</span>}</section><Kanban tasks={data.tasks} criticalIds={new Set(data.criticalPath?.criticalTaskIds || [])} onMove={moveTask} busy={Boolean(busy)} /><CriticalPath path={data.criticalPath} /><WeeklyPlan plan={data.plan} criticalIds={new Set(data.criticalPath?.criticalTaskIds || [])} /></div></main>;
}

function TaskCard({ task, critical, onMove, busy }) {
  const risk = task.deadlineRisk && task.deadlineRisk !== "on_time";
  return <article draggable onDragStart={(event) => event.dataTransfer.setData("text/task-id", idOf(task))} className={`kanban-card ${critical ? "is-critical" : ""} ${risk ? "is-risk" : ""}`}><div className="kanban-card-top"><span className={`priority ${String(task.priorityIA || task.priority || "medium").toLowerCase()}`}>{task.priorityIA || task.priority || "Sin prioridad"}</span><span className="due-label">{dateLabel(task.dueDate, { day: "numeric", month: "short" })}</span></div><strong>{titleOf(task)}</strong><small>{task.courseName || task.course || "Curso no disponible"}</small><div className="card-facts"><span>{importanceOf(task) || "—"} importancia</span><span>{durationOf(task) ? `${durationOf(task)} min` : "Duración no disponible"}</span></div><div className="ai-facts"><span>priorityIA: {task.priorityIA ?? "—"}</span><span>importanceIA: {task.importanceIA ?? "—"}</span><span>complexityScore: {task.complexityScore ?? "—"}</span><span>aiEstimatedMinutes: {task.aiEstimatedMinutes ?? "—"}</span><span>aiConfidence: {task.aiConfidence ?? "—"}</span><span>analysisStatus: {task.analysisStatus ?? "—"}</span></div>{task.aiReasoning && <p className="ai-reasoning">{task.aiReasoning}</p>}{critical && <span className="critical-mark">★ Ruta crítica</span>}{risk && <span className="risk-mark">En riesgo</span>}<div className="kanban-actions"><button onClick={() => onMove(task, "todo")} disabled={busy || (!isInProgress(task) && !isCompleted(task))}>Pendiente</button><button onClick={() => onMove(task, "in_progress")} disabled={busy || isInProgress(task)}>En progreso</button><button onClick={() => onMove(task, "done")} disabled={busy || isCompleted(task)}>Completada</button></div></article>;
}
function Kanban({ tasks, criticalIds, onMove, busy }) { const columns = [{ key: "pending", status: "todo", label: "Pendiente", items: tasks.filter((task) => !isCompleted(task) && !isInProgress(task)) }, { key: "progress", status: "in_progress", label: "En progreso", items: tasks.filter(isInProgress) }, { key: "completed", status: "done", label: "Completada", items: tasks.filter(isCompleted) }]; return <section className="kanban-section"><div className="kanban-heading"><div><p className="kicker">FLUJO DE TRABAJO</p><h2>Tablero Kanban</h2></div><span>{tasks.length} tareas</span></div><div className="kanban-board">{columns.map((column) => <div className={`kanban-column ${column.key}`} key={column.key} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { const task = tasks.find((item) => idOf(item) === event.dataTransfer.getData("text/task-id")); if (task) onMove(task, column.status); }}><div className="column-title"><strong>{column.label}</strong><span>{column.items.length}</span></div><div className="kanban-cards">{column.items.map((task) => <TaskCard key={idOf(task)} task={task} critical={criticalIds.has(idOf(task)) || task.critical === true} onMove={onMove} busy={busy} />)}{!column.items.length && <div className="column-empty">Suelta aquí una tarea</div>}</div></div>)}</div>{!tasks.length && <Empty text="Las tareas aparecerán cuando la ruta crítica o el plan semanal devuelvan datos." />}</section>; }
function CriticalPath({ path }) { const tasks = sortTasks(path?.tasks || []); return <section className="panel wide-panel"><div className="panel-heading"><div><p className="kicker">DEPENDENCIAS</p><h2>Ruta crítica</h2></div><span className="route-badge">{path?.totalDurationMinutes ? `${path.totalDurationMinutes} min` : "Sin datos"}</span></div><p className="panel-description">Tareas ordenadas por prioridad, importancia, fecha de entrega y duración.</p>{tasks.length ? <div className="critical-table">{tasks.map((task) => <div className={`critical-row ${task.critical ? "critical" : ""}`} key={idOf(task)}><div className="critical-title"><strong>{titleOf(task)}</strong>{task.critical && <span>★ Crítica</span>}</div><span>Normal: {task.priority || "—"}<br />IA: {task.priorityIA || "—"}</span><span>Normal: {task.importance ?? "—"}<br />IA: {task.importanceIA ?? "—"}</span><span>{durationOf(task)} min</span><span>{dateLabel(task.dueDate)}</span><span>Temprano: {task.earliestStart ?? "—"} → {task.earliestFinish ?? "—"}<br />Tardío: {task.latestStart ?? "—"} → {task.latestFinish ?? "—"}</span><span>Holgura: {task.slackMinutes ?? "—"} min<br /><em className={task.deadlineRisk !== "on_time" ? "risk-text" : ""}>{task.deadlineRisk || "—"}</em></span></div>)}</div> : <Empty text="La ruta crítica está vacía o aún no se ha consultado." />}</section>; }
function WeeklyPlan({ plan, criticalIds }) { const blocks = plan?.blocks || []; const grouped = plan?.days?.length ? plan.days : Object.values(blocks.reduce((groups, block) => { (groups[block.date] ||= []).push(block); return groups; }, {})).map((items) => ({ date: items[0]?.date, blocks: items })); const sevenDays = plan && !grouped.length && plan.weekStart ? Array.from({ length: 7 }, (_, index) => { const date = new Date(`${plan.weekStart}T00:00:00`); date.setDate(date.getDate() + index); return { date: date.toISOString().slice(0, 10), blocks: [] }; }) : grouped; return <section className="panel wide-panel"><div className="panel-heading"><div><p className="kicker">ORGANIZACIÓN</p><h2>Plan semanal</h2></div><span className="route-badge">{plan ? `${plan.weekStart || ""} — ${plan.weekEnd || ""}` : "Sin datos"}</span></div>{plan && <div className="plan-summary"><span>{plan.totalPlannedMinutes ?? 0} min planeados</span><span>{plan.unscheduledMinutes ?? 0} min sin programar</span></div>}<div className="week-days">{sevenDays.map((day) => <div className="day-column" key={day.date}><h3>{dateLabel(day.date, { weekday: "long", day: "numeric", month: "short" })}</h3>{(day.blocks || []).map((block, index) => <div className="plan-block" key={`${block.taskId}-${index}`}><strong>{block.task?.title || block.title || block.taskId || "Tarea sin título"}</strong><span>{block.startTime || "—"} — {block.endTime || "—"} · {block.plannedMinutes ?? "—"} min</span><span>Prioridad: {block.task?.priorityIA || block.task?.priority || block.priority || "—"} · Importancia: {block.task?.importanceIA ?? block.task?.importance ?? "—"}</span><small>{criticalIds.has(block.taskId) || block.critical ? "★ Ruta crítica · " : ""}{block.reason || "Sin motivo indicado"}</small></div>)}{!(day.blocks || []).length && <div className="column-empty">Sin tareas programadas</div>}</div>)}</div>{plan?.warnings?.length > 0 && <div className="warnings"><strong>Advertencias</strong>{plan.warnings.map((warning) => <span key={warning}>{warning}</span>)}</div>}{plan?.unscheduledTaskIds?.length > 0 && <div className="warnings"><strong>Tareas no programadas</strong><span>{plan.unscheduledTaskIds.join(", ")}</span></div>}{!plan && <Empty text="Genera el plan semanal para ver los siete días y sus tareas." />}</section>; }
function Empty({ text }) { return <div className="empty">{text}</div>; }
