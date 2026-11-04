import { LlmModelCardsService } from '../src/llm-model-cards/llm-model-cards.service';
import { modelCredentialsFixture } from './fixtures/model-credentials.fixture';

function fixture() {
  const crypto = { assertReady: vi.fn(), encryptJson: vi.fn().mockReturnValue('sealed-by-identity'), decryptJson: vi.fn() };
  const cards = {
    create: vi.fn((value) => value), findOne: vi.fn(),
    save: vi.fn(async (value) => ({ id: 1, createdAt: new Date(), updatedAt: new Date(), ...value })),
  };
  const settings = { findOne: vi.fn().mockResolvedValue({ defaultSystemModelCardId: null }) };
  const models = { listForRequest: vi.fn().mockResolvedValue([{ id: 'gpt-test', label: 'Test' }]) };
  const credentials = modelCredentialsFixture({ get: vi.fn() }, crypto);
  return { crypto, cards, models, service: new LlmModelCardsService(cards as any, settings as any, {} as any, credentials, models as any) };
}

const dto = { displayName: 'Personal model', provider: 'openai' as const, model: 'gpt-test', secret: { apiKey: 'typed-key' } };

describe('Shared-row model configuration and Identity credential custody', () => {
  it('persists configuration and the opaque sealed credential in one existing row save', async () => {
    const { cards, crypto, service } = fixture();
    const result = await service.createPersonalCard(42, dto);
    expect(crypto.encryptJson).toHaveBeenCalledWith({ apiKey: 'typed-key' });
    expect(cards.save).toHaveBeenCalledTimes(1);
    expect(cards.save).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 42, model: 'gpt-test', encryptedSecret: 'sealed-by-identity' }));
    expect(result).toMatchObject({ hasSecret: true });
    expect(result).not.toHaveProperty('encryptedSecret');
  });

  it('does not persist a card when Identity cannot seal its credential', async () => {
    const { cards, crypto, service } = fixture();
    crypto.encryptJson.mockImplementationOnce(() => { throw new Error('encryption unavailable'); });
    await expect(service.createPersonalCard(42, dto)).rejects.toThrow('encryption unavailable');
    expect(cards.save).not.toHaveBeenCalled();
  });

  it('keeps rotation and configuration changes in the same save and leaves failed rotations unpersisted', async () => {
    const { cards, crypto, service } = fixture();
    const card = { id: 1, kind: 'personal', ownerUserId: 42, displayName: 'Before', provider: 'openai', model: 'gpt-test', encryptedSecret: 'old-sealed', enabled: true };
    cards.findOne.mockResolvedValue(card);
    crypto.encryptJson.mockImplementationOnce(() => { throw new Error('encryption unavailable'); });
    await expect(service.updatePersonalCard(1, 42, { displayName: 'After', secret: { apiKey: 'new-key' } })).rejects.toThrow('encryption unavailable');
    expect(cards.save).not.toHaveBeenCalled();
    expect(card).toMatchObject({ displayName: 'Before', encryptedSecret: 'old-sealed' });
    await service.updatePersonalCard(1, 42, { displayName: 'After', secret: { apiKey: 'new-key' } });
    expect(cards.save).toHaveBeenCalledTimes(1);
    expect(cards.save).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'After', encryptedSecret: 'sealed-by-identity' }));
  });
});
