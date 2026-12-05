import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { PageShell } from "@/components/layout/page-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { StudyTimer } from "@/components/learning/study-timer";
import { UnitProgress } from "@/components/learning/unit-progress";
import { createLearningPath, toggleAssignment, addJournalEntry } from "@/app/actions/learning";
import { getStudyMinutesForUser } from "@/lib/learning-service";
import { BookOpen, Clock } from "lucide-react";

function formatMinutes(totalMins: number) {
  return `${Math.floor(totalMins / 60)}h ${totalMins % 60}m`;
}

export default async function LearningPage() {
  const user = await getCurrentUser();

  const [learningPaths, unlinkedJournals, studyMinutes] = await Promise.all([
    db.learningPath.findMany({
      where: { userId: user.id },
      include: {
        units: {
          orderBy: { order: "asc" },
          include: { assignments: true },
        },
        journalEntries: { orderBy: { date: "desc" }, take: 3 },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Entries written before journals were linked to a path.
    db.journalEntry.findMany({
      where: { userId: user.id, learningPathId: null },
      orderBy: { date: "desc" },
      take: 3,
    }),
    getStudyMinutesForUser(user.id),
  ]);

  return (
    <PageShell
      title="Learning & Growth"
      description="Track your skills, units, and study time."
    >
      <div className="flex">
        <div className="flex-1" />
        <Card className="w-full sm:w-44">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Study Time</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatMinutes(studyMinutes.total)}</div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Start a New Learning Path</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createLearningPath} className="flex flex-col gap-2 sm:flex-row">
            <Input name="title" placeholder="e.g., Learn Machine Learning, Spanish B2..." className="flex-1" required />
            <Button type="submit">Create Path</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-6 mt-6">
        {learningPaths.length === 0 && (
          <div className="text-center py-12 border rounded-lg border-dashed">
            <BookOpen className="mx-auto h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-semibold">No learning paths yet</h3>
            <p className="text-sm text-muted-foreground">Create your first course or skill above to get started.</p>
          </div>
        )}

        {learningPaths.map((path) => {
          const pathMinutes = studyMinutes.byPath.get(path.id) ?? 0;

          return (
            <Card key={path.id} className="overflow-hidden">
              <CardHeader className="bg-muted/50">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle className="text-lg sm:text-xl">{path.title}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="w-fit gap-1">
                      <Clock className="h-3 w-3" /> {formatMinutes(pathMinutes)} studied
                    </Badge>
                    <Badge variant="secondary" className="w-fit">{path.progress}% Complete</Badge>
                  </div>
                </div>
                <Progress value={path.progress} className="h-2 mt-2" />
              </CardHeader>
              
              <CardContent className="grid md:grid-cols-2 gap-6 pt-6">
                <div className="space-y-6">
                  <div>
                    <h3 className="font-semibold mb-3 flex items-center gap-2">
                      <BookOpen className="h-4 w-4" /> Units / Chapters
                    </h3>
                    <div className="space-y-3">
                      {path.units.map((unit) => (
                        <UnitProgress key={unit.id} unitId={unit.id} title={unit.title} progress={unit.progress} />
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-semibold mb-3 flex items-center gap-2">
                      Assignments
                    </h3>
                    <div className="space-y-2">
                      {path.units.flatMap(u => u.assignments).length === 0 && <p className="text-sm text-muted-foreground">No assignments added yet.</p>}
                      {path.units.flatMap(u => u.assignments).map((assg) => {
                        const nextStatus = assg.status === "PENDING" ? "IN_PROGRESS" : assg.status === "IN_PROGRESS" ? "DONE" : "PENDING";
                        return (
                          <form key={assg.id} action={toggleAssignment.bind(null, assg.id, nextStatus)} className="flex items-start gap-2">
                            <input type="hidden" name="assignmentId" value={assg.id} />
                            <button type="submit" className={`h-5 w-5 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                              assg.status === "DONE" ? "bg-green-500 border-green-500 text-white" :
                              assg.status === "IN_PROGRESS" ? "bg-blue-500/20 border-blue-400" :
                              "bg-transparent border-muted-foreground/30 hover:border-muted-foreground"
                            }`}>
                              {assg.status === "DONE" && <span className="text-xs">✓</span>}
                              {assg.status === "IN_PROGRESS" && <span className="text-xs text-blue-500">◐</span>}
                            </button>
                            <span className={`min-w-0 text-sm font-medium leading-snug ${
                              assg.status === "DONE" ? "line-through text-muted-foreground" :
                              assg.status === "IN_PROGRESS" ? "text-blue-400" : ""
                            }`}>
                              {assg.title}
                              {assg.status === "IN_PROGRESS" && <span className="ml-2 text-xs text-blue-400">(in progress)</span>}
                            </span>
                          </form>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <StudyTimer learningPathId={path.id} learningPathTitle={path.title} />
                  
                  <div>
                    <h3 className="font-semibold mb-3">Recent Journal Entries</h3>
                    <div className="space-y-3 mb-4">
                      {path.journalEntries.length === 0 && (
                        <p className="text-sm text-muted-foreground">No entries for this path yet.</p>
                      )}
                      {path.journalEntries.map((j) => (
                        <div key={j.id} className="p-3 bg-muted rounded-md text-sm">
                          <p className="text-muted-foreground text-xs mb-1">
                            {new Date(j.date).toLocaleDateString()}
                          </p>
                          <p>{j.content}</p>
                        </div>
                      ))}
                    </div>
                    <form action={addJournalEntry.bind(null, path.id)} className="space-y-2">
                      <Textarea name="content" placeholder="What did you learn today? Any breakthroughs?" rows={3} required />
                      <Button type="submit" variant="outline" className="w-full">Save Journal Entry</Button>
                    </form>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}

        {unlinkedJournals.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Earlier journal entries</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {unlinkedJournals.map((j) => (
                <div key={j.id} className="p-3 bg-muted rounded-md text-sm">
                  <p className="text-muted-foreground text-xs mb-1">{new Date(j.date).toLocaleDateString()}</p>
                  <p>{j.content}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </PageShell>
  );
}
