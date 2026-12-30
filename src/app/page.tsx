"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Dumbbell, Utensils, LogOut, Trophy } from "lucide-react";
import RoutinesModule from "@/components/RoutinesModule";
import DailyLogModule from "@/components/DailyLogModule";
import PersonalRecords from "@/components/PersonalRecords";

export default function HomePage() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"routines" | "daily" | "prs">(
    "routines"
  );
  const [checking, setChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let mounted = true;

    const checkUser = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!mounted) return;

        if (!session) {
          setChecking(false);
          router.replace("/login");
          return;
        }

        setUserEmail(session.user.email ?? null);
      } finally {
        if (mounted) setChecking(false);
      }
    };

    checkUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (!session) {
        setUserEmail(null);
        router.replace("/login");
        router.refresh();
      } else {
        setUserEmail(session.user.email ?? null);
        setChecking(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } finally {
      setUserEmail(null);
      setLoggingOut(false);
      router.replace("/login");
      router.refresh();
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-950 text-neutral-400 text-sm">
        Verificando sesión...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      {/* Header */}
      <header className="border-b border-neutral-800 bg-neutral-900/60 backdrop-blur sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <Dumbbell className="w-5 h-5 text-emerald-400" />
            <span>Gym Tracker</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-neutral-400 hidden sm:inline">
              {userEmail}
            </span>
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-1.5 text-xs text-neutral-300 hover:text-red-400 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <LogOut className="w-4 h-4" />
              {loggingOut ? "Saliendo..." : "Salir"}
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <main className="max-w-3xl mx-auto px-4 py-6">
        <div className="grid grid-cols-3 gap-2 bg-neutral-900 p-1 rounded-xl border border-neutral-800 mb-6">
          <button
            onClick={() => setActiveTab("routines")}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition ${
              activeTab === "routines"
                ? "bg-emerald-500 text-neutral-950"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <Dumbbell className="w-4 h-4" />
            Rutinas
          </button>

          <button
            onClick={() => setActiveTab("daily")}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition ${
              activeTab === "daily"
                ? "bg-emerald-500 text-neutral-950"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <Utensils className="w-4 h-4" />
            Log Diario
          </button>

          <button
            onClick={() => setActiveTab("prs")}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition ${
              activeTab === "prs"
                ? "bg-emerald-500 text-neutral-950"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            <Trophy className="w-4 h-4" />
            PRs
          </button>
        </div>

        {activeTab === "routines" ? (
          <RoutinesModule />
        ) : activeTab === "daily" ? (
          <DailyLogModule />
        ) : (
          <PersonalRecords />
        )}
      </main>
    </div>
  );
}