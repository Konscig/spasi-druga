import { describe, expect, it } from 'vitest';
import { createEducationalExampleReport } from './educational-example';

describe('educational review example', () => {
  it('builds a visibly synthetic report without reading user session data', () => {
    const report = createEducationalExampleReport();
    expect(report.mode).toBe('educational_example');
    expect(report.label).toBe('Учебный пример, ИИ не вызывался');
    expect(report.disclaimer).toContain('не относится к вашему маршруту');
    expect(report.strengths.length).toBeGreaterThan(0);
    expect(report.improvements.length).toBeGreaterThan(0);
    expect(report.unknowns.length).toBeGreaterThan(0);
    expect(report.criteria).toHaveLength(8);
    expect(report.criteria.map((criterion) => criterion.criterion_id)).toEqual([
      'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06',
    ]);
  });
});
