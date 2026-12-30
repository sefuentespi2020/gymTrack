"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  MUSCLE_GROUPS,
  ALL_MUSCLE_GROUPS,
  type MuscleGroup,
} from "@/lib/exercises";
import { Trophy, Search } from "lucide-react";

type PRItem = {
  exercise_name: string;
  group: MuscleGroup | null;
  maxWeight: number;
  maxWeightReps: number;
  maxWeightDate: string;
  best1RM: number;
  best1RMWeight: number;
  best1RMReps: number;
  best1RMDate: string;
  totalSets: number;
};

function getExerciseGroup(name: string): MuscleGroup | null {
  for (const group of ALL_MUSCLE_GROUPS) {
    if ((MUSCLE_GROUPS[group] as readonly string[]).includes(name)) {
      return group;
    }
  }
  return null;
}

export default function PersonalRecords() {
  const [records, setRecords] = useState<PRItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroup | "ALL">("ALL");

  useEffect(() => {
    const loadPRs = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setLoading(false);
        return;
      }

      const { data, error: err } = await supabase
        .from("workout_sets")
        .select("exercise_name, weight, reps, completed_at")
        .eq("user_id", session.user.id);

      if (err) {
        setError(`Error cargando récords: ${err.message}`);
        setLoading(false);
        return;
      }

      const map = new Map<string, PRItem>();

      for (const row of data || []) {
        const w = Number(row.weight) || 0;
        const r = Number(row.reps) || 0;
        if (r <= 0) continue;

        const est1RM = r === 1 ? w : w * (1 + r / 30);
        const existing = map.get(row.exercise_name);

        if (!existing) {
          map.set(row.exercise_name, {
            exercise_name: row.exercise_name,
            group: getExerciseGroup(row.exercise_name),
            maxWeight: w,
            maxWeightReps: r,
            maxWeightDate: row.completed_at,
            best1RM: est1RM,
            best1RMWeight: w,
            best1RMReps: r,
            best1RMDate: row.completed_at,
            totalSets: 1,
          });
          continue;
        }

        existing.totalSets += 1;

        if (w > existing.maxWeight || (w === existing.maxWeight && r > existing.maxWeightReps)) {
          existing.maxWeight = w;
          existing.maxWeightReps = r;
          existing.maxWeightDate = row.completed_at;
        }

        if (est1RM > existing.best1RM) {
          existing.best1RM = est1RM;
          existing.best1RMWeight = w;
          existing.best1RMReps = r;
          existing.best1RMDate = row.completed_at;
        }
      }

      const sorted = Array.from(map.values()).sort((a, b) =>
        a.exercise_name.localeCompare(b.exercise_name, "es")
      );
      setRecords(sorted);
      setLoading(false);
    };

    loadPRs();
  }, []);

  const filtered = records.filter((item) => {
    const matchesQuery = item.exercise_name
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    const matchesGroup =
      selectedGroup === "ALL" || item.group === selectedGroup;
    return matchesQuery && matchesGroup;
  });

  if (loading) {
    return (
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-sm text-neutral-400">
        Calculando récords personales...
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">
        {error}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            Récords personales (PR)
          </h3>
          <span className="text-[11px] font-mono text-neutral-400">
            {filtered.length} ejercicios
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar ejercicio..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={selectedGroup}
            onChange={(e) =>
              setSelectedGroup(e.target.value as MuscleGroup | "ALL")
            }
            className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">Todos los grupos musculares</option>
            {ALL_MUSCLE_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-center text-xs text-neutral-400">
          No hay récords para mostrar con ese filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((pr) => (
            <div
              key={pr.exercise_name}
              className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold flex items-center gap-2 flex-wrap">
                  {pr.group && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                      {pr.group}
                    </span>
                  )}
                  <span>{pr.exercise_name}</span>
                </h4>
                <span className="text-[11px] font-mono text-neutral-500">
                  {pr.totalSets} series
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-neutral-950 border border-neutral-800/80 rounded-xl p-2.5">
                  <p className="text-[10px] text-neutral-400 uppercase tracking-wider">
                    Peso máximo
                  </p>
                  <p className="font-mono text-emerald-400 font-bold text-sm mt-0.5">
                    {pr.maxWeight} kg × {pr.maxWeightReps}
                  </p>
                  <p className="text-[10px] text-neutral-500 font-mono mt-0.5">
                    {new Date(pr.maxWeightDate).toLocaleDateString("es-CO")}
                  </p>
                </div>

                <div className="bg-neutral-950 border border-neutral-800/80 rounded-xl p-2.5">
                  <p className="text-[10px] text-neutral-400 uppercase tracking-wider">
                    1RM estimado
                  </p>
                  <p className="font-mono text-amber-400 font-bold text-sm mt-0.5">
                    {Math.round(pr.best1RM * 10) / 10} kg
                  </p>
                  <p className="text-[10px] text-neutral-500 font-mono mt-0.5">
                    {pr.best1RMWeight}kg×{pr.best1RMReps} ·{" "}
                    {new Date(pr.best1RMDate).toLocaleDateString("es-CO")}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}