import { describe, expect, it } from 'vitest';
import { getQuestById } from '../domain/quest';
import { createEducationalExampleReport } from './educational-example';

describe('educational review example', () => {
  it('builds a clearly marked example report for the litter quest', () => {
    const report = createEducationalExampleReport();
    expect(report.mode).toBe('educational_example');
    expect(report.label).toBe('Пример отчёта');
    expect(report.disclaimer).toContain('не относится к вашему маршруту');
    expect(report.strengths.length).toBeGreaterThan(0);
    expect(report.improvements.length).toBeGreaterThan(0);
    expect(report.unknowns.length).toBeGreaterThan(0);
    expect(report.criteria).toHaveLength(8);
    expect(report.criteria.map((criterion) => criterion.criterion_id)).toEqual([
      'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06',
    ]);
  });

  it('builds examples for the fur and outside quests using their own criteria', () => {
    const furQuest = getQuestById('coat-care');
    const outsideQuest = getQuestById('outdoor-safety');
    expect(furQuest).toBeDefined();
    expect(outsideQuest).toBeDefined();

    const furReport = createEducationalExampleReport(furQuest);
    expect(furReport.criteria.map((criterion) => criterion.criterion_id)).toEqual([
      'W01', 'W02', 'W03', 'W04', 'W05', 'W06',
    ]);
    expect(furReport.strengths.length).toBeGreaterThan(0);
    expect(furReport.improvements.length).toBeGreaterThan(0);
    expect(furReport.unknowns.length).toBeGreaterThan(0);

    const outsideReport = createEducationalExampleReport(outsideQuest);
    expect(outsideReport.criteria.map((criterion) => criterion.criterion_id)).toEqual([
      'O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07',
    ]);
    expect(outsideReport.strengths.length).toBeGreaterThan(0);
    expect(outsideReport.improvements.length).toBeGreaterThan(0);
    expect(outsideReport.unknowns.length).toBeGreaterThan(0);
  });
});
