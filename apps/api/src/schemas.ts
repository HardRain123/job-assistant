import { z } from "zod";
const text = z.string().trim().min(1).max(500);
const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), "仅支持 http/https URL");
const isoDate = z
  .string()
  .max(64)
  .refine((v) => !Number.isNaN(Date.parse(v)), "时间格式无效");
const strings = z.array(z.string().trim().min(1).max(200)).max(100);
export const policySchema = z
  .object({
    version: z.number().int().min(0).optional(),
    cities: strings,
    allowRemote: z.boolean(),
    salaryMin: z.number().min(0).max(1000000),
    excludedCompanies: strings,
    excludedIndustries: strings,
    requiredSkills: strings,
    autoThreshold: z.number().min(1).max(100),
    reviewThreshold: z.number().min(0).max(100),
    reviewMargin: z.number().min(0).max(20),
    weights: z.object({
      skills: z.number().min(0),
      responsibilities: z.number().min(0),
      experience: z.number().min(0),
      qualifications: z.number().min(0),
      preferences: z.number().min(0),
    }),
  })
  .refine(
    (x) =>
      x.reviewThreshold <= x.autoThreshold &&
      Math.abs(Object.values(x.weights).reduce((a, b) => a + b, 0) - 100) <
        0.001,
    "阈值顺序不正确或权重总和不为 100",
  );
export const providerSchema = z.object({
  id: text,
  name: text,
  kind: z.enum(["openai-compatible", "codex"]),
  baseUrl: httpUrl,
  model: text,
  protocol: z.enum(["chat-completions", "responses"]),
  enabled: z.boolean(),
  priority: z.number().int().min(0).max(100),
  timeoutMs: z.number().int().min(1000).max(180000),
  apiKey: z.string().max(4096).optional(),
  hasKey: z.boolean().optional(),
});
export const embeddingSchema = z
  .object({
    enabled: z.boolean(),
    baseUrl: httpUrl,
    model: z.string().trim().max(200),
    apiKey: z.string().max(4096).optional(),
    hasKey: z.boolean().optional(),
  })
  .refine((x) => !x.enabled || x.model.length > 0, "启用 embedding 时模型不能为空");
export const templateSchema = z.object({
  name: text,
  segments: z.array(z.string().min(1).max(2000)).min(1).max(5),
  attachmentPolicy: z.enum(["message-only", "send-after-messages"]),
});
export const resumeSchema = z.object({
  name: text,
  text: z.string().min(20).max(100000),
  skills: strings,
  years: z.number().min(0).max(60),
});
export const sourceSchema = z.object({
  name: text,
  kind: z.enum(["official", "boss"]),
  url: httpUrl,
  allowedHosts: z
    .array(z.string().regex(/^[a-zA-Z0-9.-]+$/))
    .min(1)
    .max(20),
  enabled: z.boolean(),
});
export const jobSchema = z.object({
  id: text,
  source: z.enum(["boss", "official"]),
  sourceId: text,
  sourceJobId: text,
  url: httpUrl,
  company: text,
  companyAliases: strings,
  industry: z.string().max(500).nullable(),
  title: text,
  location: z.string().max(500).nullable(),
  remote: z.boolean().nullable(),
  salaryMin: z.number().min(0).max(1000000).nullable(),
  salaryMax: z.number().min(0).max(1000000).nullable(),
  salaryMonths: z.number().min(0).max(24).nullable(),
  experienceMin: z.number().min(0).max(60).nullable(),
  description: z.string().min(1).max(200000),
  skills: strings,
  education: z.string().max(500).nullable(),
  firstSeen: isoDate,
  lastSeen: isoDate,
  contentHash: text,
  status: z.enum(["active", "unknown", "closed"]),
}).refine(
  (x) =>
    (x.salaryMin == null || x.salaryMax == null || x.salaryMin <= x.salaryMax) &&
    Date.parse(x.firstSeen) <= Date.parse(x.lastSeen),
  "薪资区间或首次/最后发现时间顺序不正确",
);
export const actionSchema = z.object({
  id: text,
  kind: z.enum(["native-greeting", "message", "attachment"]),
  index: z.number().int().min(0).max(100),
  text: z.string().max(10000).nullable(),
  state: z.enum([
    "pending",
    "started",
    "confirmed",
    "unknown",
    "failed",
    "awaiting-acceptance",
    "skipped",
  ]),
  evidence: z.string().max(10000).nullable(),
  updatedAt: isoDate,
});
