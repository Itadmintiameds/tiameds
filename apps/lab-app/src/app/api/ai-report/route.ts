import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { buildLabReportPrompt, type BuildLabReportPromptInput } from "@/lib/ai/labReportPrompt";
import { selectEarlierHistory, stripComparisonLanguage } from "@/lib/ai/aiHistoryGuard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const aiInsightsSchema = z.object({
  provisionalDiagnosis: z.array(z.string()).nullable(),
  patientInterpretation: z.array(z.string()).nullable(),
  clinicalInterpretation: z.array(z.string()).nullable(),
  tips: z.array(z.string()).nullable(),
  doctorToVisit: z.string().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<BuildLabReportPromptInput> & { currentVisitId?: unknown };

    if (!body.patient || !Array.isArray(body.testFindings)) {
      return NextResponse.json({ message: "patient and testFindings are required" }, { status: 400 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ message: "AI generation is not configured" }, { status: 500 });
    }

    const client = new OpenAI({ apiKey });
    // Second lock, independent of the client: only visits strictly before the one being
    // reported on may reach the model. Without it a report is handed to the model as its
    // own "prior test" and a first-time patient gets "values unchanged vs prior test".
    const history = selectEarlierHistory(body.history, body.currentVisitId);
    const messages = buildLabReportPrompt({
      patient: body.patient,
      testFindings: body.testFindings,
      history,
    });

    // const model = process.env.AI_MODEL || "gpt-5-mini";
    const model = process.env.AI_MODEL || "gpt-5.6-terra";
    const temperature = process.env.AI_TEMPERATURE ? parseFloat(process.env.AI_TEMPERATURE) : 1.0;
    const topP = process.env.AI_TOP_P ? parseFloat(process.env.AI_TOP_P) : 1;

    const completion = await client.chat.completions.create({
      model,
      temperature,
      top_p: topP,
      messages,
      response_format: { type: "json_object" },
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      return NextResponse.json({ message: "AI summarization failed" }, { status: 502 });
    }

    const parsed = aiInsightsSchema.parse(JSON.parse(raw));

    // Safety net: with no earlier results there is nothing to compare with, so a bullet
    // that still talks about an earlier test is a false claim. Drop it before it is shown
    // or stored (the observation is saved once per visit and reprinted unchanged forever).
    // Only the field names and matched words are logged, never the patient's text.
    if (history.length === 0) {
      const { insights, removed } = stripComparisonLanguage(parsed);
      if (removed.length > 0) {
        console.warn("[ai-report] removed comparison wording for a patient with no earlier results", removed);
      }
      return NextResponse.json(insights, { status: 200 });
    }

    return NextResponse.json(parsed, { status: 200 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ message: "Failed to generate AI report insights", error: errorMessage }, { status: 500 });
  }
}
