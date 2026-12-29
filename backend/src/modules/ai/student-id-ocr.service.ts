import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios, { AxiosError } from "axios";
import { resolveBodhanCompletionsUrl } from "../../config/bodhan.config";

export type StudentIdOcrStatus =
  | "success"
  | "unreadable"
  | "unavailable"
  | "failed";

export interface StudentIdExtractedFields {
  isStudentIdCard: boolean | null;
  studentName: string | null;
  rollNumber: string | null;
  courseName: string | null;
  collegeName: string | null;
  universityName: string | null;
  validUntil: string | null;
  confidence: number | null;
}

export type FieldMatchState = "match" | "partial" | "mismatch" | "missing";

export interface FieldMatchDetail {
  status: FieldMatchState;
  score: number;
  profileValue: string | null;
  ocrValue: string | null;
}

export interface StudentIdMatchSummary {
  overall: "high" | "medium" | "low" | "unverified";
  overallScore: number;
  name: FieldMatchDetail;
  course: FieldMatchDetail;
  college: FieldMatchDetail;
  university: FieldMatchDetail | null;
}

export interface StudentIdOcrSnapshot {
  status: StudentIdOcrStatus;
  provider: "bodhan-indic-ocr";
  parser: "llm" | "heuristic" | "none";
  rawText: string | null;
  extracted: StudentIdExtractedFields | null;
  warnings: string[];
  matchSummary: StudentIdMatchSummary | null;
  extractedAt: string;
}

export interface StudentProfileMatchInput {
  name?: string | null;
  courseName?: string | null;
  collegeName?: string | null;
  universityName?: string | null;
}

export interface FarmerIdExtractedFields {
  isFarmerIdCard: boolean | null;
  farmerName: string | null;
  farmerIdNumber: string | null;
  village: string | null;
  district: string | null;
  state: string | null;
  confidence: number | null;
}

export interface FarmerIdMatchSummary {
  overall: "high" | "medium" | "low" | "unverified";
  overallScore: number;
  farmerIdNumber: FieldMatchDetail;
  name: FieldMatchDetail;
  district: FieldMatchDetail | null;
  state: FieldMatchDetail | null;
  village: FieldMatchDetail | null;
}

export interface FarmerIdOcrSnapshot {
  status: StudentIdOcrStatus;
  provider: "bodhan-indic-ocr";
  parser: "llm" | "heuristic" | "none";
  rawText: string | null;
  extracted: FarmerIdExtractedFields | null;
  warnings: string[];
  matchSummary: FarmerIdMatchSummary | null;
  extractedAt: string;
}

export interface FarmerProfileMatchInput {
  name?: string | null;
  farmerIdNumber?: string | null;
  state?: string | null;
  district?: string | null;
  village?: string | null;
}

const STOP_WORDS = new Set([
  "of",
  "and",
  "the",
  "in",
  "for",
  "at",
  "to",
  "a",
  "an",
  "hons",
  "honours",
  "honors",
  "shri",
  "smt",
  "mr",
  "ms",
  "mrs",
  "dr",
  "prof",
  "govt",
  "government",
]);

const GENERIC_INSTITUTION_WORDS = new Set([
  "college",
  "university",
  "institute",
  "institution",
  "school",
  "department",
  "dept",
  "campus",
  "faculty",
]);

const STUDENT_ID_PARSE_SYSTEM_PROMPT = `You extract structured fields from OCR text taken from an Indian college/university Student ID card.
Respond with ONLY a valid JSON object. No markdown fences, no commentary.

Schema:
{
  "isStudentIdCard": boolean,
  "studentName": string | null,
  "rollNumber": string | null,
  "courseName": string | null,
  "collegeName": string | null,
  "universityName": string | null,
  "validUntil": string | null,
  "confidence": number
}

Rules:
- Set "isStudentIdCard" to false if the text clearly belongs to a non-student document (e.g., Aadhaar card, PAN card, driving license, selfie, receipt, blank text).
- Distinguish Student Name from Father's/Mother's/Guardian's/Principal's name; only put the student's own name in "studentName".
- "rollNumber": roll no, admission no, registration no, enrollment no, or student ID number.
- "validUntil": expiry year or session end (e.g., "2027" or "2023-2027").
- Return null for any field not clearly present in the OCR text; never invent values.
- "confidence" must be between 0.0 and 1.0.`;

const FARMER_ID_PARSE_SYSTEM_PROMPT = `You extract structured fields from OCR text taken from an Indian Farmer ID card (e.g., AgriStack Farmer ID / Kisan ID / Kisan Registry / PM-KISAN / State Agriculture Farmer Card).
Respond with ONLY a valid JSON object. No markdown fences, no commentary.

Schema:
{
  "isFarmerIdCard": boolean,
  "farmerName": string | null,
  "farmerIdNumber": string | null,
  "village": string | null,
  "district": string | null,
  "state": string | null,
  "confidence": number
}

Rules:
- Set "isFarmerIdCard" to false if the text clearly belongs to a non-farmer document (e.g., PAN card, driving license, college student ID, selfie, receipt, blank text).
- Distinguish the Farmer's own name from Father's/Mother's/Husband's/Spouse's name; only put the farmer's own name in "farmerName".
- "farmerIdNumber": the unique Farmer ID / Kisan ID / AgriStack 11-digit Farmer ID / Registration ID (strip internal spaces; do NOT put mobile numbers or 12-digit Aadhaar numbers here).
- Return null for any field not clearly present in the OCR text; never invent values.
- "confidence" must be between 0.0 and 1.0.`;

@Injectable()
export class StudentIdOcrService {
  private readonly logger = new Logger(StudentIdOcrService.name);

  constructor(private readonly configService: ConfigService) {}

  isBodhanConfigured(): boolean {
    const apiKey = this.configService.get<string>("bodhan.apiKey", "").trim();
    return apiKey.length > 0;
  }

  /**
   * Sends a Student ID card image buffer to Bodhan AI's `indic-ocr` API,
   * extracts reading-ordered Markdown text, and parses structured student fields
   * using the configured LLM (with a deterministic heuristic fallback).
   *
   * Never throws on upstream OCR failures so registration & manual review remain unblocked.
   */
  async extractFromImage(
    buffer: Buffer,
    mimeType: string,
  ): Promise<StudentIdOcrSnapshot> {
    const extractedAt = new Date().toISOString();
    const apiKey = this.configService.get<string>("bodhan.apiKey", "").trim();
    const baseUrl = this.configService
      .get<string>("bodhan.baseUrl", "https://api.bodhan.ai")
      .replace(/\/+$/, "");
    const completionsUrl =
      this.configService.get<string>("bodhan.completionsUrl", "").trim() ||
      resolveBodhanCompletionsUrl(baseUrl);
    const model = this.configService.get<string>("bodhan.model", "indic-ocr");
    const timeoutMs = this.configService.get<number>("bodhan.timeoutMs", 30000);

    if (!apiKey) {
      return {
        status: "unavailable",
        provider: "bodhan-indic-ocr",
        parser: "none",
        rawText: null,
        extracted: null,
        warnings: [
          "Automatic OCR is not configured on this server; a Super Admin will review your ID card manually.",
        ],
        matchSummary: null,
        extractedAt,
      };
    }

    let rawText = "";
    try {
      const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;
      const response = await axios.post<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        completionsUrl,
        {
          model,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
          table_format: "markdown",
          max_tokens: 2048,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: timeoutMs,
        },
      );

      rawText = (response.data?.choices?.[0]?.message?.content ?? "")
        .trim()
        .slice(0, 8000);
    } catch (err) {
      const axiosErr = err as AxiosError;
      const status = axiosErr?.response?.status;
      const detail = axiosErr?.response?.data
        ? JSON.stringify(axiosErr.response.data).slice(0, 300)
        : err instanceof Error
          ? err.message
          : String(err);
      this.logger.warn(
        `Bodhan indic-ocr request failed (${completionsUrl}${status ? `, HTTP ${status}` : ""}): ${detail}`,
      );
      return {
        status: "failed",
        provider: "bodhan-indic-ocr",
        parser: "none",
        rawText: null,
        extracted: null,
        warnings: [
          "Could not automatically read text from the ID card right now. Your photo was saved and will be reviewed manually.",
        ],
        matchSummary: null,
        extractedAt,
      };
    }

    const meaningfulLength = rawText.replace(/[\s\p{P}\p{S}]+/gu, "").length;
    if (meaningfulLength < 15) {
      return {
        status: "unreadable",
        provider: "bodhan-indic-ocr",
        parser: "none",
        rawText: rawText || null,
        extracted: null,
        warnings: [
          "The uploaded photo appears blurry or unreadable. Please retake a clear, well-lit photo showing all four corners of your Student ID card.",
        ],
        matchSummary: null,
        extractedAt,
      };
    }

    let parser: "llm" | "heuristic" = "heuristic";
    let extracted = await this.parseWithLlm(rawText);
    if (extracted) {
      parser = "llm";
    } else {
      extracted = this.parseHeuristically(rawText);
    }

    const warnings = this.deriveWarnings(extracted, rawText);

    return {
      status: "success",
      provider: "bodhan-indic-ocr",
      parser,
      rawText,
      extracted,
      warnings,
      matchSummary: null,
      extractedAt,
    };
  }

  /**
   * Computes a field-by-field similarity scorecard comparing the student's submitted
   * profile details against both structured OCR fields and the raw OCR Markdown text.
   */
  buildMatchSummary(
    profile: StudentProfileMatchInput,
    snapshot: StudentIdOcrSnapshot | null | undefined,
  ): StudentIdMatchSummary {
    const rawText = snapshot?.rawText ?? "";
    const extracted = snapshot?.extracted ?? null;

    if (!rawText) {
      const emptyField = (val?: string | null): FieldMatchDetail => ({
        status: "missing",
        score: 0,
        profileValue: val?.trim() || null,
        ocrValue: null,
      });
      return {
        overall: "unverified",
        overallScore: 0,
        name: emptyField(profile.name),
        course: emptyField(profile.courseName),
        college: emptyField(profile.collegeName),
        university: profile.universityName?.trim()
          ? emptyField(profile.universityName)
          : null,
      };
    }

    const name = this.compareField(profile.name, extracted?.studentName, rawText);
    const college = this.compareField(
      profile.collegeName,
      extracted?.collegeName,
      rawText,
    );
    const course = this.compareField(
      profile.courseName,
      extracted?.courseName,
      rawText,
    );
    const university = profile.universityName?.trim()
      ? this.compareField(
          profile.universityName,
          extracted?.universityName,
          rawText,
        )
      : null;

    const weightedParts: Array<{ score: number; weight: number }> = [
      { score: name.score, weight: 0.4 },
      { score: college.score, weight: 0.35 },
      { score: course.score, weight: 0.25 },
    ];
    if (university) {
      weightedParts.push({ score: university.score, weight: 0.15 });
    }
    const totalWeight = weightedParts.reduce((s, p) => s + p.weight, 0);
    const overallScore = Number(
      (
        weightedParts.reduce((s, p) => s + p.score * p.weight, 0) / totalWeight
      ).toFixed(2),
    );

    let overall: StudentIdMatchSummary["overall"] = "low";
    if (overallScore >= 0.75) overall = "high";
    else if (overallScore >= 0.45) overall = "medium";

    return {
      overall,
      overallScore,
      name,
      course,
      college,
      university,
    };
  }

  /**
   * Sends a Farmer ID card image buffer to Bodhan AI's `indic-ocr` API,
   * extracts reading-ordered Markdown text, and parses structured farmer fields
   * using the configured LLM (with a deterministic heuristic fallback).
   *
   * Never throws on upstream OCR failures so registration & manual review remain unblocked.
   */
  async extractFarmerIdFromImage(
    buffer: Buffer,
    mimeType: string,
  ): Promise<FarmerIdOcrSnapshot> {
    const extractedAt = new Date().toISOString();
    const apiKey = this.configService.get<string>("bodhan.apiKey", "").trim();
    const baseUrl = this.configService
      .get<string>("bodhan.baseUrl", "https://api.bodhan.ai")
      .replace(/\/+$/, "");
    const completionsUrl =
      this.configService.get<string>("bodhan.completionsUrl", "").trim() ||
      resolveBodhanCompletionsUrl(baseUrl);
    const model = this.configService.get<string>("bodhan.model", "indic-ocr");
    const timeoutMs = this.configService.get<number>("bodhan.timeoutMs", 30000);

    if (!apiKey) {
      return {
        status: "unavailable",
        provider: "bodhan-indic-ocr",
        parser: "none",
        rawText: null,
        extracted: null,
        warnings: [
          "Automatic OCR is not configured on this server; a Super Admin will review your Farmer ID card manually.",
        ],
        matchSummary: null,
        extractedAt,
      };
    }

    let rawText = "";
    try {
      const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;
      const response = await axios.post<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        completionsUrl,
        {
          model,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
          table_format: "markdown",
          max_tokens: 2048,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: timeoutMs,
        },
      );

      rawText = (response.data?.choices?.[0]?.message?.content ?? "")
        .trim()
        .slice(0, 8000);
    } catch (err) {
      const axiosErr = err as AxiosError;
      const status = axiosErr?.response?.status;
      const detail = axiosErr?.response?.data
        ? JSON.stringify(axiosErr.response.data).slice(0, 300)
        : err instanceof Error
          ? err.message
          : String(err);
      this.logger.warn(
        `Bodhan indic-ocr Farmer ID request failed (${completionsUrl}${status ? `, HTTP ${status}` : ""}): ${detail}`,
      );
      return {
        status: "failed",
        provider: "bodhan-indic-ocr",
        parser: "none",
        rawText: null,
        extracted: null,
        warnings: [
          "Could not automatically read text from the Farmer ID card right now. Your photo was saved and will be reviewed manually.",
        ],
        matchSummary: null,
        extractedAt,
      };
    }

    const meaningfulLength = rawText.replace(/[\s\p{P}\p{S}]+/gu, "").length;
    if (meaningfulLength < 15) {
      return {
        status: "unreadable",
        provider: "bodhan-indic-ocr",
        parser: "none",
        rawText: rawText || null,
        extracted: null,
        warnings: [
          "The uploaded photo appears blurry or unreadable. Please retake a clear, well-lit photo showing all four corners of your Farmer ID card.",
        ],
        matchSummary: null,
        extractedAt,
      };
    }

    let parser: "llm" | "heuristic" = "heuristic";
    let extracted = await this.parseFarmerWithLlm(rawText);
    if (extracted) {
      parser = "llm";
    } else {
      extracted = this.parseFarmerHeuristically(rawText);
    }

    const warnings = this.deriveFarmerWarnings(extracted, rawText);

    return {
      status: "success",
      provider: "bodhan-indic-ocr",
      parser,
      rawText,
      extracted,
      warnings,
      matchSummary: null,
      extractedAt,
    };
  }

  /**
   * Computes a field-by-field similarity scorecard comparing the farmer's submitted
   * profile details (Farmer ID number, name, location) against OCR output.
   */
  buildFarmerMatchSummary(
    profile: FarmerProfileMatchInput,
    snapshot: FarmerIdOcrSnapshot | null | undefined,
  ): FarmerIdMatchSummary {
    const rawText = snapshot?.rawText ?? "";
    const extracted = snapshot?.extracted ?? null;

    if (!rawText) {
      const emptyField = (val?: string | null): FieldMatchDetail => ({
        status: "missing",
        score: 0,
        profileValue: val?.trim() || null,
        ocrValue: null,
      });
      return {
        overall: "unverified",
        overallScore: 0,
        farmerIdNumber: emptyField(profile.farmerIdNumber),
        name: emptyField(profile.name),
        district: profile.district?.trim() ? emptyField(profile.district) : null,
        state: profile.state?.trim() ? emptyField(profile.state) : null,
        village: profile.village?.trim() ? emptyField(profile.village) : null,
      };
    }

    const farmerIdNumber = this.compareIdentifierField(
      profile.farmerIdNumber,
      extracted?.farmerIdNumber,
      rawText,
    );
    const name = this.compareField(profile.name, extracted?.farmerName, rawText);
    const district = profile.district?.trim()
      ? this.compareField(profile.district, extracted?.district, rawText)
      : null;
    const state = profile.state?.trim()
      ? this.compareField(profile.state, extracted?.state, rawText)
      : null;
    const village = profile.village?.trim()
      ? this.compareField(profile.village, extracted?.village, rawText)
      : null;

    const weightedParts: Array<{ score: number; weight: number }> = [
      { score: farmerIdNumber.score, weight: 0.45 },
      { score: name.score, weight: 0.35 },
    ];
    if (district) weightedParts.push({ score: district.score, weight: 0.1 });
    if (state) weightedParts.push({ score: state.score, weight: 0.05 });
    if (village) weightedParts.push({ score: village.score, weight: 0.05 });

    const totalWeight = weightedParts.reduce((s, p) => s + p.weight, 0);
    const overallScore = Number(
      (
        weightedParts.reduce((s, p) => s + p.score * p.weight, 0) / totalWeight
      ).toFixed(2),
    );

    let overall: FarmerIdMatchSummary["overall"] = "low";
    if (overallScore >= 0.75) overall = "high";
    else if (overallScore >= 0.45) overall = "medium";

    return {
      overall,
      overallScore,
      farmerIdNumber,
      name,
      district,
      state,
      village,
    };
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private async parseWithLlm(
    rawText: string,
  ): Promise<StudentIdExtractedFields | null> {
    const baseUrl = this.configService.get<string>("llm.baseUrl", "").trim();
    const apiKey = this.configService.get<string>("llm.apiKey", "").trim();
    const model = this.configService.get<string>("llm.model", "").trim();
    if (!baseUrl || !apiKey || !model) {
      return null;
    }

    try {
      const res = await axios.post<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
        {
          model,
          messages: [
            { role: "system", content: STUDENT_ID_PARSE_SYSTEM_PROMPT },
            { role: "user", content: `OCR Text:\n${rawText.slice(0, 4000)}` },
          ],
          temperature: 0,
          max_tokens: 400,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: 15_000,
        },
      );

      const content = res.data?.choices?.[0]?.message?.content?.trim() ?? "";
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;

      return {
        isStudentIdCard:
          typeof parsed.isStudentIdCard === "boolean"
            ? parsed.isStudentIdCard
            : null,
        studentName: this.cleanString(parsed.studentName),
        rollNumber: this.cleanString(parsed.rollNumber),
        courseName: this.cleanString(parsed.courseName),
        collegeName: this.cleanString(parsed.collegeName),
        universityName: this.cleanString(parsed.universityName),
        validUntil: this.cleanString(parsed.validUntil),
        confidence:
          typeof parsed.confidence === "number" &&
          Number.isFinite(parsed.confidence)
            ? Math.max(0, Math.min(1, parsed.confidence))
            : null,
      };
    } catch (err) {
      this.logger.warn(
        `LLM structured parsing for Student ID failed, falling back to heuristics: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /**
   * Deterministic label-based fallback parser used when the text LLM is unavailable.
   */
  parseHeuristically(rawText: string): StudentIdExtractedFields {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[#*\->|\s]+/, "").trim())
      .filter(Boolean);

    const findByLabel = (patterns: RegExp[]): string | null => {
      for (const line of lines) {
        for (const regex of patterns) {
          const m = line.match(regex);
          if (m && m[1]?.trim()) {
            return m[1].trim().replace(/[|]+$/, "").trim();
          }
        }
      }
      return null;
    };

    const studentName = findByLabel([
      /^(?:student(?:'s)?\s+)?name\s*[:\-]\s*(.+)$/i,
      /^name\s+of\s+(?:the\s+)?student\s*[:\-]\s*(.+)$/i,
    ]);
    const rollNumber = findByLabel([
      /^(?:roll|reg(?:istration)?|enroll(?:ment)?|adm(?:ission)?|id|student\s+id)\s*(?:no\.?|number|#)?\s*[:\-]\s*([A-Z0-9\-\/]+)/i,
    ]);
    const courseName = findByLabel([
      /^(?:course|programme|program|degree|class|branch)\s*[:\-]\s*(.+)$/i,
    ]);
    const collegeName =
      findByLabel([/^(?:college|institute|institution)\s*[:\-]\s*(.+)$/i]) ??
      lines.find((l) => /\b(college|institute|vidyalaya|mahavidyalaya)\b/i.test(l)) ??
      null;
    const universityName =
      findByLabel([/^university\s*[:\-]\s*(.+)$/i]) ??
      lines.find((l) => /\b(university|vishwavidyalaya)\b/i.test(l)) ??
      null;
    const validUntil = findByLabel([
      /^(?:valid\s*(?:upto|up\s*to|till|thru|through)?|validity|session|batch)\s*[:\-]\s*(.+)$/i,
    ]);

    const lower = rawText.toLowerCase();
    const looksNonStudent =
      lower.includes("unique identification authority") ||
      lower.includes("income tax department") ||
      lower.includes("permanent account number");
    const looksStudent =
      /\b(student|identity card|id card|college|university|roll\s*no|enrollment|admission|b\.?sc|m\.?sc|ph\.?d|diploma|agriculture)\b/i.test(
        rawText,
      );

    return {
      isStudentIdCard: looksNonStudent ? false : looksStudent ? true : null,
      studentName,
      rollNumber,
      courseName,
      collegeName,
      universityName,
      validUntil,
      confidence: null,
    };
  }

  private deriveWarnings(
    extracted: StudentIdExtractedFields,
    rawText: string,
  ): string[] {
    const warnings: string[] = [];
    if (extracted.isStudentIdCard === false) {
      warnings.push(
        "This image does not appear to be a valid college or university Student ID card. Please upload your official Student ID card.",
      );
    }

    if (extracted.validUntil) {
      const years = extracted.validUntil.match(/\b(20\d{2})\b/g);
      if (years && years.length > 0) {
        const maxYear = Math.max(...years.map((y) => parseInt(y, 10)));
        const currentYear = new Date().getFullYear();
        if (maxYear < currentYear) {
          warnings.push(
            `The Student ID card validity appears expired (${extracted.validUntil}).`,
          );
        }
      }
    }

    if (
      !extracted.studentName &&
      !extracted.collegeName &&
      rawText.length < 40
    ) {
      warnings.push(
        "Very little readable text was detected on the ID card. Consider uploading a sharper photo.",
      );
    }

    return warnings;
  }

  private compareField(
    profileRaw: string | null | undefined,
    ocrField: string | null | undefined,
    rawText: string,
  ): FieldMatchDetail {
    const profileValue = profileRaw?.trim() || null;
    const ocrValue = ocrField?.trim() || null;
    if (!profileValue) {
      return { status: "missing", score: 0, profileValue: null, ocrValue };
    }

    const fieldScore = ocrValue
      ? this.tokenOverlapScore(profileValue, ocrValue)
      : 0;
    const rawScore = this.presenceInRawTextScore(profileValue, rawText);
    const score = Number(Math.max(fieldScore, rawScore).toFixed(2));

    let status: FieldMatchState = "mismatch";
    if (score >= 0.75) status = "match";
    else if (score >= 0.4) status = "partial";

    return { status, score, profileValue, ocrValue };
  }

  private tokenize(input: string): string[] {
    const base = input
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    const distinctive = base.filter((t) => !GENERIC_INSTITUTION_WORDS.has(t));
    return distinctive.length > 0 ? distinctive : base;
  }

  private tokenOverlapScore(a: string, b: string): number {
    const normA = a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const normB = b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (!normA || !normB) return 0;
    if (normA === normB || normB.includes(normA) || normA.includes(normB)) {
      return 1;
    }

    const tokensA = this.tokenize(a);
    const tokensB = this.tokenize(b);
    if (tokensA.length === 0 || tokensB.length === 0) return 0;

    let matched = 0;
    for (const ta of tokensA) {
      if (
        tokensB.some(
          (tb) => tb === ta || (ta.length >= 4 && (tb.startsWith(ta) || ta.startsWith(tb))),
        )
      ) {
        matched += 1;
      }
    }
    return matched / tokensA.length;
  }

  private presenceInRawTextScore(profileValue: string, rawText: string): number {
    const normProfile = profileValue
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
    const normRaw = rawText.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (!normProfile || !normRaw) return 0;
    if (normRaw.includes(normProfile)) return 1;

    const tokens = this.tokenize(profileValue);
    if (tokens.length === 0) return 0;
    const rawTokens = new Set(this.tokenize(rawText));
    let hits = 0;
    for (const token of tokens) {
      if (
        rawTokens.has(token) ||
        (token.length >= 4 && normRaw.includes(token))
      ) {
        hits += 1;
      }
    }
    return hits / tokens.length;
  }

  private cleanString(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 255) : null;
  }

  private async parseFarmerWithLlm(
    rawText: string,
  ): Promise<FarmerIdExtractedFields | null> {
    const baseUrl = this.configService.get<string>("llm.baseUrl", "").trim();
    const apiKey = this.configService.get<string>("llm.apiKey", "").trim();
    const model = this.configService.get<string>("llm.model", "").trim();
    if (!baseUrl || !apiKey || !model) {
      return null;
    }

    try {
      const res = await axios.post<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
        {
          model,
          messages: [
            { role: "system", content: FARMER_ID_PARSE_SYSTEM_PROMPT },
            { role: "user", content: `OCR Text:\n${rawText.slice(0, 4000)}` },
          ],
          temperature: 0,
          max_tokens: 400,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: 15_000,
        },
      );

      const content = res.data?.choices?.[0]?.message?.content?.trim() ?? "";
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;

      const rawId = this.cleanString(parsed.farmerIdNumber);
      return {
        isFarmerIdCard:
          typeof parsed.isFarmerIdCard === "boolean"
            ? parsed.isFarmerIdCard
            : null,
        farmerName: this.cleanString(parsed.farmerName),
        farmerIdNumber: rawId ? rawId.replace(/\s+/g, "").toUpperCase() : null,
        village: this.cleanString(parsed.village),
        district: this.cleanString(parsed.district),
        state: this.cleanString(parsed.state),
        confidence:
          typeof parsed.confidence === "number" &&
          Number.isFinite(parsed.confidence)
            ? Math.max(0, Math.min(1, parsed.confidence))
            : null,
      };
    } catch (err) {
      this.logger.warn(
        `LLM structured parsing for Farmer ID failed, falling back to heuristics: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /**
   * Deterministic label-based fallback parser for Farmer ID cards used when the text LLM is unavailable.
   */
  parseFarmerHeuristically(rawText: string): FarmerIdExtractedFields {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[#*\->|\s]+/, "").trim())
      .filter(Boolean);

    const findByLabel = (patterns: RegExp[]): string | null => {
      for (const line of lines) {
        for (const regex of patterns) {
          const m = line.match(regex);
          if (m && m[1]?.trim()) {
            return m[1].trim().replace(/[|]+$/, "").trim();
          }
        }
      }
      return null;
    };

    const farmerName = findByLabel([
      /^(?:farmer(?:'s)?|beneficiary(?:'s)?|holder(?:'s)?)\s+name\s*[:\-]\s*(.+)$/i,
      /^name\s+of\s+(?:the\s+)?farmer\s*[:\-]\s*(.+)$/i,
      /^name\s*[:\-]\s*(.+)$/i,
    ]);

    const labeledId = findByLabel([
      /^(?:farmer|kisan|agristack|agri\s*stack|pm[\s-]*kisan|registration|reg\.?)\s*(?:id|no\.?|number|#)?\s*[:\-]\s*([A-Z0-9][A-Z0-9\s\-]{4,28})/i,
    ]);
    let farmerIdNumber = labeledId
      ? labeledId.replace(/\s+/g, "").toUpperCase()
      : null;

    // Fallback: detect standalone 11-digit AgriStack Farmer ID (avoiding 10-digit mobile / 12-digit Aadhaar).
    if (!farmerIdNumber) {
      const elevenDigit = rawText.match(/(?<!\d)(\d{11})(?!\d)/);
      if (elevenDigit?.[1]) {
        farmerIdNumber = elevenDigit[1];
      }
    }

    const village = findByLabel([
      /^(?:village|gram|gaon|vill\.?)\s*[:\-]\s*(.+)$/i,
    ]);
    const district = findByLabel([/^(?:district|dist\.?|jila|zilla)\s*[:\-]\s*(.+)$/i]);
    const state = findByLabel([/^(?:state|rajya)\s*[:\-]\s*(.+)$/i]);

    const lower = rawText.toLowerCase();
    const looksNonFarmer =
      lower.includes("income tax department") ||
      lower.includes("permanent account number") ||
      lower.includes("driving licence") ||
      lower.includes("driving license") ||
      lower.includes("student identity card") ||
      lower.includes("student id card");
    const looksFarmer =
      /\b(farmer|kisan|krishi|agristack|agri\s*stack|pm[\s-]*kisan|agriculture|khet|kcc|farmer\s*id|farmer\s*registry)\b/i.test(
        rawText,
      );

    return {
      isFarmerIdCard: looksNonFarmer ? false : looksFarmer ? true : null,
      farmerName,
      farmerIdNumber,
      village,
      district,
      state,
      confidence: null,
    };
  }

  private deriveFarmerWarnings(
    extracted: FarmerIdExtractedFields,
    rawText: string,
  ): string[] {
    const warnings: string[] = [];
    if (extracted.isFarmerIdCard === false) {
      warnings.push(
        "This image does not appear to be a valid Farmer ID / Kisan card. Please upload your official Farmer ID card.",
      );
    }
    if (
      !extracted.farmerName &&
      !extracted.farmerIdNumber &&
      rawText.length < 40
    ) {
      warnings.push(
        "Very little readable text was detected on the Farmer ID card. Consider uploading a sharper photo.",
      );
    }
    return warnings;
  }

  private compareIdentifierField(
    profileRaw: string | null | undefined,
    ocrField: string | null | undefined,
    rawText: string,
  ): FieldMatchDetail {
    const profileValue = profileRaw?.trim() || null;
    const ocrValue = ocrField?.trim() || null;
    if (!profileValue) {
      return { status: "missing", score: 0, profileValue: null, ocrValue };
    }

    const normProfile = profileValue.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const normOcr = (ocrValue ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const normRaw = rawText.toUpperCase().replace(/[^A-Z0-9]/g, "");

    let score = 0;
    if (normProfile && normOcr && normProfile === normOcr) {
      score = 1;
    } else if (normProfile && normRaw.includes(normProfile)) {
      score = 1;
    } else if (
      normProfile.length >= 6 &&
      normOcr.length >= 6 &&
      (normOcr.includes(normProfile) || normProfile.includes(normOcr))
    ) {
      score = 0.85;
    } else if (normProfile.length >= 6 && normOcr.length >= 6) {
      // Allow up to ~20% single-char OCR misreads (e.g. 0/O, 1/I, 5/S) as partial match.
      const maxLen = Math.max(normProfile.length, normOcr.length);
      const minLen = Math.min(normProfile.length, normOcr.length);
      let same = 0;
      for (let i = 0; i < minLen; i++) {
        if (normProfile[i] === normOcr[i]) same++;
      }
      const ratio = same / maxLen;
      if (ratio >= 0.75) score = Number(ratio.toFixed(2));
      else if (ratio >= 0.5) score = 0.45;
    }

    let status: FieldMatchState = "mismatch";
    if (score >= 0.85) status = "match";
    else if (score >= 0.45) status = "partial";

    return { status, score, profileValue, ocrValue };
  }
}
