"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Play, Square, RotateCcw } from "lucide-react";
import { logStudySession } from "@/app/actions/learning";

interface StudyTimerProps {
  learningPathId: string;
  learningPathTitle: string;
}

export function StudyTimer({ learningPathId, learningPathTitle }: StudyTimerProps) {
  const [seconds, setSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isActive) {
      intervalRef.current = setInterval(() => {
        setSeconds((seconds) => seconds + 1);
      }, 1000);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isActive]);

  const formatTime = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleStop = async () => {
    setIsActive(false);
    const mins = Math.floor(seconds / 60);
    if (mins === 0) {
      setStatus({ kind: "error", text: "Sessions under a minute aren't logged." });
      setSeconds(0);
      return;
    }

    setSaving(true);
    const result = await logStudySession(learningPathId, mins, notes);
    setSaving(false);

    if (result.success) {
      setStatus({ kind: "saved", text: `Saved ${mins} minute${mins === 1 ? "" : "s"} to ${learningPathTitle}.` });
      setSeconds(0);
      setNotes("");
    } else {
      // Keep the elapsed time so the user can retry.
      setStatus({ kind: "error", text: `Couldn't save this session: ${result.error}` });
    }
  };

  const handleReset = () => {
    setIsActive(false);
    setSeconds(0);
    setStatus(null);
  };

  return (
    <Card className="border-dashed border-primary/50 bg-primary/5">
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          ⏱️ Study Timer: {learningPathTitle}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-4xl font-mono font-bold text-center text-primary">
          {formatTime(seconds)}
        </div>
        
        <Input 
          placeholder="What are you studying right now? (Optional notes)" 
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={isActive}
        />

        <div className="flex gap-2">
          {!isActive ? (
            <Button
              type="button"
              onClick={() => {
                setStatus(null);
                setIsActive(true);
              }}
              disabled={saving}
              className="flex-1 bg-green-600 hover:bg-green-700"
            >
              <Play className="mr-2 h-4 w-4" /> {saving ? "Saving..." : seconds > 0 ? "Resume" : "Start"}
            </Button>
          ) : (
            <Button type="button" onClick={handleStop} className="flex-1 bg-red-600 hover:bg-red-700">
              <Square className="mr-2 h-4 w-4" /> Stop & Log
            </Button>
          )}
          <Button type="button" variant="outline" onClick={handleReset} disabled={isActive || saving} aria-label="Reset timer">
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
        {status && (
          <p
            role="status"
            className={`text-sm ${status.kind === "error" ? "text-destructive" : "text-green-600 dark:text-green-400"}`}
          >
            {status.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}