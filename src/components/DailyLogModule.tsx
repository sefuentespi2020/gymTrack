"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import WeeklyCharts from "./WeeklyCharts";
import {
  Droplets,
  Footprints,
  Moon,
  Plus,
  Trash2,
  Settings,
  Save,
  Utensils,
} from "lucide-react";

type MealItem = {
  id: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

type DailyGoals = {
  calories_goal: number;
  protein_goal: number;
  carbs_goal: number;
  fat_goal: number;
  water_ml_goal: number;
  steps_goal: number;
  sleep_hours_goal: number;
};

const DEFAULT_GOALS: DailyGoals = {
  calories_goal: 2000,
  protein_goal: 150,
  carbs_goal: 200,
  fat_goal: 65,
  water_ml_goal: 2500,
  steps_goal: 8000,
  sleep_hours_goal: 7.5,
};

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function DailyLogModule() {
  const [userId, setUserId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [chartRefreshKey, setChartRefreshKey] = useState(0);
  const [showCharts, setShowCharts] = useState(false);

  // Metas
  const [goals, setGoals] = useState<DailyGoals>(DEFAULT_GOALS);
  const [showGoals, setShowGoals] = useState(false);

  // Registro del día
  const [waterMl, setWaterMl] = useState<number>(0);
  const [steps, setSteps] = useState<number>(0);
  const [sleepHours, setSleepHours] = useState<number>(0);
  const [meals, setMeals] = useState<MealItem[]>([]);

  // Formulario nueva comida
  const [mealName, setMealName] = useState("");
  const [mealCal, setMealCal] = useState("");
  const [mealProt, setMealProt] = useState("");
  const [mealCarbs, setMealCarbs] = useState("");
  const [mealFat, setMealFat] = useState("");

  useEffect(() => {
    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      setUserId(session.user.id);
      await loadGoals(session.user.id);
      await loadDailyLog(session.user.id, selectedDate);
      setLoading(false);
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!userId) return;
    loadDailyLog(userId, selectedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate]);

  const loadGoals = async (uid: string) => {
    const { data, error: err } = await supabase
      .from("daily_goals")
      .select("*")
      .eq("user_id", uid)
      .maybeSingle();

    if (err) {
      setError(`Error cargando metas: ${err.message}`);
      return;
    }
    if (data) {
      setGoals({
        calories_goal: Number(data.calories_goal),
        protein_goal: Number(data.protein_goal),
        carbs_goal: Number(data.carbs_goal),
        fat_goal: Number(data.fat_goal),
        water_ml_goal: Number(data.water_ml_goal),
        steps_goal: Number(data.steps_goal),
        sleep_hours_goal: Number(data.sleep_hours_goal),
      });
    }
  };

  const loadDailyLog = async (uid: string, dateStr: string) => {
    setError(null);
    setMsg(null);
    const { data, error: err } = await supabase
      .from("daily_logs")
      .select("*")
      .eq("user_id", uid)
      .eq("log_date", dateStr)
      .maybeSingle();

    if (err) {
      setError(`Error cargando registro del día: ${err.message}`);
      return;
    }

    if (data) {
      setWaterMl(Number(data.water_ml) || 0);
      setSteps(Number(data.steps) || 0);
      setSleepHours(Number(data.sleep_hours) || 0);
      setMeals(Array.isArray(data.meals) ? data.meals : []);
    } else {
      setWaterMl(0);
      setSteps(0);
      setSleepHours(0);
      setMeals([]);
    }
  };

  const saveGoals = async () => {
    if (!userId) return;
    setSaving(true);
    setError(null);
    setMsg(null);

    const { error: err } = await supabase
      .from("daily_goals")
      .upsert(
        {
          user_id: userId,
          ...goals,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );

    setSaving(false);
    if (err) {
      setError(`Error guardando metas: ${err.message}`);
      return;
    }
    setChartRefreshKey((prev) => prev + 1);
    setMsg("Metas actualizadas.");
    setShowGoals(false);
  };

  const saveDailyLog = async (overrides?: {
    water_ml?: number;
    steps?: number;
    sleep_hours?: number;
    meals?: MealItem[];
  }) => {
    if (!userId) return;
    setSaving(true);
    setError(null);
    setMsg(null);

    const payload = {
      user_id: userId,
      log_date: selectedDate,
      water_ml: overrides?.water_ml ?? waterMl,
      steps: overrides?.steps ?? steps,
      sleep_hours: overrides?.sleep_hours ?? sleepHours,
      meals: overrides?.meals ?? meals,
      updated_at: new Date().toISOString(),
    };

    const { error: err } = await supabase
      .from("daily_logs")
      .upsert(payload, { onConflict: "user_id,log_date" });

    setSaving(false);
    if (err) {
      setError(`Error guardando el día: ${err.message}`);
      return;
    }
    setChartRefreshKey((prev) => prev + 1);
    setMsg("Registro diario guardado.");
  };

  const handleAddMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealName.trim()) {
      setError("Escribe el nombre de la comida.");
      return;
    }
    const newMeal: MealItem = {
      id: `${Date.now()}-${Math.random()}`,
      name: mealName.trim(),
      calories: Number(mealCal) || 0,
      protein: Number(mealProt) || 0,
      carbs: Number(mealCarbs) || 0,
      fat: Number(mealFat) || 0,
    };
    const nextMeals = [...meals, newMeal];
    setMeals(nextMeals);
    setMealName("");
    setMealCal("");
    setMealProt("");
    setMealCarbs("");
    setMealFat("");
    await saveDailyLog({ meals: nextMeals });
  };

  const handleDeleteMeal = async (id: string) => {
    const nextMeals = meals.filter((m) => m.id !== id);
    setMeals(nextMeals);
    await saveDailyLog({ meals: nextMeals });
  };

  // Totales de macros del día
  const totals = meals.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      protein: acc.protein + m.protein,
      carbs: acc.carbs + m.carbs,
      fat: acc.fat + m.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const pct = (val: number, goal: number) =>
    goal > 0 ? Math.min(100, Math.round((val / goal) * 100)) : 0;

  if (loading) {
    return (
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-sm text-neutral-400">
        Cargando Log Diario...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Selector de fecha y botón de metas */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="rounded-xl bg-neutral-900 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
        />
        <button
          type="button"
          onClick={() => setShowGoals((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-600 text-xs font-medium transition"
        >
          <Settings className="w-4 h-4 text-emerald-400" />
          {showGoals ? "Ocultar metas" : "Editar metas"}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">
          {error}
        </p>
      )}
      {msg && (
        <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3">
          {msg}
        </p>
      )}

      {/* Panel editable de metas */}
      {showGoals && (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-semibold">Metas diarias</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-neutral-400">Calorías (kcal)</span>
              <input
                type="number"
                value={goals.calories_goal}
                onChange={(e) =>
                  setGoals({ ...goals, calories_goal: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">Proteína (g)</span>
              <input
                type="number"
                value={goals.protein_goal}
                onChange={(e) =>
                  setGoals({ ...goals, protein_goal: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">Carbs (g)</span>
              <input
                type="number"
                value={goals.carbs_goal}
                onChange={(e) =>
                  setGoals({ ...goals, carbs_goal: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">Grasas (g)</span>
              <input
                type="number"
                value={goals.fat_goal}
                onChange={(e) =>
                  setGoals({ ...goals, fat_goal: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">Agua (ml)</span>
              <input
                type="number"
                value={goals.water_ml_goal}
                onChange={(e) =>
                  setGoals({ ...goals, water_ml_goal: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">Pasos</span>
              <input
                type="number"
                value={goals.steps_goal}
                onChange={(e) =>
                  setGoals({ ...goals, steps_goal: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-neutral-400">Sueño (h)</span>
              <input
                type="number"
                step="0.5"
                value={goals.sleep_hours_goal}
                onChange={(e) =>
                  setGoals({
                    ...goals,
                    sleep_hours_goal: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={saveGoals}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-semibold transition"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar metas
          </button>
        </div>
      )}

      {/* Resumen de macros con barras de progreso */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <Utensils className="w-4 h-4 text-emerald-400" />
            Resumen nutricional
          </h3>
          <span className="text-xs font-mono text-neutral-300">
            {totals.calories} / {goals.calories_goal} kcal
          </span>
        </div>

        <div className="h-2 rounded-full bg-neutral-950 overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${pct(totals.calories, goals.calories_goal)}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs pt-1">
          {[
            {
              label: "Proteína",
              val: totals.protein,
              goal: goals.protein_goal,
              color: "bg-blue-500",
            },
            {
              label: "Carbs",
              val: totals.carbs,
              goal: goals.carbs_goal,
              color: "bg-amber-500",
            },
            {
              label: "Grasas",
              val: totals.fat,
              goal: goals.fat_goal,
              color: "bg-purple-500",
            },
          ].map((m) => (
            <div key={m.label} className="space-y-1">
              <div className="flex justify-between">
                <span className="text-neutral-400">{m.label}</span>
                <span className="font-mono">
                  {m.val}/{m.goal}g
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-neutral-950 overflow-hidden">
                <div
                  className={`h-full ${m.color} transition-all`}
                  style={{ width: `${pct(m.val, m.goal)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Agua, Pasos y Sueño */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-neutral-300 font-medium">
              <Droplets className="w-4 h-4 text-sky-400" />
              Agua
            </span>
            <span className="font-mono text-neutral-400">
              {waterMl}/{goals.water_ml_goal} ml
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-neutral-950 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all"
              style={{ width: `${pct(waterMl, goals.water_ml_goal)}%` }}
            />
          </div>
          <div className="flex gap-1.5">
            {[250, 500].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => {
                  const next = waterMl + amt;
                  setWaterMl(next);
                  saveDailyLog({ water_ml: next });
                }}
                className="flex-1 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-sky-500/50 text-xs transition"
              >
                +{amt} ml
              </button>
            ))}
          </div>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-neutral-300 font-medium">
              <Footprints className="w-4 h-4 text-emerald-400" />
              Pasos
            </span>
            <span className="font-mono text-neutral-400">
              {steps}/{goals.steps_goal}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-neutral-950 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all"
              style={{ width: `${pct(steps, goals.steps_goal)}%` }}
            />
          </div>
          <div className="flex gap-1.5">
            <input
              type="number"
              value={steps}
              onChange={(e) => setSteps(Number(e.target.value))}
              className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => saveDailyLog({ steps })}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-medium"
            >
              OK
            </button>
          </div>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-neutral-300 font-medium">
              <Moon className="w-4 h-4 text-indigo-400" />
              Sueño
            </span>
            <span className="font-mono text-neutral-400">
              {sleepHours}/{goals.sleep_hours_goal} h
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-neutral-950 overflow-hidden">
            <div
              className="h-full bg-indigo-400 transition-all"
              style={{ width: `${pct(sleepHours, goals.sleep_hours_goal)}%` }}
            />
          </div>
          <div className="flex gap-1.5">
            <input
              type="number"
              step="0.5"
              value={sleepHours}
              onChange={(e) => setSleepHours(Number(e.target.value))}
              className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => saveDailyLog({ sleep_hours: sleepHours })}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-500/20 text-indigo-300 text-xs font-medium"
            >
              OK
            </button>
          </div>
        </div>
      </div>

      {/* Agregar comida */}
      <form
        onSubmit={handleAddMeal}
        className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3"
      >
        <h3 className="text-sm font-semibold">Registrar comida</h3>
        <input
          type="text"
          placeholder="Nombre (ej: Pechuga con arroz integral)"
          value={mealName}
          onChange={(e) => setMealName(e.target.value)}
          className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
        />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="number"
            placeholder="kcal"
            value={mealCal}
            onChange={(e) => setMealCal(e.target.value)}
            className="rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
          />
          <input
            type="number"
            placeholder="Prot (g)"
            value={mealProt}
            onChange={(e) => setMealProt(e.target.value)}
            className="rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
          />
          <input
            type="number"
            placeholder="Carbs (g)"
            value={mealCarbs}
            onChange={(e) => setMealCarbs(e.target.value)}
            className="rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
          />
          <input
            type="number"
            placeholder="Grasas (g)"
            value={mealFat}
            onChange={(e) => setMealFat(e.target.value)}
            className="rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-sm transition"
        >
          <Plus className="w-4 h-4" />
          Agregar comida
        </button>
      </form>

      {/* Lista de comidas del día */}
      <div className="space-y-2">
        {meals.length === 0 ? (
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 text-center text-xs text-neutral-400">
            No has registrado comidas para esta fecha.
          </div>
        ) : (
          meals.map((meal) => (
            <div
              key={meal.id}
              className="bg-neutral-900 border border-neutral-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-sm font-medium">{meal.name}</p>
                <p className="text-[11px] text-neutral-400 font-mono">
                  {meal.calories} kcal · P {meal.protein}g · C {meal.carbs}g · G{" "}
                  {meal.fat}g
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteMeal(meal.id)}
                className="p-1.5 text-neutral-500 hover:text-red-400 transition"
                title="Eliminar comida"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Gráficos semanales (ocultos por defecto) */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowCharts((v) => !v)}
          className="w-full py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-600 text-xs font-semibold text-neutral-200 transition"
        >
          {showCharts ? "Ocultar gráficas semanales" : "Ver gráficas semanales"}
        </button>

        {showCharts && (
          <WeeklyCharts goals={goals} refreshKey={chartRefreshKey} />
        )}
      </div>
    </div>
  );
}