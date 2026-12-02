import { supabase } from '../supabase';

export const DAILY_LIMIT = 'daily_limit_reached';

// Blood group and city are not sent: the edge function reads them from the
// session so a caller cannot claim a profile that isn't theirs.
export const askAssistant = async (messages, locale = 'en') => {
  const { data, error } = await supabase.functions.invoke('ask-assistant', {
    body: { messages, locale },
  });
  // A 429 is the daily quota. "Try again" would fail until tomorrow, so it has
  // to reach the bubble as something other than an ordinary failure.
  if (error?.context?.status === 429) throw new Error(DAILY_LIMIT);
  if (error) throw error;
  return data;
};
