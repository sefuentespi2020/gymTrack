"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import { ChevronLeft, ChevronRight, BarChart3 } from "lucide-react";

type MetricKey =
  | "calories"
  | "protein"
  | "carbs"
  | "fat"
  | "water_ml"
  | "steps"
  | "sleep_hours";

type DailyGoals = {
  calories_goal: number;
  protein_goal: number;
  carbs_goal: number;
  fat_goal: number;
  water_ml_goal: number;
  steps_goal: number;
  sleep_hours_goal: number;
};

type DayRow = {
  date: string;
  label: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  water_ml: number;
  steps: number;
  sleep_hours: number;
};

const METRICS: {
  key: MetricKey;
  label: string;
  unit: string;
  color: string;
  goalField: keyof DailyGoals;
}[] = [
  { key: "calories", label: "Calorías", unit: "kcal", color: "#10b981", goalField: "calories_goal" },
  { key: "protein", label: "Proteína", unit: "g", color: "#3b82f6", goalField: "protein_goal" },
  { key: "carbs", label: "Carbs", unit: "g", color: "#f59e0b", goalField: "carbs_goal" },
  { key: "fat", label: "Grasas", unit: "g", color: "#a855f7", goalField: "fat_goal" },
  { key: "water_ml", label: "Agua", unit: "ml", color: "#38bdf8", goalField: "water_ml_goal" },
  { key: "steps", label: "Pasos", unit: "pasos", color: "#34d399", goalField: "steps_goal" },
  { key: "sleep_hours", label: "Sueño", unit: "h", color: "#818cf8", goalField: "sleep_hours_goal" },
];

const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getMonday(d: Date) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

export default function WeeklyCharts({
  goals,
  refreshKey = 0,
}: {
  goals: DailyGoals;
  refreshKey?: number;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>([
    "calories",
    "protein",
  ]);
  const [data, setData] = useState<DayRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setUserId(session.user.id);
    });
  }, []);

  useEffect(() => {
    if (!userId) return;
    fetchWeekData(userId, weekStart);
  }, [userId, weekStart, refreshKey]);

  const fetchWeekData = async (uid: string, start: Date) => {
    setLoading(true);
    setError(null);

    const days: Date[] = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });

    const startISO = toISO(days[0]);
    const endISO = toISO(days[6]);

    const { data: logs, error: err } = await supabase
      .from("daily_logs")
      .select("log_date, water_ml, steps, sleep_hours, meals")
      .eq("user_id", uid)
      .gte("log_date", startISO)
      .lte("log_date", endISO);

    setLoading(false);

    if (err) {
      setError(`Error cargando semana: ${err.message}`);
      return;
    }

    const byDate = new Map<string, (typeof logs)[number]>();
    (logs || []).forEach((row) => byDate.set(row.log_date, row));

    const rows: DayRow[] = days.map((d) => {
      const iso = toISO(d);
      const log = byDate.get(iso);
      const meals = Array.isArray(log?.meals) ? log.meals : [];

      const totals = meals.reduce(
        (acc, m) => ({
          calories: acc.calories + (Number(m.calories) || 0),
          protein: acc.protein + (Number(m.protein) || 0),
          carbs: acc.carbs + (Number(m.carbs) || 0),
          fat: acc.fat + (Number(m.fat) || 0),
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      );

      return {
        date: iso,
        label: `${DAY_NAMES[d.getDay()]} ${d.getDate()}`,
        calories: totals.calories,
        protein: totals.protein,
        carbs: totals.carbs,
        fat: totals.fat,
        water_ml: Number(log?.water_ml) || 0,
        steps: Number(log?.steps) || 0,
        sleep_hours: Number(log?.sleep_hours) || 0,
      };
    });

    setData(rows);
  };

  const toggleMetric = (key: MetricKey) => {
    setSelectedMetrics((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const shiftWeek = (days: number) => {
    setWeekStart((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + days);
      return next;
    });
  };

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-emerald-400" />
          Gráficos semanales
        </h3>
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => shiftWeek(-7)}
            className="p-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-neutral-600"
            title="Semana anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-mono text-neutral-300 px-1.5">
            {toISO(weekStart).slice(5)} al {toISO(weekEnd).slice(5)}
          </span>
          <button
            type="button"
            onClick={() => shiftWeek(7)}
            className="p-1.5 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-neutral-600"
            title="Semana siguiente"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Selector de métricas */}
      <div className="flex flex-wrap gap-1.5">
        {METRICS.map((m) => {
          const active = selectedMetrics.includes(m.key);
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => toggleMetric(m.key)}
              className={`px-3 py-1.5 rounded-lg text-xs border transition ${
                active
                  ? "bg-neutral-800 border-neutral-600 text-neutral-100 font-medium"
                  : "bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700"
              }`}
              style={active ? { borderColor: m.color } : undefined}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {error && (
        <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-xs text-neutral-400 py-4 text-center">
          Cargando datos de la semana...
        </p>
      ) : selectedMetrics.length === 0 ? (
        <p className="text-xs text-neutral-400 py-4 text-center">
          Selecciona al menos una métrica arriba para ver su gráfico.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {selectedMetrics.map((key) => {
            const metric = METRICS.find((m) => m.key === key)!;
            const goalVal = goals[metric.goalField];

            return (
              <div
                key={key}
                className="bg-neutral-950 border border-neutral-800/80 rounded-xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: metric.color }}>
                    {metric.label}
                  </span>
                  <span className="text-neutral-400 font-mono">
                    Meta: {goalVal} {metric.unit}
                  </span>
                </div>

                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={data}
                      margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
                      <XAxis
                        dataKey="label"
                        stroke="#737373"
                        fontSize={11}
                        tickLine={false}
                      />
                      <YAxis stroke="#737373" fontSize={11} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#171717",
                          border: "1px solid #262626",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                        formatter={(value) => [
                          `${value ?? 0} ${metric.unit}`,
                          metric.label,
                        ]}
                      />
                      <ReferenceLine
                        y={goalVal}
                        stroke={metric.color}
                        strokeDasharray="5 5"
                        strokeOpacity={0.75}
                      />
                      <Line
                        type="monotone"
                        dataKey={key}
                        stroke={metric.color}
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: metric.color }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}