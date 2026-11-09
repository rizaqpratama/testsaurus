import { ProjectBackupParticipants } from './project-backup-participants';

it('fails closed until each owner registers and rejects duplicate registration', () => {
  const participants = new ProjectBackupParticipants();
  expect(() => participants.executionParticipant).toThrow('not registered');
  expect(() => participants.intelligenceParticipant).toThrow('not registered');
  const execution = {} as never;
  const intelligence = {} as never;
  participants.registerExecution(execution);
  expect(participants.executionParticipant).toBe(execution);
  expect(() => participants.intelligenceParticipant).toThrow('not registered');
  participants.registerIntelligence(intelligence);
  expect(participants.intelligenceParticipant).toBe(intelligence);
  expect(() => participants.registerExecution(execution)).toThrow('already registered');
  expect(() => participants.registerIntelligence(intelligence)).toThrow('already registered');
});
