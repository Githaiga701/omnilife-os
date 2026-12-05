"use client";

import { useEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { updateUnitProgress } from "@/app/actions/learning";

interface UnitProgressProps {
  unitId: string;
  title: string;
  progress: number;
}

/** Wait this long after the last slider movement before saving. */
const SAVE_DELAY_MS = 400;

export function UnitProgress({ unitId, title, progress }: UnitProgressProps) {
  const [value, setValue] = useState(progress);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const savedRef = useRef(progress);
  const requestRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pick up changes made elsewhere (e.g. by the AI) after the page refreshes.
  const [lastServerValue, setLastServerValue] = useState(progress);
  if (progress !== lastServerValue) {
    setLastServerValue(progress);
    setValue(progress);
  }
  useEffect(() => {
    savedRef.current = progress;
  }, [progress]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const save = async (next: number) => {
    if (next === savedRef.current) return;
    const request = ++requestRef.current;
    setSaving(true);
    setError(null);

    const result = await updateUnitProgress(unitId, next);

    // A newer change was made while this one was saving; let that one win.
    if (request !== requestRef.current) return;
    setSaving(false);
    if (result.success) {
      savedRef.current = next;
    } else {
      setValue(savedRef.current);
      setError(result.error);
    }
  };

  const scheduleSave = (next: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void save(next), SAVE_DELAY_MS);
  };

  const done = value === 100;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Checkbox
          id={unitId}
          checked={done}
          onCheckedChange={(checked) => {
            const next = checked ? 100 : 0;
            setValue(next);
            if (timerRef.current) clearTimeout(timerRef.current);
            void save(next);
          }}
        />
        <label
          htmlFor={unitId}
          className={`flex-1 text-sm ${done ? "line-through text-muted-foreground" : ""}`}
        >
          {title}
        </label>
        <span className="w-14 text-right text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {saving ? "saving…" : `${value}%`}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        aria-label={`${title} progress`}
        onChange={(e) => {
          const next = Number(e.target.value);
          setValue(next);
          scheduleSave(next);
        }}
        className="h-1.5 w-full cursor-pointer accent-primary"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
