BEGIN;
ALTER TABLE "exam_timetables" ADD COLUMN IF NOT EXISTS "component" VARCHAR(6) NOT NULL DEFAULT 'Single';
CREATE UNIQUE INDEX IF NOT EXISTS "exam_timetables_batch_course_id_component_key"
  ON "exam_timetables" ("batch", "course_id", "component");
COMMIT;
