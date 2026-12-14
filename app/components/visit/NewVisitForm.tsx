"use client";

import { FileStack, FileUp, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { api, asAppError, postJson } from "@/lib/client";
import type { SampleVisit } from "@/lib/samples";
import type { AppError } from "@/lib/types";

export function NewVisitForm({ samples }: { samples: SampleVisit[] }) {
  const router = useRouter();
  const [transcript, setTranscript] = useState("");
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<{ transcriptFile?: File; noteFile?: File }>({});
  const [f, setF] = useState({ patientName: "", age: "", sex: "", title: "", scribe: "", visitDate: new Date().toLocaleDateString("en-CA") });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF({ ...f, [k]: v });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!f.patientName.trim()) return setError({ title: "Check the form", message: "Add the patient's name. The note's name, age and sex are checked against it." });
    setBusy("add");
    try {
      const form = new FormData();
      form.append("transcript", transcript);
      form.append("note", note);
      if (files.transcriptFile) form.append("transcriptFile", files.transcriptFile);
      if (files.noteFile) form.append("noteFile", files.noteFile);
      for (const [k, v] of Object.entries(f)) if (v) form.append(k, v);
      const { id } = await api<{ id: string }>("/api/visits", { method: "POST", body: form });
      router.push(`/visits/${id}`);
    } catch (err) {
      setError(asAppError(err));
      setBusy(null);
    }
  }

  async function loadSample(slug: string) {
    setError(null);
    setBusy(slug);
    try {
      const { id } = await postJson<{ id: string }>("/api/visits", { sample: slug });
      router.push(`/visits/${id}`);
    } catch (err) {
      setError(asAppError(err));
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[520px_1fr]">
      <form onSubmit={submit} className="flex h-fit flex-col gap-5 rounded-[16px] border border-fog bg-paper p-6 md:p-8">
        <h2 className="flex items-center gap-2 text-[20px] font-medium">
          <FileUp aria-hidden className="h-5 w-5" strokeWidth={1.5} /> The visit and its note
        </h2>
        <Field label="Transcript" htmlFor="transcript" hint='One turn per line with the speaker first ("Dr. Rivera: How is the knee?"). Or upload a .txt, a WebVTT (.vtt) file or the JSON export of the Clinical transcription kit.'>
          <Textarea id="transcript" rows={8} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder={"Dr. Rivera: What brings you in today?\nPatient: My left knee has been hurting for two weeks."} />
          <Input type="file" accept=".txt,.vtt,.json" aria-label="Upload a transcript file" onChange={(e) => setFiles({ ...files, transcriptFile: e.target.files?.[0] })} />
        </Field>
        <Field label="Note to check" htmlFor="note" hint="The note as the scribe wrote it, from any scribe or person. Plain text or markdown with headings.">
          <Textarea id="note" rows={8} value={note} onChange={(e) => setNote(e.target.value)} placeholder={"HPI: 54-year-old woman with 2 weeks of left knee pain.\nPlan: X-ray of the left knee."} />
          <Input type="file" accept=".txt,.md" aria-label="Upload a note file" onChange={(e) => setFiles({ ...files, noteFile: e.target.files?.[0] })} />
        </Field>
        <Field label="Patient name" htmlFor="patientName" hint="The note's name, age and sex are checked against what you enter here.">
          <Input id="patientName" value={f.patientName} onChange={(e) => set("patientName", e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Age" htmlFor="age" hint="Optional.">
            <Input id="age" type="number" min={0} max={129} value={f.age} onChange={(e) => set("age", e.target.value)} />
          </Field>
          <Field label="Sex" htmlFor="sex">
            <Select id="sex" value={f.sex} onChange={(e) => set("sex", e.target.value)}>
              <option value="">Not given</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Visit date" htmlFor="visitDate">
            <Input id="visitDate" type="date" value={f.visitDate} onChange={(e) => set("visitDate", e.target.value)} required />
          </Field>
          <Field label="Visit" htmlFor="title" hint='e.g. "Knee pain".'>
            <Input id="title" value={f.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
        </div>
        <Field label="Who wrote the note" htmlFor="scribe" hint='The scribe or person, e.g. "Scribe A" or "Dr. Rivera". Used in the report and the CSV to compare scribes.'>
          <Input id="scribe" value={f.scribe} onChange={(e) => set("scribe", e.target.value)} />
        </Field>
        <p className="text-[12px] text-graphite">Synthetic or de-identified visits only until you have a BAA in place.</p>
        {error ? <ErrorNotice error={error} /> : null}
        <Button type="submit" disabled={Boolean(busy)}>
          {busy === "add" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
          {busy === "add" ? "Adding the visit" : "Add the visit"}
        </Button>
        <p className="text-[12px] text-graphite">Nothing goes to Sully yet. Checking the note is the next step, then you confirm or dismiss each flag.</p>
      </form>

      <section aria-labelledby="samples-title" className="flex flex-col gap-4">
        <h2 id="samples-title" className="flex items-center gap-2 text-[20px] font-medium">
          <FileStack aria-hidden className="h-5 w-5" strokeWidth={1.5} /> Or start from a sample visit
        </h2>
        <p className="text-[14px] text-graphite">Synthetic visits, each with a scribe note that has the errors audits find most: a wrong dose, the wrong side, an allergy left out, &quot;denies&quot; turned into &quot;reports&quot;, an exam that never happened, a dose corrected later in the visit, a mother&apos;s cancer given to the patient, the wrong age. Two notes are correct, to show the check does not cry wolf.</p>
        <ul className="grid gap-3 md:grid-cols-2">
          {samples.map((s) => (
            <li key={s.slug}>
              <button
                type="button"
                onClick={() => loadSample(s.slug)}
                disabled={Boolean(busy)}
                className="flex h-full w-full flex-col items-start gap-2 rounded-[16px] border border-fog bg-paper p-5 text-left hover:border-silver disabled:opacity-60"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="text-[16px] font-medium">{s.title}</span>
                  {busy === s.slug ? <LoaderCircle aria-label="Loading" className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
                </span>
                <span className="text-[14px] text-graphite">{s.description}</span>
                <span className="flex flex-wrap gap-1.5">
                  <Badge tone="outline">{s.visit.setting}</Badge>
                  <Badge tone="outline">{s.tests}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
