import test from "node:test";
import assert from "node:assert/strict";
import {
  actionSchema,
  embeddingSchema,
  jobSchema,
  providerSchema,
} from "../apps/api/src/schemas.ts";

const job = {
  id: "j1", source: "boss", sourceId: "s1", sourceJobId: "sj1",
  url: "https://example.com/job/1", company: "公司", companyAliases: [],
  industry: null, title: "AI 开发", location: "上海", remote: false,
  salaryMin: 10000, salaryMax: 15000, salaryMonths: 13, experienceMin: 1,
  description: "负责 AI 应用开发与落地", skills: ["Python"], education: "本科",
  firstSeen: "2026-12-01T00:00:00.000Z", lastSeen: "2026-12-02T00:00:00.000Z",
  contentHash: "abc", status: "active",
};

test("jobSchema 拒绝薪资区间倒置与时间倒置", () => {
  assert.equal(jobSchema.safeParse(job).success, true);
  assert.equal(jobSchema.safeParse({ ...job, salaryMin: 20000 }).success, false);
  assert.equal(
    jobSchema.safeParse({ ...job, firstSeen: job.lastSeen, lastSeen: job.firstSeen }).success,
    false,
  );
  assert.equal(jobSchema.safeParse({ ...job, firstSeen: "not-a-date" }).success, false);
  assert.equal(jobSchema.safeParse({ ...job, salaryMonths: 99 }).success, false);
});

test("URL 仅允许 http/https", () => {
  assert.equal(jobSchema.safeParse({ ...job, url: "ftp://example.com/x" }).success, false);
  const provider = {
    id: "p1", name: "p", kind: "openai-compatible", baseUrl: "file:///etc/passwd",
    model: "m", protocol: "chat-completions", enabled: true, priority: 1, timeoutMs: 5000,
  };
  assert.equal(providerSchema.safeParse(provider).success, false);
  assert.equal(
    providerSchema.safeParse({ ...provider, baseUrl: "http://127.0.0.1:11434" }).success,
    true,
  );
});

test("embedding 启用时模型不能为空；action 字段有界", () => {
  assert.equal(
    embeddingSchema.safeParse({ enabled: true, baseUrl: "https://x.example", model: " " }).success,
    false,
  );
  assert.equal(
    embeddingSchema.safeParse({ enabled: false, baseUrl: "https://x.example", model: "" }).success,
    true,
  );
  const action = {
    id: "a1", kind: "message", index: 0, text: "hi", state: "pending",
    evidence: null, updatedAt: "2026-12-01T00:00:00.000Z",
  };
  assert.equal(actionSchema.safeParse(action).success, true);
  assert.equal(actionSchema.safeParse({ ...action, index: -1 }).success, false);
  assert.equal(actionSchema.safeParse({ ...action, updatedAt: "昨天" }).success, false);
});
