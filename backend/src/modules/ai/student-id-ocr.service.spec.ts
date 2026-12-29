import axios from "axios";
import { ConfigService } from "@nestjs/config";
import { StudentIdOcrService } from "./student-id-ocr.service";
import { resolveBodhanCompletionsUrl } from "../../config/bodhan.config";

jest.mock("axios");
const mockedAxios = axios as jest.Mocked<typeof axios>;

function createConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: jest.fn((key: string, defaultVal?: unknown) =>
      key in values ? values[key] : defaultVal,
    ),
  } as unknown as ConfigService;
}

describe("StudentIdOcrService", () => {
  const sampleBuffer = Buffer.from("fake-jpeg-bytes");

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns status=unavailable when BODHAN_API_KEY is not configured", async () => {
    const service = new StudentIdOcrService(createConfig({ "bodhan.apiKey": "" }));
    const result = await service.extractFromImage(sampleBuffer, "image/jpeg");

    expect(result.status).toBe("unavailable");
    expect(result.rawText).toBeNull();
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it("calls Bodhan indic-ocr and parses structured fields with LLM when configured", async () => {
    const config = createConfig({
      "bodhan.apiKey": "bodhan-secret",
      "bodhan.baseUrl": "https://api.bodhan.ai",
      "bodhan.model": "indic-ocr",
      "bodhan.timeoutMs": 30000,
      "llm.baseUrl": "http://vm:8000/v1",
      "llm.apiKey": "llm-secret",
      "llm.model": "gemma-test",
    });
    const service = new StudentIdOcrService(config);

    mockedAxios.post
      .mockResolvedValueOnce({
        data: {
          choices: [
            {
              message: {
                content:
                  "PUNJAB AGRICULTURAL UNIVERSITY\nCollege of Agriculture, Ludhiana\nSTUDENT ID CARD\nName: Rishabh Shukla\nRoll No: 2023AGR042\nCourse: B.Sc (Hons) Agriculture\nValid Upto: 2028",
              },
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  isStudentIdCard: true,
                  studentName: "Rishabh Shukla",
                  rollNumber: "2023AGR042",
                  courseName: "B.Sc (Hons) Agriculture",
                  collegeName: "College of Agriculture, Ludhiana",
                  universityName: "Punjab Agricultural University",
                  validUntil: "2028",
                  confidence: 0.94,
                }),
              },
            },
          ],
        },
      });

    const result = await service.extractFromImage(sampleBuffer, "image/jpeg");

    expect(mockedAxios.post).toHaveBeenCalledTimes(2);
    expect(mockedAxios.post.mock.calls[0][0]).toBe(
      "https://api.bodhan.ai/v1/chat/completions",
    );
    expect((mockedAxios.post.mock.calls[0][1] as any).model).toBe("indic-ocr");
    expect(result.status).toBe("success");
    expect(result.parser).toBe("llm");
    expect(result.extracted?.studentName).toBe("Rishabh Shukla");
    expect(result.extracted?.rollNumber).toBe("2023AGR042");
    expect(result.warnings).toEqual([]);
  });

  it("falls back to heuristic parsing when LLM is not configured and flags expired cards", async () => {
    const config = createConfig({
      "bodhan.apiKey": "bodhan-secret",
      "bodhan.baseUrl": "https://api.bodhan.ai",
      "bodhan.model": "indic-ocr",
      "bodhan.timeoutMs": 30000,
    });
    const service = new StudentIdOcrService(config);

    mockedAxios.post.mockResolvedValueOnce({
      data: {
        choices: [
          {
            message: {
              content:
                "College: Govind Ballabh Pant Agriculture College\nUniversity: GBPUAT Pantnagar\nStudent Name: Asha Devi\nRoll No: AG-991\nCourse: B.Sc. Agriculture\nValid Upto: 2022",
            },
          },
        ],
      },
    });

    const result = await service.extractFromImage(sampleBuffer, "image/png");

    expect(result.status).toBe("success");
    expect(result.parser).toBe("heuristic");
    expect(result.extracted?.studentName).toBe("Asha Devi");
    expect(result.extracted?.rollNumber).toBe("AG-991");
    expect(result.extracted?.courseName).toBe("B.Sc. Agriculture");
    expect(result.extracted?.collegeName).toBe(
      "Govind Ballabh Pant Agriculture College",
    );
    expect(result.warnings.some((w) => w.includes("expired"))).toBe(true);
  });

  it("marks near-empty OCR output as unreadable", async () => {
    const service = new StudentIdOcrService(
      createConfig({ "bodhan.apiKey": "bodhan-secret" }),
    );
    mockedAxios.post.mockResolvedValueOnce({
      data: { choices: [{ message: { content: "  ...  " } }] },
    });

    const result = await service.extractFromImage(sampleBuffer, "image/jpeg");

    expect(result.status).toBe("unreadable");
    expect(result.warnings[0]).toContain("blurry or unreadable");
  });

  it("handles Bodhan network errors gracefully without throwing", async () => {
    const service = new StudentIdOcrService(
      createConfig({ "bodhan.apiKey": "bodhan-secret" }),
    );
    mockedAxios.post.mockRejectedValueOnce(new Error("timeout exceeded"));

    const result = await service.extractFromImage(sampleBuffer, "image/jpeg");

    expect(result.status).toBe("failed");
    expect(result.rawText).toBeNull();
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it("normalises BODHAN_BASE_URL variants to /v1/chat/completions", () => {
    expect(resolveBodhanCompletionsUrl("https://api.bodhan.ai")).toBe(
      "https://api.bodhan.ai/v1/chat/completions",
    );
    expect(resolveBodhanCompletionsUrl("https://api.bodhan.ai/v1")).toBe(
      "https://api.bodhan.ai/v1/chat/completions",
    );
    expect(resolveBodhanCompletionsUrl("https://api.bodhan.ai/v1/chat")).toBe(
      "https://api.bodhan.ai/v1/chat/completions",
    );
    expect(
      resolveBodhanCompletionsUrl("https://api.bodhan.ai/v1/chat/completions"),
    ).toBe("https://api.bodhan.ai/v1/chat/completions");
  });

  describe("buildMatchSummary", () => {
    const service = new StudentIdOcrService(createConfig({}));

    it("computes high match for matching profile fields even with punctuation/honours variations", () => {
      const summary = service.buildMatchSummary(
        {
          name: "Rishabh Shukla",
          courseName: "B.Sc. Agriculture",
          collegeName: "College of Agriculture Ludhiana",
          universityName: "Punjab Agricultural University",
        },
        {
          status: "success",
          provider: "bodhan-indic-ocr",
          parser: "llm",
          rawText:
            "PUNJAB AGRICULTURAL UNIVERSITY\nCollege of Agriculture, Ludhiana\nRISHABH SHUKLA\nB.Sc (Hons.) Agriculture",
          extracted: {
            isStudentIdCard: true,
            studentName: "RISHABH SHUKLA",
            rollNumber: "2023AGR042",
            courseName: "B.Sc (Hons.) Agriculture",
            collegeName: "College of Agriculture, Ludhiana",
            universityName: "Punjab Agricultural University",
            validUntil: "2028",
            confidence: 0.95,
          },
          warnings: [],
          matchSummary: null,
          extractedAt: new Date().toISOString(),
        },
      );

      expect(summary.overall).toBe("high");
      expect(summary.name.status).toBe("match");
      expect(summary.course.status).toBe("match");
      expect(summary.college.status).toBe("match");
      expect(summary.university?.status).toBe("match");
    });

    it("computes low match when profile details do not match ID card", () => {
      const summary = service.buildMatchSummary(
        {
          name: "Vikram Singh",
          courseName: "Ph.D. Agronomy",
          collegeName: "Different College",
        },
        {
          status: "success",
          provider: "bodhan-indic-ocr",
          parser: "heuristic",
          rawText: "Ramesh Kumar\nCollege of Horticulture, Solan\nB.Sc. Forestry",
          extracted: {
            isStudentIdCard: true,
            studentName: "Ramesh Kumar",
            rollNumber: null,
            courseName: "B.Sc. Forestry",
            collegeName: "College of Horticulture, Solan",
            universityName: null,
            validUntil: null,
            confidence: null,
          },
          warnings: [],
          matchSummary: null,
          extractedAt: new Date().toISOString(),
        },
      );

      expect(summary.overall).toBe("low");
      expect(summary.name.status).toBe("mismatch");
      expect(summary.college.status).toBe("mismatch");
    });
  });

  describe("parseFarmerHeuristically & buildFarmerMatchSummary", () => {
    const service = new StudentIdOcrService(createConfig({}));

    it("extracts 11-digit AgriStack Farmer ID, name, and location heuristically", () => {
      const raw = [
        "AGRISTACK FARMER REGISTRY - KISAN ID CARD",
        "Farmer Name: Ramesh Kumar Verma",
        "Farmer ID: 98765432109",
        "Village: Rampur",
        "District: Ludhiana",
        "State: Punjab",
      ].join("\n");

      const parsed = service.parseFarmerHeuristically(raw);
      expect(parsed.isFarmerIdCard).toBe(true);
      expect(parsed.farmerName).toBe("Ramesh Kumar Verma");
      expect(parsed.farmerIdNumber).toBe("98765432109");
      expect(parsed.village).toBe("Rampur");
      expect(parsed.district).toBe("Ludhiana");
      expect(parsed.state).toBe("Punjab");
    });

    it("computes high match when Farmer ID number, name, and district match", () => {
      const summary = service.buildFarmerMatchSummary(
        {
          name: "Ramesh Kumar Verma",
          farmerIdNumber: "9876 5432 109",
          district: "Ludhiana",
          state: "Punjab",
          village: "Rampur",
        },
        {
          status: "success",
          provider: "bodhan-indic-ocr",
          parser: "llm",
          rawText:
            "AGRISTACK FARMER ID\nFarmer Name: RAMESH KUMAR VERMA\nFarmer ID: 98765432109\nVillage: Rampur\nDistrict: Ludhiana\nState: Punjab",
          extracted: {
            isFarmerIdCard: true,
            farmerName: "RAMESH KUMAR VERMA",
            farmerIdNumber: "98765432109",
            village: "Rampur",
            district: "Ludhiana",
            state: "Punjab",
            confidence: 0.96,
          },
          warnings: [],
          matchSummary: null,
          extractedAt: new Date().toISOString(),
        },
      );

      expect(summary.overall).toBe("high");
      expect(summary.farmerIdNumber.status).toBe("match");
      expect(summary.name.status).toBe("match");
      expect(summary.district?.status).toBe("match");
      expect(summary.state?.status).toBe("match");
    });

    it("computes low match when Farmer ID number and name mismatch", () => {
      const summary = service.buildFarmerMatchSummary(
        {
          name: "Suresh Patel",
          farmerIdNumber: "11122233344",
          district: "Anand",
          state: "Gujarat",
        },
        {
          status: "success",
          provider: "bodhan-indic-ocr",
          parser: "heuristic",
          rawText: "Kisan Card\nFarmer Name: Ramesh Kumar\nFarmer ID: 98765432109\nDistrict: Ludhiana",
          extracted: {
            isFarmerIdCard: true,
            farmerName: "Ramesh Kumar",
            farmerIdNumber: "98765432109",
            village: null,
            district: "Ludhiana",
            state: null,
            confidence: null,
          },
          warnings: [],
          matchSummary: null,
          extractedAt: new Date().toISOString(),
        },
      );

      expect(summary.overall).toBe("low");
      expect(summary.farmerIdNumber.status).toBe("mismatch");
      expect(summary.name.status).toBe("mismatch");
    });
  });
});
