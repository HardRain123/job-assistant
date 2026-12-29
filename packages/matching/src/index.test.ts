import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_POLICY,
  type Job,
  type ProviderConfig,
  type Resume,
} from "../../contracts/src/index.ts";
import { assessJob, evaluateGates } from "./index.ts";

const job: Job = {
  id: "job",
  source: "official",
  sourceId: "s",
  sourceJobId: "j",
  url: "https://example.test",
  company: "Example",
  companyAliases: [],
  industry: "Software",
  title: "Engineer",
  location: "上海",
  remote: false,
  salaryMin: 25000,
  salaryMax: 35000,
  salaryMonths: 12,
  experienceMin: 3,
  description: "Build TypeScript services",
  skills: ["TypeScript"],
  education: null,
  firstSeen: "",
  lastSeen: "",
  contentHash: "",
  status: "active",
};
const resume: Resume = {
  id: "resume",
  name: "Anonymous",
  text: "Built TypeScript services",
  skills: ["TypeScript"],
  years: 5,
  attachmentName: null,
  createdAt: "",
};
const provider = (id: string, priority: number): ProviderConfig => ({
  id,
  name: id,
  kind: "openai-compatible",
  baseUrl: `https://${id}.example/v1`,
  model: "m",
  protocol: "chat-completions",
  enabled: true,
  priority,
  timeoutMs: 1000,
});
const dimensions = Object.fromEntries(
  [
    "skills",
    "responsibilities",
    "experience",
    "qualifications",
    "preferences",
  ].map((key) => [key, { score: 90, evidence: "TypeScript services" }]),
);

test("现有保险排除覆盖软件公司的明确保险项目，福利和过往经验不作为项目证据", () => {
  const policy = { ...DEFAULT_POLICY, excludedIndustries: ["保险"] };
  const status = (description: string, title = "Java开发工程师") => evaluateGates({ ...job, title, description, industry: "计算机软件" }, resume, policy).find((g) => g.field === "industry");
  for (const text of ["AgentScope 保险全栈-智能体Agent开发工程师", "项目行业：保险，负责Java开发", "负责保险业务系统的开发和维护", "驻场保险公司开发智能体", "负责保险项目开发以及非保险平台维护"]) {
    assert.equal(status(text)?.status, "fail", text);
    assert.match(status(text)!.reason, /已有保险排除/);
  }
  assert.equal(status("负责Java微服务研发", "保险Java后端开发工程师")?.status, "fail");
  for (const text of ["福利：五险一金、商业保险、年度体检", "有保险项目经验者优先，负责通用平台开发", "有参与保险项目开发经验者优先，负责通用平台开发", "参与过保险项目者优先", "不涉及保险项目，负责Java平台开发", "项目：非保险全栈，负责Java开发", "不负责保险业务开发，负责通用平台研发", "具备Java、RAG经验，负责快递客服赔付和仲裁功能"]) {
    assert.equal(status(text)?.status, "pass", text);
  }
  const unchanged = evaluateGates({ ...job, description: "负责保险项目开发" }, resume, { ...DEFAULT_POLICY, excludedIndustries: [] });
  assert.equal(unchanged.find((g) => g.field === "industry")?.status, "pass");
});

test("hard gate failure skips without making a model request", async () => {
  const result = await assessJob(
    { ...job, location: "北京" },
    resume,
    DEFAULT_POLICY,
    [provider("first", 1)],
    {
      fetch: async () => {
        throw new Error("must not call");
      },
    },
  );
  assert.equal(result.decision, "skip");
  assert.equal(result.score, null);
  assert.equal(result.gates.find((x) => x.field === "city")?.status, "fail");
});

test("unknown gate keeps high score in review", async () => {
  const result = await assessJob(
    { ...job, salaryMin: null },
    resume,
    DEFAULT_POLICY,
    [provider("first", 1)],
    {
      fetch: async () =>
        Response.json({
          choices: [{ message: { content: JSON.stringify({ dimensions }) } }],
        }),
    },
  );
  assert.equal(result.decision, "review");
  assert.equal(result.score, 90);
  assert.equal(
    result.gates.find((x) => x.field === "salary")?.status,
    "unknown",
  );
});

test("salary range lower bound must satisfy policy", async () => {
  const result = await assessJob(
    { ...job, salaryMin: 14000, salaryMax: 25000 },
    resume,
    DEFAULT_POLICY,
    [provider("first", 1)],
    {
      fetch: async () => {
        throw new Error("must not call");
      },
    },
  );
  assert.equal(result.decision, "skip");
  assert.equal(result.gates.find((x) => x.field === "salary")?.status, "fail");
});

test("anonymous client company stays in review even with known industry and a high score", async () => {
  const result = await assessJob(
    { ...job, company: "上海某大型电子商务公司" }, resume, DEFAULT_POLICY, [provider("first", 1)],
    { fetch: async () => Response.json({ choices: [{ message: { content: JSON.stringify({ dimensions }) } }] }) },
  );
  assert.equal(result.decision, "review");
  assert.equal(result.gates.find((x) => x.field === "company")?.status, "unknown");
  const excluded = await assessJob(
    { ...job, company: "上海某大型电子商务公司", companyAliases: ["示例排除公司"] }, resume,
    { ...DEFAULT_POLICY, excludedCompanies: ["示例排除公司"] }, [provider("first", 1)],
    { fetch: async () => { throw new Error("must not call"); } },
  );
  assert.equal(excluded.decision, "skip");
  assert.equal(excluded.gates.find((x) => x.field === "company")?.status, "fail");
});

test("remote role outside preferred city needs review", async () => {
  const result = await assessJob(
    { ...job, remote: true, location: "海外" },
    resume,
    DEFAULT_POLICY,
    [provider("first", 1)],
    {
      fetch: async () =>
        Response.json({
          choices: [{ message: { content: JSON.stringify({ dimensions }) } }],
        }),
    },
  );
  assert.equal(result.decision, "review");
  assert.equal(result.gates.find((x) => x.field === "city")?.status, "unknown");
});

test("malformed scoring output falls back to next model", async () => {
  const seen: string[] = [];
  const result = await assessJob(
    job,
    resume,
    DEFAULT_POLICY,
    [provider("bad", 1), provider("good", 2)],
    {
      fetch: async (url) => {
        seen.push(String(url));
        return Response.json({
          choices: [
            {
              message: {
                content: String(url).includes("bad")
                  ? "{}"
                  : JSON.stringify({ dimensions }),
              },
            },
          ],
        });
      },
    },
  );
  assert.equal(result.decision, "eligible");
  assert.equal(result.provider, "good");
  assert.equal(seen.length, 2);
});


test("required ASCII skills need letter boundaries, not substrings", () => {
  const policy = { ...DEFAULT_POLICY, requiredSkills: ["Java", "Go", "AI"] };
  const gate = (description: string, skills: string[] = []) =>
    evaluateGates({ ...job, description, skills }, resume, policy).find(
      (g) => g.field === "requiredSkills",
    );
  // Substring lookalikes must not satisfy the gate.
  assert.equal(gate("JavaScript and Google training platform")?.status, "fail");
  assert.equal(gate("said the domain expert")?.status, "fail");
  // Real mentions, version suffixes and CJK adjacency still pass.
  assert.equal(gate("Java17 services, Go语言, AI开发")?.status, "pass");
  assert.equal(
    gate("Experience with Java and Go, building AI services")?.status,
    "pass",
  );
  assert.equal(gate("负责后端开发", ["Java", "Go", "AI"])?.status, "pass");
  // CJK required skills keep substring matching.
  const cjk = { ...DEFAULT_POLICY, requiredSkills: ["大模型"] };
  assert.equal(
    evaluateGates({ ...job, description: "大模型应用开发", skills: [] }, resume, cjk).find(
      (g) => g.field === "requiredSkills",
    )?.status,
    "pass",
  );
});

test("fenced JSON scoring output is accepted without fallback", async () => {
  const result = await assessJob(job, resume, DEFAULT_POLICY, [provider("only", 1)], {
    fetch: async () =>
      Response.json({
        choices: [
          {
            message: {
              content: "```json\n" + JSON.stringify({ dimensions }) + "\n```",
            },
          },
        ],
      }),
  });
  assert.equal(result.decision, "eligible");
  assert.equal(result.provider, "only");
});
