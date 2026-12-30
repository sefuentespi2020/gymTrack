"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  MUSCLE_GROUPS,
  ALL_MUSCLE_GROUPS,
  type MuscleGroup,
} from "@/lib/exercises";
import {
  Dumbbell,
  Plus,
  Trash2,
  ChevronLeft,
  Timer,
  Play,
  Pause,
  RotateCcw,
  History,
  Check,
  ChevronDown,
  Square,
} from "lucide-react";

type Routine = {
  id: string;
  name: string;
  exercises: string[];
  muscle_groups: MuscleGroup[];
};

type SetEntry = {
  id: string;
  exercise_name: string;
  weight: number;
  reps: number;
  set_number: number;
  completed_at: string;
};

type WorkoutHistoryItem = {
  id: string;
  created_at: string;
  sets: SetEntry[];
};

const MIN_REST_SEC = 30;
const MAX_REST_SEC = 300; // 5 minutos
const REST_STEP_SEC = 30;

export default function RoutinesModule() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Lista de rutinas
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [newRoutineName, setNewRoutineName] = useState("");

  // Rutina activa / sesión
  const [activeRoutine, setActiveRoutine] = useState<Routine | null>(null);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [sessionExercises, setSessionExercises] = useState<string[]>([]);
  const [sessionSets, setSessionSets] = useState<SetEntry[]>([]);
  const [lastSetsByExercise, setLastSetsByExercise] = useState<
    Record<string, SetEntry[]>
  >({});

  // Inputs por ejercicio (peso y reps independientes)
  const [draftInputs, setDraftInputs] = useState<
    Record<string, { weight: string; reps: string }>
  >({});

  // Grupos musculares y selector de nuevo ejercicio
  const [selectedMuscles, setSelectedMuscles] = useState<MuscleGroup[]>([]);
  const [showMuscleDropdown, setShowMuscleDropdown] = useState(false);
  const [selectedExercise, setSelectedExercise] = useState("");
  const [customExercise, setCustomExercise] = useState("");

  // Historial de la rutina
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<WorkoutHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Cronómetro general de la rutina
  const [routineStarted, setRoutineStarted] = useState(false);
  const [routineRunning, setRoutineRunning] = useState(false);
  const [routineElapsed, setRoutineElapsed] = useState(0);
  const routineTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Temporizador manual de descanso
  const [restDuration, setRestDuration] = useState(90);
  const [restLeft, setRestLeft] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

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
    if (!routineRunning) {
      if (routineTimerRef.current) clearInterval(routineTimerRef.current);
      return;
    }
    routineTimerRef.current = setInterval(() => {
      setRoutineElapsed((prev) => prev + 1);
    }, 1000);
    return () => {
      if (routineTimerRef.current) clearInterval(routineTimerRef.current);
    };
  }, [routineRunning]);

  const playRestEndSound = () => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state !== "running") return;

    try {
      const start = ctx.currentTime + 0.05;
      // Dos pitidos claros y audibles
      [0, 0.3].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, start + offset);
        gain.gain.setValueAtTime(0.8, start + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start + offset);
        osc.stop(start + offset + 0.25);
      });
    } catch {
      // Ignorar si el navegador bloquea el audio
    }
  };

  useEffect(() => {
    if (!timerRunning) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = setInterval(() => {
      setRestLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          if (timerRef.current) clearInterval(timerRef.current);
          playRestEndSound();
          if (typeof navigator !== "undefined" && navigator.vibrate) {
            navigator.vibrate([200, 100, 200]);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerRunning]);

  const adjustRestDuration = (delta: number) => {
    setRestDuration((prev) => {
      const next = Math.min(MAX_REST_SEC, Math.max(MIN_REST_SEC, prev + delta));
      if (!timerRunning) setRestLeft(0);
      return next;
    });
  };

  const startTimer = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume();
        }
        // Truco obligatorio para iOS Safari: emitir 1 muestra silenciosa en el gesto del usuario
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      }
    } catch {
      // Ignorar
    }

    setRestLeft((prev) => (prev > 0 ? prev : restDuration));
    setTimerRunning(true);
  };

  const pauseTimer = () => {
    setTimerRunning(false);
  };

  const resetTimer = () => {
    setTimerRunning(false);
    setRestLeft(0);
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const getExerciseGroup = (exerciseName: string): MuscleGroup | null => {
    for (const group of ALL_MUSCLE_GROUPS) {
      if ((MUSCLE_GROUPS[group] as readonly string[]).includes(exerciseName)) {
        return group;
      }
    }
    return null;
  };

  const fetchRoutines = async (uid: string) => {
    const { data, error: err } = await supabase
      .from("routines")
      .select("id, name, exercises, muscle_groups")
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
        muscle_groups: Array.isArray(r.muscle_groups)
          ? r.muscle_groups.filter((g: string): g is MuscleGroup =>
              ALL_MUSCLE_GROUPS.includes(g as MuscleGroup)
            )
          : [],
      }))
    );
  };

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newRoutineName.trim()) return;
    setError(null);

    const { data, error: err } = await supabase
      .from("routines")
      .insert([
        {
          user_id: userId,
          name: newRoutineName.trim(),
          exercises: [],
          muscle_groups: [],
        },
      ])
      .select()
      .single();

    if (err) {
      setError(`Error creando rutina: ${err.message}`);
      return;
    }

    setRoutines([
      {
        id: data.id,
        name: data.name,
        exercises: data.exercises || [],
        muscle_groups: Array.isArray(data.muscle_groups)
          ? data.muscle_groups
          : [],
      },
      ...routines,
    ]);
    setNewRoutineName("");
  };

  const handleDeleteRoutine = async (routineId: string) => {
    setError(null);
    const { error: err } = await supabase
      .from("routines")
      .delete()
      .eq("id", routineId);

    if (err) {
      setError(`Error eliminando rutina: ${err.message}`);
      return;
    }
    setRoutines((prev) => prev.filter((r) => r.id !== routineId));
  };

  const openRoutine = async (routine: Routine) => {
    setError(null);
    setSelectedMuscles(routine.muscle_groups || []);
    setShowMuscleDropdown(false);
    setShowHistory(false);
    setSelectedExercise("");
    setCustomExercise("");
    setSessionExercises(routine.exercises || []);
    setDraftInputs({});
    setSessionSets([]);
    setLastSetsByExercise({});
    setActiveLogId(null);
    setRoutineStarted(false);
    setRoutineRunning(false);
    setRoutineElapsed(0);
    setActiveRoutine(routine);

    if (!userId) return;

    const { data: prevLogs } = await supabase
      .from("workout_logs")
      .select(
        "id, created_at, workout_sets(id, exercise_name, weight, reps, set_number, completed_at)"
      )
      .eq("user_id", userId)
      .eq("routine_id", routine.id)
      .order("created_at", { ascending: false })
      .limit(5);

    const grouped: Record<string, SetEntry[]> = {};
    for (const log of prevLogs || []) {
      const sets = Array.isArray(log.workout_sets) ? log.workout_sets : [];
      for (const s of sets) {
        if (!grouped[s.exercise_name]) {
          grouped[s.exercise_name] = sets
            .filter((x) => x.exercise_name === s.exercise_name)
            .sort((a, b) => a.set_number - b.set_number);
        }
      }
    }
    setLastSetsByExercise(grouped);
  };

  const startRoutine = async () => {
    if (!userId || !activeRoutine) return;
    setError(null);

    if (!activeLogId) {
      const { data, error: err } = await supabase
        .from("workout_logs")
        .insert([
          {
            user_id: userId,
            routine_id: activeRoutine.id,
            routine_name: activeRoutine.name,
          },
        ])
        .select()
        .single();

      if (err) {
        setError(`Error iniciando rutina: ${err.message}`);
        return;
      }
      setActiveLogId(data.id);
    }

    setRoutineStarted(true);
    setRoutineRunning(true);
  };

  const pauseRoutine = () => {
    setRoutineRunning(false);
  };

  const finishRoutine = async () => {
    setRoutineRunning(false);
    resetTimer();

    if (activeLogId) {
      await supabase
        .from("workout_logs")
        .update({ duration_seconds: routineElapsed })
        .eq("id", activeLogId);
    }

    setRoutineStarted(false);
    setRoutineElapsed(0);
    setActiveLogId(null);
    setActiveRoutine(null);
    setSessionExercises([]);
    setSessionSets([]);
    setLastSetsByExercise({});
  };

  const toggleMuscleGroup = async (group: MuscleGroup) => {
    const next = selectedMuscles.includes(group)
      ? selectedMuscles.filter((g) => g !== group)
      : [...selectedMuscles, group];

    setSelectedMuscles(next);
    setSelectedExercise("");

    if (!activeRoutine) return;

    const { error: err } = await supabase
      .from("routines")
      .update({ muscle_groups: next })
      .eq("id", activeRoutine.id);

    if (err) {
      setError(`Error guardando grupos musculares: ${err.message}`);
      return;
    }

    const updated = { ...activeRoutine, muscle_groups: next };
    setActiveRoutine(updated);
    setRoutines((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r))
    );
  };

  const availableExercises = Array.from(
    new Set([
      ...(activeRoutine?.exercises || []),
      ...selectedMuscles.flatMap((g) => MUSCLE_GROUPS[g] || []),
    ])
  );

  const handleAddExerciseToSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoutine) return;

    const exerciseName = customExercise.trim() || selectedExercise;
    if (!exerciseName) {
      setError("Selecciona o escribe un ejercicio para agregar.");
      return;
    }

    setError(null);

    if (!sessionExercises.includes(exerciseName)) {
      const nextSession = [...sessionExercises, exerciseName];
      setSessionExercises(nextSession);

      if (!activeRoutine.exercises.includes(exerciseName)) {
        const nextRoutineEx = [...activeRoutine.exercises, exerciseName];
        const { error: err } = await supabase
          .from("routines")
          .update({ exercises: nextRoutineEx })
          .eq("id", activeRoutine.id);

        if (!err) {
          const updated = { ...activeRoutine, exercises: nextRoutineEx };
          setActiveRoutine(updated);
          setRoutines((prev) =>
            prev.map((rt) => (rt.id === updated.id ? updated : rt))
          );
        }
      }
    }

    setSelectedExercise("");
    setCustomExercise("");
  };

  const handleAddSetForExercise = async (exerciseName: string) => {
    if (!activeRoutine || !userId) return;

    if (!activeLogId) {
      setError("Pulsa Iniciar en el cronómetro antes de registrar series.");
      return;
    }

    const draft = draftInputs[exerciseName] || { weight: "", reps: "" };
    const w = Number(draft.weight);
    const r = Number(draft.reps);

    if (!Number.isFinite(w) || !Number.isFinite(r) || r <= 0) {
      setError(`Ingresa peso y repeticiones válidas para "${exerciseName}".`);
      return;
    }

    setError(null);

    const existingForExercise = sessionSets.filter(
      (s) => s.exercise_name === exerciseName
    );
    const nextSetNumber = existingForExercise.length + 1;

    const { data, error: err } = await supabase
      .from("workout_sets")
      .insert([
        {
          user_id: userId,
          workout_log_id: activeLogId,
          exercise_name: exerciseName,
          set_number: nextSetNumber,
          weight: w,
          reps: r,
        },
      ])
      .select()
      .single();

    if (err) {
      setError(`Error guardando serie: ${err.message}`);
      return;
    }

    setSessionSets((prev) => [
      ...prev,
      {
        id: data.id,
        exercise_name: data.exercise_name,
        weight: Number(data.weight),
        reps: Number(data.reps),
        set_number: Number(data.set_number),
        completed_at: data.completed_at,
      },
    ]);

    setDraftInputs((prev) => ({
      ...prev,
      [exerciseName]: { weight: draft.weight, reps: "" },
    }));
  };

  const handleDeleteSet = async (setId: string) => {
    const { error: err } = await supabase
      .from("workout_sets")
      .delete()
      .eq("id", setId);
    if (err) {
      setError(`Error eliminando serie: ${err.message}`);
      return;
    }
    setSessionSets((prev) => prev.filter((s) => s.id !== setId));
  };

  const handleRemoveExerciseFromSession = async (exerciseName: string) => {
    if (!activeRoutine) return;
    const nextSession = sessionExercises.filter((ex) => ex !== exerciseName);
    setSessionExercises(nextSession);

    const { error: err } = await supabase
      .from("routines")
      .update({ exercises: nextSession })
      .eq("id", activeRoutine.id);

    if (!err) {
      const updated = { ...activeRoutine, exercises: nextSession };
      setActiveRoutine(updated);
      setRoutines((prev) =>
        prev.map((rt) => (rt.id === updated.id ? updated : rt))
      );
    }
  };

  const loadHistory = async () => {
    if (!activeRoutine || !userId) return;
    setShowHistory((v) => !v);
    if (showHistory) return;

    setLoadingHistory(true);
    setError(null);

    const { data: logs, error: err } = await supabase
      .from("workout_logs")
      .select(
        "id, created_at, workout_sets(id, exercise_name, weight, reps, set_number, completed_at)"
      )
      .eq("user_id", userId)
      .eq("routine_id", activeRoutine.id)
      .order("created_at", { ascending: false })
      .limit(10);

    setLoadingHistory(false);

    if (err) {
      setError(`Error cargando historial: ${err.message}`);
      return;
    }

    const parsed: WorkoutHistoryItem[] = (logs || [])
      .map((l) => ({
        id: l.id,
        created_at: l.created_at,
        sets: Array.isArray(l.workout_sets) ? l.workout_sets : [],
      }))
      .filter((l) => l.sets.length > 0);

    setHistory(parsed);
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
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              resetTimer();
              setRoutineRunning(false);
              setActiveRoutine(null);
              setActiveLogId(null);
            }}
            className="flex items-center gap-1.5 text-xs text-neutral-300 hover:text-white transition"
          >
            <ChevronLeft className="w-4 h-4" />
            Volver a rutinas
          </button>

          <button
            type="button"
            onClick={loadHistory}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-600 text-xs transition"
          >
            <History className="w-3.5 h-3.5 text-emerald-400" />
            {showHistory ? "Ocultar historial" : "Ver historial"}
          </button>
        </div>

        <h2 className="text-lg font-bold flex items-center gap-2">
          <Dumbbell className="w-5 h-5 text-emerald-400" />
          {activeRoutine.name}
        </h2>

        {error && (
          <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">
            {error}
          </p>
        )}

        {/* Cronómetro general y control de la rutina */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-neutral-400 uppercase tracking-wider">
              Tiempo de rutina
            </p>
            <p className="font-mono text-2xl font-bold text-emerald-400">
              {formatTime(routineElapsed)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!routineRunning ? (
              <button
                type="button"
                onClick={startRoutine}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-semibold transition"
              >
                <Play className="w-3.5 h-3.5" />
                {routineStarted ? "Reanudar" : "Iniciar"}
              </button>
            ) : (
              <button
                type="button"
                onClick={pauseRoutine}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-semibold transition"
              >
                <Pause className="w-3.5 h-3.5" />
                Pausar
              </button>
            )}

            {routineStarted && (
              <button
                type="button"
                onClick={finishRoutine}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-500/15 border border-red-500/40 hover:bg-red-500/25 text-red-300 text-xs font-semibold transition"
              >
                <Square className="w-3.5 h-3.5" />
                Terminar
              </button>
            )}
          </div>
        </div>

        {/* Temporizador manual de descanso (+/- 30s) */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Timer className="w-4 h-4 text-emerald-400" />
              Temporizador de descanso
            </span>
            <span className="font-mono text-lg font-bold text-emerald-400">
              {timerRunning || restLeft > 0
                ? formatTime(restLeft)
                : formatTime(restDuration)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => adjustRestDuration(-REST_STEP_SEC)}
              disabled={restDuration <= MIN_REST_SEC}
              className="flex-1 py-1.5 rounded-lg text-xs font-semibold border border-neutral-800 bg-neutral-950 hover:border-neutral-600 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              -30s
            </button>
            <span className="font-mono text-sm font-semibold text-neutral-200 px-3">
              {formatTime(restDuration)}
            </span>
            <button
              type="button"
              onClick={() => adjustRestDuration(REST_STEP_SEC)}
              disabled={restDuration >= MAX_REST_SEC}
              className="flex-1 py-1.5 rounded-lg text-xs font-semibold border border-neutral-800 bg-neutral-950 hover:border-neutral-600 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              +30s
            </button>
          </div>

          <div className="flex gap-2">
            {!timerRunning ? (
              <button
                type="button"
                onClick={startTimer}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-semibold transition"
              >
                <Play className="w-3.5 h-3.5" />
                {restLeft > 0 ? "Reanudar" : "Iniciar descanso"}
              </button>
            ) : (
              <button
                type="button"
                onClick={pauseTimer}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-semibold transition"
              >
                <Pause className="w-3.5 h-3.5" />
                Pausar
              </button>
            )}
            <button
              type="button"
              onClick={resetTimer}
              className="px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-600 text-xs text-neutral-300 transition"
              title="Reiniciar"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Selector desplegable de grupos musculares */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2">
          <button
            type="button"
            onClick={() => setShowMuscleDropdown((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold"
          >
            <span>
              Grupos musculares ({selectedMuscles.length} seleccionados)
            </span>
            <ChevronDown
              className={`w-4 h-4 text-neutral-400 transition-transform ${
                showMuscleDropdown ? "rotate-180" : ""
              }`}
            />
          </button>

          {showMuscleDropdown && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2">
              {ALL_MUSCLE_GROUPS.map((group) => {
                const checked = selectedMuscles.includes(group);
                return (
                  <button
                    key={group}
                    type="button"
                    onClick={() => toggleMuscleGroup(group)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs border text-left transition ${
                      checked
                        ? "bg-emerald-500/15 border-emerald-500 text-emerald-300"
                        : "bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700"
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                        checked
                          ? "bg-emerald-500 border-emerald-500 text-neutral-950"
                          : "border-neutral-600"
                      }`}
                    >
                      {checked && <Check className="w-2.5 h-2.5" />}
                    </span>
                    {group}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Agregar ejercicio */}
        <form
          onSubmit={handleAddExerciseToSession}
          className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3"
        >
          <h3 className="text-sm font-semibold">Agregar ejercicio</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={selectedExercise}
              onChange={(e) => {
                setSelectedExercise(e.target.value);
                if (e.target.value) setCustomExercise("");
              }}
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            >
              <option value="">Selecciona un ejercicio...</option>
              {availableExercises.map((ex) => {
                const group = getExerciseGroup(ex);
                return (
                  <option key={ex} value={ex}>
                    {group ? `[${group}] ${ex}` : ex}
                  </option>
                );
              })}
            </select>

            <input
              type="text"
              placeholder="O escribe un ejercicio nuevo..."
              value={customExercise}
              onChange={(e) => {
                setCustomExercise(e.target.value);
                if (e.target.value) setSelectedExercise("");
              }}
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-sm transition"
          >
            <Plus className="w-4 h-4" />
            Agregar ejercicio
          </button>
        </form>

        {/* Tarjetas independientes por ejercicio */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">
            Ejercicios en esta sesión ({sessionExercises.length})
          </h3>

          {sessionExercises.length === 0 ? (
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 text-center text-xs text-neutral-400">
              Agrega un ejercicio arriba para empezar a registrar sus series.
            </div>
          ) : (
            sessionExercises.map((exerciseName) => {
              const setsForEx = sessionSets.filter(
                (s) => s.exercise_name === exerciseName
              );
              const draft = draftInputs[exerciseName] || {
                weight: "",
                reps: "",
              };
              const group = getExerciseGroup(exerciseName);

              return (
                <div
                  key={exerciseName}
                  className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-neutral-100 flex items-center gap-2 flex-wrap">
                      {group && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          {group}
                        </span>
                      )}
                      <span>{exerciseName}</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        handleRemoveExerciseFromSession(exerciseName)
                      }
                      className="p-1 text-neutral-500 hover:text-red-400 transition"
                      title="Quitar ejercicio de la rutina"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {lastSetsByExercise[exerciseName]?.length > 0 && (
                    <p className="text-[11px] text-neutral-400 font-mono">
                      Última vez:{" "}
                      {lastSetsByExercise[exerciseName]
                        .map((s) => `${s.weight}kg×${s.reps}`)
                        .join(" · ")}
                    </p>
                  )}

                  {setsForEx.length > 0 && (
                    <div className="space-y-1.5">
                      {setsForEx.map((s, idx) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between rounded-xl bg-neutral-950 border border-neutral-800/80 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-neutral-500">
                              #{idx + 1}
                            </span>
                            <span className="font-mono text-emerald-400 font-medium">
                              {s.weight} kg × {s.reps} reps
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteSet(s.id)}
                            className="text-neutral-500 hover:text-red-400 transition"
                            title="Eliminar serie"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <input
                      type="number"
                      step="0.5"
                      placeholder="Peso (kg)"
                      value={draft.weight}
                      onChange={(e) =>
                        setDraftInputs((prev) => ({
                          ...prev,
                          [exerciseName]: { ...draft, weight: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      placeholder="Reps"
                      value={draft.reps}
                      onChange={(e) =>
                        setDraftInputs((prev) => ({
                          ...prev,
                          [exerciseName]: { ...draft, reps: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSetForExercise(exerciseName)}
                      className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-xs transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Serie
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Historial */}
        {showHistory && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-semibold">Historial reciente</h3>
            {loadingHistory ? (
              <p className="text-xs text-neutral-400">Cargando historial...</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-neutral-400">
                No hay sesiones previas con series registradas.
              </p>
            ) : (
              <div className="space-y-3">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="bg-neutral-950 border border-neutral-800/80 rounded-xl p-3 space-y-1.5"
                  >
                    <p className="text-[11px] font-mono text-neutral-400">
                      {new Date(item.created_at).toLocaleString("es-CO")}
                    </p>
                    {item.sets.map((s) => (
                      <p key={s.id} className="text-xs text-neutral-200">
                        <span className="font-medium">
                          {s.exercise_name} #{s.set_number}:
                        </span>{" "}
                        <span className="font-mono text-emerald-400">
                          {s.weight} kg × {s.reps}
                        </span>
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Vista principal: lista de rutinas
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
          placeholder="Nueva rutina (ej: Empuje A, Pierna)..."
          value={newRoutineName}
          onChange={(e) => setNewRoutineName(e.target.value)}
          className="flex-1 rounded-xl bg-neutral-900 border border-neutral-800 px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-sm transition"
        >
          <Plus className="w-4 h-4" />
          Crear
        </button>
      </form>

      {routines.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-center text-sm text-neutral-400">
          No tienes rutinas creadas aún.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {routines.map((routine) => (
            <div
              key={routine.id}
              className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => openRoutine(routine)}
                className="flex-1 text-left"
              >
                <p className="font-semibold text-sm flex items-center gap-2">
                  <Dumbbell className="w-4 h-4 text-emerald-400" />
                  {routine.name}
                </p>
                {routine.muscle_groups.length > 0 && (
                  <p className="text-[11px] text-neutral-400 mt-1">
                    {routine.muscle_groups.join(" · ")}
                  </p>
                )}
              </button>
              <button
                type="button"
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