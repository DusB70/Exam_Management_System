import type { Exam, Prisma } from '@prisma/client';

interface CourseMarksConfig {
  weights?: Record<number, number | string>;
  contributes?: Record<number, boolean>;
  caWeight?: number | string;
  caComponents?: { weight?: number | string }[];
  caMarks?: Record<number, number | string>;
  publishedCaWeight?: number;
}

export function readCourseMarksConfig(value: Prisma.JsonValue): CourseMarksConfig {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as CourseMarksConfig)
    : {};
}

function parseWeight(value: number | string | undefined): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return undefined;
  const weight = Number(value);
  return Number.isFinite(weight) && weight >= 0 ? weight : undefined;
}

export function resolveCaAllocation(
  config: CourseMarksConfig,
  exams: Pick<Exam, 'exam_id' | 'exam_type'>[],
) {
  const caExams = exams.filter((exam) => exam.exam_type.toUpperCase() === 'CA');
  const contributingExams = caExams.filter((exam) => config.contributes?.[exam.exam_id] !== false);
  const weights = new Map<number, number>();

  if (caExams.length > 0 && contributingExams.length === 0) return { weights, total: 0 };

  const hasCaWeights = caExams.some(
    (exam) => parseWeight(config.weights?.[exam.exam_id]) !== undefined,
  );
  if (hasCaWeights) {
    for (const exam of contributingExams) {
      weights.set(exam.exam_id, parseWeight(config.weights?.[exam.exam_id]) ?? 0);
    }
    const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
    return { weights, total: Number(total.toFixed(10)) };
  }

  const legacyTotal =
    parseWeight(config.caWeight) ??
    (Array.isArray(config.caComponents) && config.caComponents.length > 0
      ? config.caComponents.reduce(
          (sum, component) => sum + (parseWeight(component?.weight) ?? 0),
          0,
        )
      : undefined);
  const hasConfiguredWeights = exams.some(
    (exam) => parseWeight(config.weights?.[exam.exam_id]) !== undefined,
  );
  const hasFinal = exams.some((exam) => exam.exam_type.toUpperCase() === 'FINAL');
  let defaultTotal = 0;
  if (exams.length === 0 || Object.keys(config.caMarks ?? {}).length > 0) {
    defaultTotal = 40;
  } else if (caExams.length > 0 && !hasConfiguredWeights) {
    defaultTotal = hasFinal ? 40 : 100;
  }
  const total = legacyTotal ?? defaultTotal;

  for (const exam of contributingExams) {
    weights.set(exam.exam_id, total / contributingExams.length);
  }
  return { weights, total };
}
