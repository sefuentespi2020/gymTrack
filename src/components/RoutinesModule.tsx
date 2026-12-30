"use client";

import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import {
  ALL_MUSCLE_GROUPS,
  MUSCLE_GROUPS,
  type MuscleGroup,
} from "@/lib/exercises";
import {
  Plus,
  Trash2,
  Play,
  Pause,
  Square,
  Timer,
  History,
  Check,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Save,
} from "lucide-react";

type Routine = {
  id: string;
  name: string;
  exercises: string[];
};

type LocalSet = {
  tempId: string;
  exercise_name: string;
  set_number: number;
  weight_kg: number;
  reps: number;
};

type LastPerformance = {
  [exerciseName: string]: { weight_kg: number; reps: number }[];
};

type WorkoutStatus = "idle" | "running" | "paused";

const DRAFT_STORAGE_KEY = "gymtracker_active_draft_v1";
const MUSCLES_STORAGE_PREFIX = "gymtracker_muscles_v1_";

export default function RoutinesModule() {
  const [userId, setUserId] = useState<string | null>(null);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [newRoutineName, setNewRoutineName] = useState("");
  const [activeRoutine, setActiveRoutine] = useState<Routine | null>(null);
  const [lastPerf, setLastPerf] = useState<LastPerformance>({});

  const [workoutStatus, setWorkoutStatus] = useState<WorkoutStatus>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionSets, setSessionSets] = useState<LocalSet[]>([]);

  const [draftWeight, setDraftWeight] = useState<{ [ex: string]: string }>({});
  const [draftReps, setDraftReps] = useState<{ [ex: string]: string }>({});

  const [restSeconds, setRestSeconds] = useState<number>(90);
  const [restLeft, setRestLeft] = useState<number>(0);
  const [restRunning, setRestRunning] = useState(false);
  const restRef = useRef<NodeJS.Timeout | null>(null);

  const [muscleDropdownOpen, setMuscleDropdownOpen] = useState(false);
  const [selectedMuscles, setSelectedMuscles] = useState<MuscleGroup[]>([]);
  const [selectedExercise, setSelectedExercise] = useState("");
  const [customExercise, setCustomExercise] = useState("");

  useEffect(() => {
    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      setUserId(session.user.id);
      await fetchRoutines(session.user.id);
      setLoading(false);
    };
    init();
  }, []);

  useEffect(() => {
    if (workoutStatus !== "running") return;
    const id = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [workoutStatus]);

  useEffect(() => {
    if (!activeRoutine || workoutStatus === "idle") return;
    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        routineId: activeRoutine.id,
        elapsedSeconds,
        sessionSets,
      })
    );
  }, [activeRoutine, workoutStatus, elapsedSeconds, sessionSets]);

  // Guardar grupos musculares preseleccionados por rutina
  useEffect(() => {
    if (!activeRoutine) return;
    localStorage.setItem(
      `${MUSCLES_STORAGE_PREFIX}${activeRoutine.id}`,
      JSON.stringify(selectedMuscles)
    );
  }, [activeRoutine, selectedMuscles]);

  useEffect(() => {
    if (restRunning && restLeft > 0) {
      restRef.current = setTimeout(() => {
        setRestLeft((prev) => prev - 1);
      }, 1000);
    } else if (restLeft === 0 && restRunning) {
      setRestRunning(false);
    }
    return () => {
      if (restRef.current) clearTimeout(restRef.current);
    };
  }, [restRunning, restLeft]);

  const formatTime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const fetchRoutines = async (uid: string) => {
    const { data, error: err } = await supabase
      .from("routines")
      .select("id, name, exercises")
      .eq("user_id", uid)
      .order("created_at", { ascending: false });

    if (err) {
      setError(`Error cargando rutinas: ${err.message}`);
      return;
    }
    setRoutines(
      (data || []).map((r) => ({
        id: r.id,
        name: r.name,
        exercises: Array.isArray(r.exercises) ? r.exercises : [],
      }))
    );
  };

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoutineName.trim() || !userId) return;
    setError(null);

    const { data, error: err } = await supabase
      .from("routines")
      .insert([{ user_id: userId, name: newRoutineName.trim(), exercises: [] }])
      .select()
      .single();

    if (err) {
      setError(`Error creando rutina: ${err.message}`);
      return;
    }
    setRoutines([
      { id: data.id, name: data.name, exercises: data.exercises || [] },
      ...routines,
    ]);
    setNewRoutineName("");
  };

  const handleDeleteRoutine = async (routineId: string) => {
    const { error: err } = await supabase
      .from("routines")
      .delete()
      .eq("id", routineId);
    if (err) {
      setError(`Error eliminando rutina: ${err.message}`);
      return;
    }
    localStorage.removeItem(`${MUSCLES_STORAGE_PREFIX}${routineId}`);
    setRoutines(routines.filter((r) => r.id !== routineId));
  };

  const openRoutine = async (routine: Routine) => {
    setError(null);
    setSuccessMsg(null);
    setLastPerf({});
    setWorkoutStatus("idle");
    setElapsedSeconds(0);
    setSessionSets([]);
    setSelectedExercise("");

    // Cargar grupos musculares guardados ANTES de setActiveRoutine para evitar sobrescribirlos
    let restoredMuscles: MuscleGroup[] = [];
    try {
      const savedMuscles = localStorage.getItem(
        `${MUSCLES_STORAGE_PREFIX}${routine.id}`
      );
      if (savedMuscles) {
        const parsed = JSON.parse(savedMuscles);
        if (Array.isArray(parsed)) {
          restoredMuscles = parsed.filter((g): g is MuscleGroup =>
            ALL_MUSCLE_GROUPS.includes(g)
          );
        }
      }
    } catch {
      restoredMuscles = [];
    }

    setSelectedMuscles(restoredMuscles);
    setActiveRoutine(routine);

    const rawDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (rawDraft) {
      try {
        const draft = JSON.parse(rawDraft);
        if (draft.routineId === routine.id && Array.isArray(draft.sessionSets)) {
          setElapsedSeconds(draft.elapsedSeconds || 0);
          setSessionSets(draft.sessionSets);
          setWorkoutStatus("paused");
        }
      } catch {
        // Ignorar borrador corrupto
      }
    }

    if (!userId) return;

    const { data: logs, error: logsErr } = await supabase
      .from("workout_logs")
      .select("id, created_at")
      .eq("user_id", userId)
      .eq("routine_id", routine.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (logsErr) {
      setError(`Error cargando historial de sesiones: ${logsErr.message}`);
      return;
    }

    if (logs && logs.length > 0) {
      const logIds = logs.map((l) => l.id);
      const { data: sets, error: setsErr } = await supabase
        .from("workout_sets")
        .select("workout_log_id, exercise_name, weight_kg, reps, set_number")
        .in("workout_log_id", logIds)
        .order("set_number", { ascending: true });

      if (setsErr) {
        setError(`Error cargando series anteriores: ${setsErr.message}`);
        return;
      }

      if (sets && sets.length > 0) {
        const grouped: LastPerformance = {};
        const pickedLogByExercise: { [ex: string]: string } = {};

        for (const log of logs) {
          const logSets = sets.filter((s) => s.workout_log_id === log.id);
          for (const s of logSets) {
            if (!pickedLogByExercise[s.exercise_name]) {
              pickedLogByExercise[s.exercise_name] = log.id;
              grouped[s.exercise_name] = [];
            }
            if (pickedLogByExercise[s.exercise_name] === log.id) {
              grouped[s.exercise_name].push({
                weight_kg: Number(s.weight_kg),
                reps: Number(s.reps),
              });
            }
          }
        }
        setLastPerf(grouped);
      }
    }
  };

  const toggleMuscleGroup = (group: MuscleGroup) => {
    setSelectedMuscles((prev) =>
      prev.includes(group)
        ? prev.filter((g) => g !== group)
        : [...prev, group]
    );
    setSelectedExercise("");
  };

  const filteredExercises = selectedMuscles.flatMap((group) =>
    MUSCLE_GROUPS[group].map((ex) => ({ group, name: ex }))
  );

  const handleAddExercise = async (nameToAdd: string) => {
    const trimmed = nameToAdd.trim();
    if (!trimmed || !activeRoutine) return;
    if (activeRoutine.exercises.includes(trimmed)) {
      setError("Ese ejercicio ya está en esta rutina.");
      return;
    }
    setError(null);

    const updatedExercises = [...activeRoutine.exercises, trimmed];
    const { error: err } = await supabase
      .from("routines")
      .update({ exercises: updatedExercises })
      .eq("id", activeRoutine.id);

    if (err) {
      setError(`Error agregando ejercicio: ${err.message}`);
      return;
    }

    const updated = { ...activeRoutine, exercises: updatedExercises };
    setActiveRoutine(updated);
    setRoutines(routines.map((r) => (r.id === updated.id ? updated : r)));
    setSelectedExercise("");
    setCustomExercise("");
  };

  const handleRemoveExercise = async (exerciseName: string) => {
    if (!activeRoutine) return;
    const updatedExercises = activeRoutine.exercises.filter(
      (e) => e !== exerciseName
    );
    const { error: err } = await supabase
      .from("routines")
      .update({ exercises: updatedExercises })
      .eq("id", activeRoutine.id);

    if (err) {
      setError(`Error eliminando ejercicio: ${err.message}`);
      return;
    }

    const updated = { ...activeRoutine, exercises: updatedExercises };
    setActiveRoutine(updated);
    setRoutines(routines.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleAddLocalSet = (exerciseName: string) => {
    if (workoutStatus === "idle") {
      setError("Presiona 'Iniciar entreno' antes de registrar series.");
      return;
    }
    const w = parseFloat(draftWeight[exerciseName] || "");
    const r = parseInt(draftReps[exerciseName] || "", 10);
    if (isNaN(w) || isNaN(r) || w < 0 || r <= 0) {
      setError("Ingresa un peso (kg) y repeticiones válidas.");
      return;
    }
    setError(null);

    const nextSetNum =
      sessionSets.filter((s) => s.exercise_name === exerciseName).length + 1;

    setSessionSets((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-${Math.random()}`,
        exercise_name: exerciseName,
        set_number: nextSetNum,
        weight_kg: w,
        reps: r,
      },
    ]);
  };

  const handleDeleteLocalSet = (tempId: string) => {
    setSessionSets((prev) => prev.filter((s) => s.tempId !== tempId));
  };

  const handleFinishWorkout = async () => {
    if (!userId || !activeRoutine) return;
    if (sessionSets.length === 0) {
      setError("No hay series registradas para guardar.");
      return;
    }

    setSaving(true);
    setError(null);

    const { data: logData, error: logErr } = await supabase
      .from("workout_logs")
      .insert([
        {
          user_id: userId,
          routine_id: activeRoutine.id,
          routine_name: activeRoutine.name,
        },
      ])
      .select("id")
      .single();

    if (logErr) {
      setError(`Error creando el registro de entreno: ${logErr.message}`);
      setSaving(false);
      return;
    }

    const setsPayload = sessionSets.map((s) => ({
      user_id: userId,
      workout_log_id: logData.id,
      exercise_name: s.exercise_name,
      set_number: s.set_number,
      weight_kg: s.weight_kg,
      reps: s.reps,
    }));

    const { error: setsErr } = await supabase
      .from("workout_sets")
      .insert(setsPayload);

    if (setsErr) {
      setError(`Error guardando las series: ${setsErr.message}`);
      setSaving(false);
      return;
    }

    localStorage.removeItem(DRAFT_STORAGE_KEY);
    setWorkoutStatus("idle");
    setRestRunning(false);
    setRestLeft(0);
    setSaving(false);
    setSuccessMsg(
      `Entreno guardado (${sessionSets.length} series en ${formatTime(
        elapsedSeconds
      )}).`
    );
    setSessionSets([]);
    setElapsedSeconds(0);

    const updatedLast: LastPerformance = { ...lastPerf };
    const groupedNew: LastPerformance = {};
    for (const s of setsPayload) {
      if (!groupedNew[s.exercise_name]) groupedNew[s.exercise_name] = [];
      groupedNew[s.exercise_name].push({
        weight_kg: s.weight_kg,
        reps: s.reps,
      });
    }
    setLastPerf({ ...updatedLast, ...groupedNew });
  };

  if (loading) {
    return (
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-sm text-neutral-400">
        Cargando rutinas...
      </div>
    );
  }

  if (activeRoutine) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => {
              setActiveRoutine(null);
              setRestRunning(false);
            }}
            className="flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-100 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver a rutinas
          </button>
          <span
            className={`text-xs font-medium ${
              workoutStatus === "running"
                ? "text-emerald-400"
                : workoutStatus === "paused"
                ? "text-amber-400"
                : "text-neutral-400"
            }`}
          >
            {workoutStatus === "running"
              ? "Entrenando"
              : workoutStatus === "paused"
              ? "Pausado (borrador local)"
              : "Listo para iniciar"}
          </span>
        </div>

        <h2 className="text-xl font-bold">{activeRoutine.name}</h2>

        {error && (
          <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">
            {error}
          </p>
        )}
        {successMsg && (
          <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3">
            {successMsg}
          </p>
        )}

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-neutral-400">Duración de sesión</p>
            <p className="text-2xl font-mono font-bold">
              {formatTime(elapsedSeconds)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {workoutStatus === "idle" && (
              <button
                onClick={() => {
                  setSuccessMsg(null);
                  setError(null);
                  setWorkoutStatus("running");
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-sm font-semibold transition"
              >
                <Play className="w-4 h-4" />
                Iniciar entreno
              </button>
            )}

            {workoutStatus === "running" && (
              <button
                onClick={() => setWorkoutStatus("paused")}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-sm font-medium transition"
              >
                <Pause className="w-4 h-4" />
                Pausar
              </button>
            )}

            {workoutStatus === "paused" && (
              <button
                onClick={() => setWorkoutStatus("running")}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-sm font-semibold transition"
              >
                <Play className="w-4 h-4" />
                Reanudar
              </button>
            )}

            {workoutStatus !== "idle" && (
              <button
                onClick={handleFinishWorkout}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-50 text-neutral-950 text-sm font-semibold transition"
              >
                <Save className="w-4 h-4" />
                {saving ? "Guardando..." : "Terminar entreno"}
              </button>
            )}
          </div>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-emerald-400" />
            <span className="text-xs text-neutral-400">Descanso:</span>
            <span className="text-sm font-mono font-bold">
              {restRunning ? formatTime(restLeft) : formatTime(restSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (restRunning) {
                  setRestLeft((prev) => Math.max(0, prev - 30));
                } else {
                  setRestSeconds((prev) => Math.max(30, prev - 30));
                }
              }}
              disabled={!restRunning && restSeconds <= 30}
              className="px-2.5 py-1 rounded-lg text-xs border bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600 disabled:opacity-40"
              title="Restar 30 segundos"
            >
              -30s
            </button>
            <button
              type="button"
              onClick={() => {
                if (restRunning) {
                  setRestLeft((prev) => Math.min(300, prev + 30));
                } else {
                  setRestSeconds((prev) => Math.min(300, prev + 30));
                }
              }}
              disabled={restRunning ? restLeft >= 300 : restSeconds >= 300}
              className="px-2.5 py-1 rounded-lg text-xs border bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600 disabled:opacity-40"
              title="Sumar 30 segundos"
            >
              +30s
            </button>
            {restRunning ? (
              <button
                type="button"
                onClick={() => {
                  setRestRunning(false);
                  setRestLeft(0);
                }}
                className="p-1.5 rounded-lg bg-red-500/10 text-red-400"
                title="Detener"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setRestLeft(restSeconds);
                  setRestRunning(true);
                }}
                className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400"
                title="Iniciar descanso"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
          <p className="text-xs font-medium text-neutral-300">
            Agregar ejercicio a la rutina
          </p>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMuscleDropdownOpen((v) => !v)}
              className="w-full flex items-center justify-between rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2.5 text-sm text-left hover:border-neutral-600 transition"
            >
              <span className="truncate text-neutral-200">
                {selectedMuscles.length === 0
                  ? "Selecciona grupos musculares..."
                  : selectedMuscles.join(", ")}
              </span>
              <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0 ml-2" />
            </button>

            {muscleDropdownOpen && (
              <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5 bg-neutral-950 border border-neutral-800 rounded-xl p-2.5">
                {ALL_MUSCLE_GROUPS.map((group) => {
                  const checked = selectedMuscles.includes(group);
                  return (
                    <label
                      key={group}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer border transition ${
                        checked
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "border-transparent hover:bg-neutral-900 text-neutral-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMuscleGroup(group)}
                        className="accent-emerald-500"
                      />
                      {group}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {selectedMuscles.length > 0 && (
            <div className="flex gap-2">
              <select
                value={selectedExercise}
                onChange={(e) => setSelectedExercise(e.target.value)}
                className="flex-1 rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
              >
                <option value="">Selecciona un ejercicio...</option>
                {filteredExercises.map(({ group, name }) => (
                  <option key={`${group}-${name}`} value={name}>
                    [{group}] {name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleAddExercise(selectedExercise)}
                disabled={!selectedExercise}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-neutral-950 text-sm font-semibold flex items-center gap-1 transition"
              >
                <Plus className="w-4 h-4" />
                Agregar
              </button>
            </div>
          )}

          <div className="flex gap-2 pt-1 border-t border-neutral-800/80">
            <input
              type="text"
              placeholder="¿No está en la lista? Escríbelo aquí..."
              value={customExercise}
              onChange={(e) => setCustomExercise(e.target.value)}
              className="flex-1 rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => handleAddExercise(customExercise)}
              disabled={!customExercise.trim()}
              className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-xs font-medium transition"
            >
              Añadir
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {activeRoutine.exercises.map((exercise) => {
            const exSets = sessionSets.filter(
              (s) => s.exercise_name === exercise
            );
            const exLastSets = lastPerf[exercise] || [];

            return (
              <div
                key={exercise}
                className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-base">{exercise}</h3>
                    {exLastSets.length > 0 && (
                      <p className="flex items-center gap-1 text-[11px] text-neutral-400 mt-0.5">
                        <History className="w-3.5 h-3.5" />
                        Última:{" "}
                        {exLastSets
                          .map((s) => `${s.weight_kg}kg×${s.reps}`)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => handleRemoveExercise(exercise)}
                    className="p-1.5 text-neutral-500 hover:text-red-400 transition"
                    title="Quitar ejercicio de la rutina"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {exSets.length > 0 && (
                  <div className="space-y-1.5">
                    {exSets.map((s, idx) => (
                      <div
                        key={s.tempId}
                        className="flex items-center justify-between bg-neutral-950 border border-neutral-800/80 rounded-lg px-3 py-1.5 text-xs"
                      >
                        <span className="text-neutral-400">
                          Serie {idx + 1}
                        </span>
                        <span className="font-mono font-medium text-emerald-400">
                          {s.weight_kg} kg × {s.reps} reps
                        </span>
                        <div className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <button
                            onClick={() => handleDeleteLocalSet(s.tempId)}
                            className="text-neutral-500 hover:text-red-400"
                            title="Borrar serie"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="0.5"
                    placeholder="kg"
                    value={draftWeight[exercise] || ""}
                    onChange={(e) =>
                      setDraftWeight({
                        ...draftWeight,
                        [exercise]: e.target.value,
                      })
                    }
                    className="w-24 rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    type="number"
                    placeholder="reps"
                    value={draftReps[exercise] || ""}
                    onChange={(e) =>
                      setDraftReps({ ...draftReps, [exercise]: e.target.value })
                    }
                    className="w-24 rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    onClick={() => handleAddLocalSet(exercise)}
                    disabled={workoutStatus === "idle"}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-neutral-950 font-semibold py-2 rounded-lg text-sm transition"
                  >
                    Añadir serie
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">
          {error}
        </p>
      )}

      <form onSubmit={handleCreateRoutine} className="flex gap-2">
        <input
          type="text"
          placeholder="Nombre de la rutina (ej: Push A, Pierna)"
          value={newRoutineName}
          onChange={(e) => setNewRoutineName(e.target.value)}
          className="flex-1 rounded-xl bg-neutral-900 border border-neutral-800 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-sm flex items-center gap-1.5 transition"
        >
          <Plus className="w-4 h-4" />
          Crear
        </button>
      </form>

      {routines.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-center text-sm text-neutral-400">
          Todavía no tienes rutinas. Crea la primera arriba.
        </div>
      ) : (
        <div className="space-y-2.5">
          {routines.map((routine) => (
            <div
              key={routine.id}
              className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between hover:border-neutral-700 transition"
            >
              <button
                onClick={() => openRoutine(routine)}
                className="flex-1 text-left flex items-center justify-between pr-3"
              >
                <div>
                  <h3 className="font-semibold text-sm">{routine.name}</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {routine.exercises.length} ejercicios
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-500" />
              </button>
              <button
                onClick={() => handleDeleteRoutine(routine.id)}
                className="p-2 text-neutral-500 hover:text-red-400 transition"
                title="Eliminar rutina"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}