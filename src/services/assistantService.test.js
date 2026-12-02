import { askAssistant, DAILY_LIMIT } from './assistantService';
import { supabase } from '../supabase';

vi.mock('../supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}));

describe('askAssistant', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the function response', async () => {
    supabase.functions.invoke.mockResolvedValue({ data: { reply: 'ok' }, error: null });
    await expect(askAssistant([{ role: 'user', text: 'Hi' }])).resolves.toEqual({ reply: 'ok' });
  });

  it('reports the daily quota separately from other failures', async () => {
    supabase.functions.invoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { status: 429 } },
    });
    await expect(askAssistant([{ role: 'user', text: 'Hi' }])).rejects.toThrow(DAILY_LIMIT);
  });

  it('passes any other failure through', async () => {
    const error = { message: 'Edge Function returned a non-2xx status code', context: { status: 502 } };
    supabase.functions.invoke.mockResolvedValue({ data: null, error });
    await expect(askAssistant([{ role: 'user', text: 'Hi' }])).rejects.toBe(error);
  });
});
