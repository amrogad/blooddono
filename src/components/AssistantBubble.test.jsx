import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, donorUser } from '../test/utils';
import AssistantBubble from './AssistantBubble';
import { askAssistant } from '../services/assistantService';

vi.mock('../services/assistantService', () => ({
  askAssistant: vi.fn(),
  DAILY_LIMIT: 'daily_limit_reached',
}));

vi.mock('../services/donationService', () => ({
  createDonationRequest: vi.fn(),
}));

const openPanel = async (user) => {
  await user.click(screen.getByRole('button', { name: 'Ask the assistant' }));
};

describe('AssistantBubble', () => {
  beforeEach(() => vi.clearAllMocks());

  it('starts collapsed so it never covers the page on load', () => {
    renderWithProviders(<AssistantBubble />);
    expect(screen.getByRole('button', { name: 'Ask the assistant' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows suggestion chips before any conversation starts', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    expect(screen.getByText('What should I eat before donating?')).toBeInTheDocument();
  });

  it('sends a typed question and renders the reply', async () => {
    askAssistant.mockResolvedValue({ reply: 'Yes, you can donate.', toolsUsed: [] });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.type(screen.getByPlaceholderText('Ask a question...'), 'Can I donate?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Yes, you can donate.')).toBeInTheDocument();
    expect(screen.getByText('Can I donate?')).toBeInTheDocument();
  });

  it('sends only role and text to the service, never display-only state', async () => {
    askAssistant.mockResolvedValue({ reply: 'ok', toolsUsed: [] });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.type(screen.getByPlaceholderText('Ask a question...'), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => expect(askAssistant).toHaveBeenCalled());
    expect(askAssistant).toHaveBeenCalledWith([{ role: 'user', text: 'Hi' }], 'en');
  });

  it('flags when the answer came from a real donor lookup', async () => {
    askAssistant.mockResolvedValue({
      reply: 'There is 1 donor nearby.',
      toolsUsed: ['find_compatible_donors'],
    });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('How many donors near me could give me blood?'));

    expect(await screen.findByText('Checked the donor database')).toBeInTheDocument();
  });

  it('does not flag a lookup when the model answered on its own', async () => {
    askAssistant.mockResolvedValue({ reply: 'Eat a full meal.', toolsUsed: [] });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));

    expect(await screen.findByText('Eat a full meal.')).toBeInTheDocument();
    expect(screen.queryByText('Checked the donor database')).not.toBeInTheDocument();
  });

  it('shows an error bubble when the request fails', async () => {
    askAssistant.mockRejectedValue(new Error('502'));
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));

    expect(await screen.findByText('Something went wrong. Try again.')).toBeInTheDocument();
  });

  it('says the daily limit is reached instead of asking for a retry that will fail', async () => {
    askAssistant.mockRejectedValue(new Error('daily_limit_reached'));
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));

    expect(
      await screen.findByText("You've used today's questions for the assistant. Try again tomorrow."),
    ).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong. Try again.')).not.toBeInTheDocument();
  });

  it('renders markdown emphasis instead of printing the asterisks', async () => {
    askAssistant.mockResolvedValue({
      reply: 'There are **3 donors** in Nasr City. *Not medical advice.*',
      toolsUsed: [],
    });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));

    expect(await screen.findByText('3 donors')).toBeInTheDocument();
    expect(screen.getByText('3 donors').tagName).toBe('STRONG');
    expect(screen.getByText('Not medical advice.').tagName).toBe('EM');
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });

  it('splits a long reply into paragraphs and lists instead of one block', async () => {
    askAssistant.mockResolvedValue({
      reply:
        'I need a few details:\n\n1. Patient name.  \n\n2. **Blood group**.  \n\n- Hospital\n- City\n\nThen I can draft it.',
      toolsUsed: [],
    });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));

    const [numbered, bulleted] = await screen.findAllByRole('list');
    expect(numbered.tagName).toBe('OL');
    expect(numbered.querySelectorAll('li')).toHaveLength(2);
    expect(screen.getByText('Blood group').tagName).toBe('STRONG');
    expect(bulleted.tagName).toBe('UL');
    expect(screen.getByText('Hospital').tagName).toBe('LI');
    expect(screen.getByText('I need a few details:').tagName).toBe('P');
    expect(screen.getByText('Then I can draft it.').tagName).toBe('P');
  });

  it('renders a draft as a card to confirm, not as text in the bubble', async () => {
    askAssistant.mockResolvedValue({
      reply: 'Have a look and press Confirm.',
      toolsUsed: ['draft_donation_request'],
      draft: {
        recipient_name: 'Mona Fahmy',
        blood_group: 'O-',
        hospital_name: 'Wadi El Nil Hospital',
        recipient_governorate: 'Cairo',
        recipient_city: 'Nasr City',
        full_address: '12 Abbas El Akkad St',
        donation_date: '2027-08-24',
        donation_time: '14:30',
        request_message: 'Two units needed before surgery.',
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />, { user: donorUser });
    await openPanel(user);

    await user.type(screen.getByPlaceholderText('Ask a question or create a request.'), 'Post a request');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Mona Fahmy')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm and post' })).toBeInTheDocument();
  });

  it('leaves the reply alone when the model drafted nothing', async () => {
    askAssistant.mockResolvedValue({ reply: 'Eat a full meal.', toolsUsed: [], draft: null });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />, { user: donorUser });
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));

    expect(await screen.findByText('Eat a full meal.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm and post' })).not.toBeInTheDocument();
  });

  it('closes on the close button and keeps the conversation for next time', async () => {
    askAssistant.mockResolvedValue({ reply: 'Eat a full meal.', toolsUsed: [] });
    const user = userEvent.setup();
    renderWithProviders(<AssistantBubble />);
    await openPanel(user);

    await user.click(screen.getByText('What should I eat before donating?'));
    expect(await screen.findByText('Eat a full meal.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close assistant' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await openPanel(user);
    expect(screen.getByText('Eat a full meal.')).toBeInTheDocument();
  });
});
