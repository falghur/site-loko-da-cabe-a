import test from "node:test";
import assert from "node:assert/strict";
import { BadRequestException } from "@nestjs/common";
import { supportedExternalVideo, videoMetadata, VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS } from "../src/core/video/video.service.ts";
import { manualVisitInput, visitSettingsInput } from "../src/modules/automotive/commercial/expansion.ts";

test("normaliza links públicos suportados sem baixar nem confiar na query externa", () => {
  assert.deepEqual(supportedExternalVideo("https://youtu.be/dQw4w9WgXcQ?t=30"), {
    sourceType: "youtube", externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
  });
  assert.equal(supportedExternalVideo("https://youtube.com/shorts/dQw4w9WgXcQ").sourceType, "youtube");
  assert.deepEqual(supportedExternalVideo("https://instagram.com/reel/Abc_123?utm_source=test"), {
    sourceType: "instagram", externalUrl: "https://www.instagram.com/reel/Abc_123/", embedUrl: null,
  });
});

test("recusa URL insegura ou rota pública inválida", () => {
  for (const value of ["http://youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ",
    "https://user@youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com:444/watch?v=dQw4w9WgXcQ",
    "https://instagram.com/accounts/login/", "https://youtu.be/short"]) {
    assert.throws(() => supportedExternalVideo(value), BadRequestException, value);
  }
});

test("mantém limites server-side e valida metadados antes de persistir", () => {
  assert.equal(VIDEO_MAX_BYTES, 250 * 1024 * 1024);
  assert.equal(VIDEO_MAX_SECONDS, 300);
  assert.equal(videoMetadata.safeParse({ title: " Vídeo real ", description: null, transcript: null }).success, true);
  assert.equal(videoMetadata.safeParse({ title: " ", description: null, transcript: null }).success, false);
  assert.equal(videoMetadata.safeParse({ title: "x", description: null, transcript: null, sourceKey: "/etc/passwd" }).success, false);
});

test("permite visita manual sem vínculo e rejeita dias de atendimento duplicados", () => {
  assert.equal(manualVisitInput.safeParse({ name: "Cliente de teste", phone: "(42) 99999-9999", email: null,
    purpose: "store", desiredAt: "2027-06-01T12:00:00-03:00", observations: null }).success, true);
  assert.equal(visitSettingsInput.safeParse({ revision: 0, enabled: true, weekdays: [1, 1], openingTime: "09:00", closingTime: "18:00",
    durationMinutes: 60, noticeHours: 4, advanceDays: 30, capacity: 1, blockedDates: [] }).success, false);
});
